"""Optional local diagnostics. Keep metadata only, in the server event loop."""
import os
from collections import deque
from datetime import datetime
from html import escape
from time import monotonic

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from . import rag

enabled = os.getenv("APP_DEBUG", "").lower() in {"1", "true", "yes"}
router = APIRouter()
recent = deque(maxlen=10)


class Trace:
    def __init__(self, request):
        self.started = monotonic()
        self.label = datetime.now().strftime("%H:%M:%S") + " · " + request.model
        self.label += " · Direktupload" if request.attachment else " · Ordnersuche"
        self.steps = []
        self.context = []
        self.end = None
        self.last = None
        self.step("Modell prüfen")
        if enabled:
            recent.appendleft(self)

    def step(self, label):
        now = monotonic()
        if not self.steps or self.steps[-1][1] != label:
            self.steps.append((now - self.started, label))
        self.last = now

    def finish(self, label):
        self.step(label)
        self.end = self.last

    def lines(self, now):
        yield f"{self.label} · {(self.end or now) - self.started:.1f} s"
        for seconds, label in self.steps:
            yield f"  +{seconds:.2f} s  {label}"
        if self.end is None:
            yield f"  Letztes Ereignis vor {now - self.last:.1f} s"
        yield from self.context


@router.get("/debug", response_class=HTMLResponse, include_in_schema=False)
async def dashboard():
    now = monotonic()
    lines = ["Anfragen · neueste zuerst"]
    if not recent:
        lines.append("Noch keine Chat-Anfrage seit dem Start.")
    for trace in recent:
        lines.append("")
        lines.extend(trace.lines(now))
    lines.extend(["", "Aktueller Ordnerindex"])
    index = rag.debug_inventory()
    if index is None:
        lines.append("Index gerade belegt …")
    else:
        lines.extend(index)
    return HTMLResponse(
        '<!doctype html><html lang="de"><meta charset="utf-8">'
        '<meta http-equiv="refresh" content="2"><title>RAG-Diagnose</title>'
        '<style>body{margin:2rem;font:16px system-ui}pre{white-space:pre-wrap;'
        'overflow-wrap:anywhere;line-height:1.55}</style><h1>RAG-Diagnose</h1>'
        '<p>Aktualisierung alle 2 Sekunden · Kontext zeigt die ausgewählten Seiten vor der Modellverarbeitung.</p>'
        '<pre>' + escape("\n".join(lines)) + '</pre></html>',
        headers={"Cache-Control": "no-store"},
    )
