"""Local configuration, receiver lifecycle and workflow scheduling."""
import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from . import rag, workflows
from .mail_routes import Settings
from .smtp_receiver import Receiver
from .pop3 import EmptyMailbox

router = APIRouter(prefix="/api/mail")


class MailService:
    def __init__(self):
        self.config = rag.DATA_DIR / "mail.json"
        self.settings = Settings()
        self.receiver = None
        self.pop = None
        self.error = None
        self.lock = asyncio.Lock()
        self.worker = asyncio.Lock()
        self.tasks = set()
        self.recent = {}
        self.revision = 0

    async def configure(self, settings, persist=True):
        async with self.lock:
            failed = []
            old = self.receiver
            new = None
            if settings.enabled:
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
                if settings.popEnabled:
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
                    workflows.write_json(self.config, settings.model_dump())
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
        if self.config.exists():
            try:
                self.settings = Settings.model_validate_json(self.config.read_bytes())
                await self.configure(self.settings, persist=False)
            except (OSError, ValueError):
                self.error = "Mail-Dienste konnten nicht starten. Einstellungen und Port prüfen."
        for path, manifest in await asyncio.to_thread(self.load_deliveries):
            self.remember(path, manifest)
            if manifest["status"] == "wartet":
                self.schedule(path, manifest)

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
        if self.pop:
            await self.pop.close()
        if self.receiver:
            await self.receiver.close()
        if self.tasks:
            await asyncio.gather(*self.tasks)

    def status(self):
        return {"config": self.settings, "popRunning": self.pop is not None, "running": self.receiver is not None, "error": self.error,
                "inbox": str(rag.DATA_DIR / "inbox"), "recent": list(reversed(self.recent.values())),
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


@router.put("")
async def configure(request: Request, settings: Settings):
    service = request.app.state.mail
    try:
        await service.configure(settings)
    except OSError as exc:
        raise HTTPException(409, "SMTP- oder POP3-Port belegt oder Einstellungen nicht schreibbar.") from exc
    return service.status()


@router.get("/revision")
async def revision(request: Request):
    return {"revision": request.app.state.mail.revision}


@router.post("/{delivery_id}/retry")
async def retry(request: Request, delivery_id: str):
    service = request.app.state.mail
    service.retry(delivery_id)
    return service.status()
