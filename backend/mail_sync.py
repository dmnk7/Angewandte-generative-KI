"""One mailbox session per poll. Remember committed deliveries and intentional skips."""
import asyncio
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from . import mail_protocols, mail_routes, workflows


def now():
    return datetime.now(timezone.utc).isoformat()


class Ledger:
    def __init__(self, path):
        self.path = path
        self.unwritten = set()

    def remember(self, keys):
        self.unwritten.update(keys)
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS processed (id TEXT PRIMARY KEY)")
            db.executemany("INSERT OR IGNORE INTO processed VALUES (?)", ((key,) for key in self.unwritten))
        self.unwritten.clear()

    def pending(self, entries):
        if self.unwritten:
            self.remember(())
        with closing(sqlite3.connect(self.path)) as db:
            return [(key, uid) for key, uid in entries
                    if not db.execute("SELECT 1 FROM processed WHERE id=?", (key,)).fetchone()]


class Sync:
    def __init__(self, account, secret, ledger, accept):
        self.account = account
        self.secret = secret
        self.ledger = ledger
        self.accept = accept
        self.stopping = asyncio.Event()
        self.status = {"state": "starting", "lastAttempt": None, "lastSuccess": None,
                       "imported": 0, "skipped": 0, "pending": 0}
        self.task = None

    def start(self):
        self.task = asyncio.create_task(self.run())

    async def close(self):
        self.stopping.set()
        if self.task:
            await self.task
        self.secret = None

    async def run(self):
        while not self.stopping.is_set():
            await self.poll()
            try:
                await asyncio.wait_for(self.stopping.wait(), timeout=self.account.interval)
            except TimeoutError:
                pass

    async def ingest(self, key, raw):
        if raw is None or len(raw) > mail_protocols.LIMIT:
            return False
        try:
            intake = await asyncio.to_thread(mail_routes.parse, raw, "", self.account.username)
        except (ValueError, LookupError, RecursionError, TypeError):
            return False
        intake.metadata.update(remoteId=key, protocol=self.account.protocol)
        try:
            await self.accept(intake, self.account.workflow)
        except workflows.NoSelectedContent:
            return False
        return True

    async def poll(self):
        self.status.update(state="connecting", lastAttempt=now(), error=None)
        stage = "TLS, Server, Anmeldung und Postfach prüfen."
        try:
            session = mail_protocols.connect(self.account, self.secret)
            box = await asyncio.to_thread(session.__enter__)
            try:
                self.status["state"] = "syncing"
                stage = "Nachrichtenkennungen konnten nicht abgerufen werden."
                entries = await asyncio.to_thread(box.identifiers)
                stage = "Lokalen Abgleichspeicher prüfen."
                pending = await asyncio.to_thread(self.ledger.pending, entries)
                self.status["pending"] = len(pending)
                for key, uid in pending[:25]:
                    if self.stopping.is_set():
                        return
                    stage = "Abruf der Nachricht fehlgeschlagen."
                    raw = await asyncio.to_thread(box.read, uid)
                    if self.stopping.is_set():
                        return
                    stage = "Lokale Ablage und Speicherplatz prüfen."
                    saved = await self.ingest(key, raw)
                    await asyncio.to_thread(self.ledger.remember, [key])
                    self.status["imported" if saved else "skipped"] += 1
                    self.status["pending"] -= 1
                stage = "Verbindung konnte nicht beendet werden."
            finally:
                await asyncio.to_thread(session.__exit__, None, None, None)
            self.status.update(state="ok", lastSuccess=now())
        except Exception:
            # Protocol and keychain error text can contain authentication data.
            self.status.update(state="error", error=stage)
