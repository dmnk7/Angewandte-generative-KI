"""Operations use server-side plans only. Clients cannot submit filesystem destinations."""
import asyncio
from contextlib import asynccontextmanager
from typing import Literal

import httpx
from fastapi import APIRouter, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from . import mail, organisation as org, rag

router = APIRouter(prefix="/api/organisation")


def run(fn, *args):
    try:
        return fn(*args)
    except httpx.HTTPError as error:
        raise HTTPException(502, "Ollama-Anfrage fehlgeschlagen. Modell und Verbindung prüfen.") from error
    except (ValueError, OSError) as error:
        raise HTTPException(409, str(error)) from error


def poll():
    try:
        run(org.scan)
        error = None
    except HTTPException as exc:
        error = exc.detail
    except Exception as exc:
        error = f"Automatische Ablage fehlgeschlagen ({type(exc).__name__})."
    with rag._index_lock:
        if org._read("monitor").get("error") != error:
            org._write("monitor", {"error": error})


async def watch(stop):
    while not stop.is_set():
        try:
            await asyncio.wait_for(stop.wait(), timeout=10)
        except asyncio.TimeoutError:
            await asyncio.to_thread(poll)


@asynccontextmanager
async def lifespan(app):
    async with mail.lifespan(app):
        stop = asyncio.Event()
        task = asyncio.create_task(watch(stop))
        try:
            yield
        finally:
            stop.set()
            await task


class Preview(BaseModel):
    action: Literal["organise", "rewind"]
    model: str = ""
    automatic: bool = True


class Confirm(BaseModel):
    id: str


class Toggle(BaseModel):
    enabled: bool


@router.get("")
def status():
    return run(org.status)


@router.post("/preview")
def preview(body: Preview):
    return run(org.preview, body.action, body.model, body.automatic)


@router.post("/confirm")
def confirm(body: Confirm):
    run(org.confirm, body.id)
    return status()


@router.post("/automatic")
def automatic(body: Toggle):
    run(org.automatic, body.enabled)
    return status()


@router.post("/import")
def upload(file: UploadFile, x_import: Literal["permanent"] = Header(), expectedFolder: str | None = Form(None)):
    run(org.upload, file.filename, file.file.read(rag.MAX_FILE_BYTES + 1), expectedFolder)
    return status()
