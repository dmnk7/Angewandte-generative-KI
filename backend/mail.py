"""Local configuration, receiver lifecycle and workflow scheduling."""
import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from . import mail_protocols, rag, workflows
from .credentials import CredentialError, Vault
from .mail_sync import Ledger, Sync
from .mail_routes import Settings
from .smtp_receiver import Receiver
from .pop3 import EmptyMailbox

router = APIRouter(prefix="/api/mail")


class MailService:
    def __init__(self):
        self.config = rag.DATA_DIR / "mail.json"
        self.vault = Vault()
        self.reference = None
        self.sync = None
        self.ledger = Ledger(rag.DATA_DIR / "mail-processed.sqlite3")
        self.recovered = set()
        self.settings = Settings()
        self.receiver = None
        self.pop = None
        self.error = None
        self.lock = asyncio.Lock()
        self.worker = asyncio.Lock()
        self.tasks = set()
        self.recent = {}
        self.revision = 0

    async def credential(self, account, refresh=False):
        if not refresh and self.sync and self.sync.account.identity() == account.identity():
            return self.sync.secret
        return await asyncio.to_thread(self.vault.load, account, self.reference)

    async def configure(self, settings, persist=True, password=None):
        async with self.lock:
            old_ref = reference = self.reference
            restart = settings.external and (not self.sync or settings.account != self.sync.account or bool(password))
            if restart:
                self.config.parent.mkdir(parents=True, exist_ok=True)
                if not self.sync:
                    await asyncio.to_thread(self.ledger.remember, self.recovered)
                    self.recovered.clear()
                if password:
                    reference = await asyncio.to_thread(self.vault.save, settings.account, password)
                else:
                    password = await self.credential(settings.account, refresh=True)
            try:
                await self.apply_settings(settings, persist, reference)
            except Exception:
                if reference != old_ref:
                    await asyncio.to_thread(self.vault.remove, reference)
                raise
            self.reference = reference
            if self.sync and (restart or not settings.external):
                await self.sync.close()
                self.sync = None
            if restart:
                self.sync = Sync(settings.account, password, self.ledger, self.accept)
                self.sync.start()
            if old_ref and old_ref != reference:
                try:
                    await asyncio.to_thread(self.vault.remove, old_ref)
                except CredentialError:
                    self.error = "Alten Eintrag im Systemschlüsselbund manuell entfernen."

    async def forget(self):
        async with self.lock:
            if self.reference:
                await asyncio.to_thread(self.vault.remove, self.reference)
            if self.sync:
                await self.sync.close()
                self.sync = None
            if self.settings.external:
                self.settings.handlingEnabled = False
            self.reference = None
            self.error = None
            workflows.write_json(self.config, self.settings.model_dump())

    async def apply_settings(self, settings, persist, reference):
        failed = []
        old = self.receiver
        new = None
        if settings.local and settings.enabled:
            if old and (settings.host, settings.port) == (self.settings.host, self.settings.port):
                new = old
            else:
                new = Receiver(settings, self.accept)
                try:
                    await new.start()
                except OSError:
                    if persist:
                        raise
                    new = None
                    failed.append("SMTP")
        pop = None
        try:
            if settings.local and settings.popEnabled:
                address = settings.popHost, settings.popPort
                if self.pop and self.pop.address == address:
                    pop = self.pop
                else:
                    pop = EmptyMailbox(*address)
                    try:
                        await pop.start()
                    except OSError:
                        if persist:
                            raise
                        pop = None
                        failed.append("POP3")
            if persist:
                self.config.parent.mkdir(parents=True, exist_ok=True)
                workflows.write_json(self.config, {**settings.model_dump(), "credentialRef": reference})
        except OSError:
            if pop and pop.server and pop is not self.pop:
                await pop.close()
            if new and new is not old:
                await new.close()
            raise
        previous_pop, self.pop = self.pop, pop
        self.settings = settings
        self.receiver = new
        self.error = f"{', '.join(failed)} nicht verfügbar. Port prüfen." if failed else None
        if new:
            new.settings = settings
        if previous_pop and previous_pop is not pop:
            await previous_pop.close()
        if old and old is not new:
            await old.close()

    async def start(self):
        for path, manifest in await asyncio.to_thread(self.load_deliveries):
            self.remember(path, manifest)
            if key := manifest["metadata"].get("remoteId"):
                self.recovered.add(key)
            if manifest["status"] == "wartet":
                self.schedule(path, manifest)
        if self.config.exists():
            try:
                config = json.loads(self.config.read_text(encoding="utf-8"))
                self.reference = config.pop("credentialRef", None)
                self.settings = Settings.model_validate(config)
                await self.configure(self.settings, persist=False)
            except CredentialError as exc:
                self.error = str(exc)
            except Exception:
                self.error = "Mail-Dienste konnten nicht starten. Einstellungen prüfen."

    def load_deliveries(self):
        inbox = rag.DATA_DIR / "inbox"
        if not inbox.is_dir() or inbox.is_symlink():
            return []
        result = []
        for file in inbox.rglob("manifest.json"):
            if len(file.parent.name) != 32 or file.is_symlink() or not file.resolve().is_relative_to(inbox.resolve()):
                continue
            try:
                data = json.loads(file.read_text(encoding="utf-8"))
                if isinstance(data, dict) and {"created", "status", "files", "metadata", "workflow"} <= data.keys():
                    result.append((file.parent, data))
            except (OSError, ValueError):
                continue
        return sorted(result, key=lambda pair: pair[1]["created"])

    def remember(self, path, manifest):
        self.recent[path.name] = {
            "id": path.name, "recipient": manifest["metadata"].get("recipient"),
            "created": manifest["created"], "status": manifest["status"],
            "linked": {d["file"]: d["documentId"] for d in manifest.get("documents", [])
                       if "documentId" in d and d["file"] in manifest.get("managed", {}).get("files", {})},
            "folder": str(path), "files": manifest["files"] + (
                ["Nachricht.txt"] if manifest.get("email", {}).get("bodyFile") == "Nachricht.txt" else []
            ),
        }
        while len(self.recent) > 20:
            self.recent.pop(next(iter(self.recent)))

    async def accept(self, intake, workflow):
        path = await asyncio.to_thread(workflows.store, intake, workflow)
        manifest = json.loads((path / "manifest.json").read_text(encoding="utf-8"))
        self.remember(path, manifest)
        self.schedule(path, manifest)

    def retry(self, delivery_id):
        entry = self.recent.get(delivery_id)
        if not entry or "fehlgeschlagen" not in entry["status"]:
            raise HTTPException(409, "Kein fehlgeschlagener Import mit dieser ID.")
        path = Path(entry["folder"])
        if not path.resolve().is_relative_to((rag.DATA_DIR / "inbox").resolve()):
            raise HTTPException(400, "Ungültiger Ablageort.")
        try:
            file = path / "manifest.json"
            manifest = json.loads(file.read_text(encoding="utf-8"))
            manifest["status"] = "wartet"
            workflows.write_json(file, manifest)
        except (OSError, ValueError) as exc:
            raise HTTPException(409, "Import nicht mehr verfügbar.") from exc
        self.remember(path, manifest)
        self.schedule(path, manifest)

    def schedule(self, path, manifest):
        task = asyncio.create_task(self.run(path, manifest))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def run(self, path, manifest):
        async with self.worker:
            try:
                if await workflows.execute(path, manifest):
                    self.revision += 1
            except Exception as exc:
                manifest["status"] = f"Gespeichert · Verarbeitung fehlgeschlagen ({type(exc).__name__})"
            try:
                workflows.write_json(path / "manifest.json", manifest)
            except OSError:
                manifest["status"] = "Fehler beim Schreiben des Manifests"
            self.remember(path, manifest)

    async def close(self):
        if self.sync:
            await self.sync.close()
            self.sync = None
        if self.pop:
            await self.pop.close()
        if self.receiver:
            await self.receiver.close()
        if self.tasks:
            await asyncio.gather(*self.tasks)

    def status(self):
        recent = []
        paths = {d["id"]: d["path"] for d in rag._catalog["documents"]}
        for delivery in reversed(self.recent.values()):
            item = delivery.copy()
            linked = item.pop("linked", {})
            item["files"] = [paths.get(linked.get(name), name) for name in item["files"]]
            recent.append(item)
        return {"secureStore": self.vault.backend is not None, "hasCredential": bool(self.reference),
                "sync": self.sync.status if self.sync else None,
                "config": self.settings, "popRunning": self.pop is not None, "running": self.receiver is not None, "error": self.error,
                "inbox": str(rag.DATA_DIR / "inbox"), "recent": recent,
                "revision": self.revision}


@asynccontextmanager
async def lifespan(app):
    service = MailService()
    app.state.mail = service
    await service.start()
    try:
        yield
    finally:
        await service.close()


@router.get("")
async def status(request: Request):
    return request.app.state.mail.status()


async def read_settings(request):
    # Keep secrets out of FastAPI's validation responses, including malformed requests.
    try:
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            raise ValueError
        data = await request.json()
        password = data.pop("password", None)
        if password is not None and (not isinstance(password, str) or not password or
                                     any(c in password for c in "\r\n\0")):
            raise ValueError
        settings = Settings.model_validate(data)
        return settings, password
    except Exception:
        raise HTTPException(422, "Mail-Einstellungen prüfen. Server, Port, Route oder Zugangsdaten ungültig.") from None


@router.put("")
async def configure(request: Request):
    service = request.app.state.mail
    settings, password = await read_settings(request)
    if password and not settings.external:
        raise HTTPException(422, "Zum Speichern von Zugangsdaten das externe Konto aktivieren.")
    try:
        await service.configure(settings, password=password)
    except CredentialError as exc:
        raise HTTPException(409, str(exc)) from None
    except Exception:
        raise HTTPException(409, "Mail-Port belegt oder Einstellungen nicht schreibbar.") from None
    return service.status()


@router.post("/test")
async def test_connection(request: Request):
    service = request.app.state.mail
    settings, password = await read_settings(request)
    account = settings.account
    if not account.host or not account.username:
        raise HTTPException(422, "Server und Benutzername fehlen.")
    try:
        async with service.lock:
            secret = password or await service.credential(account)
            await asyncio.to_thread(mail_protocols.test_connection, account, secret)
    except CredentialError as exc:
        raise HTTPException(409, str(exc)) from None
    except Exception:
        raise HTTPException(400, "Verbindung fehlgeschlagen. TLS, Anmeldung und Postfach prüfen.") from None
    return {"ok": True}


@router.delete("/credential")
async def forget(request: Request):
    service = request.app.state.mail
    try:
        await service.forget()
    except CredentialError as exc:
        raise HTTPException(409, str(exc)) from None
    except OSError:
        raise HTTPException(409, "Einstellungen nicht schreibbar.") from None
    return service.status()


@router.get("/revision")
async def revision(request: Request):
    from . import organisation
    return {"revision": request.app.state.mail.revision, "organisation": organisation._read("state").get("last")}


@router.post("/{delivery_id}/retry")
async def retry(request: Request, delivery_id: str):
    service = request.app.state.mail
    service.retry(delivery_id)
    return service.status()
