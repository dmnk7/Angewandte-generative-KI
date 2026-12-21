import json
import os
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import ollama

app = FastAPI()
BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
SERVICE_ERRORS = (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError)
UNAVAILABLE = "Ollama ist nicht erreichbar oder hat ungültig geantwortet."


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1)


class ChatRequest(BaseModel):
    model: str = Field(min_length=1)
    messages: list[Message] = Field(min_length=1)
    temperature: float = Field(default=0.2, ge=0, le=1)
    localOnly: bool = True


def client():
    return httpx.AsyncClient(base_url=BASE_URL, timeout=httpx.Timeout(300, connect=5), trust_env=False)


@app.get("/api/models")
async def list_models(localOnly: bool = True):
    options = []
    try:
        async with client() as api:
            async for entry in ollama.models(api, localOnly):
                name = entry["name"]
                options.append({"id": name, "label": name, "size": f"{entry.get('size', 0) / 1e9:.1f} GB"})
    except SERVICE_ERRORS as exc:
        raise HTTPException(502, UNAVAILABLE) from exc
    return {"models": options}


def prepare_chat(request: ChatRequest):
    # AP 4: enrich this turn with retrieved passages and return matching SourceRefs.
    return [message.model_dump() for message in request.messages], []


async def stream_chat(request: ChatRequest):
    try:
        async with client() as api:
            # Recheck the selected model before sending any conversation content.
            entries = [entry async for entry in ollama.models(api, request.localOnly, request.model)]
            if not any(item["name"] == request.model for item in entries):
                raise ValueError("Unavailable model")
            messages, sources = prepare_chat(request)
            payload = dict(model=request.model, messages=messages, stream=True,
                           options={"temperature": request.temperature})
            async for event in ollama.chat_events(api, payload):
                if event["type"] == "done":
                    event["sources"] = sources
                yield json.dumps(event) + "\n"
    except SERVICE_ERRORS:
        yield json.dumps({"type": "error", "message": "Antwort fehlgeschlagen. Prüfe Ollama und das gewählte Chatmodell."}) + "\n"


@app.post("/api/chat")
async def chat(request: ChatRequest):
    ollama.check_endpoint(httpx.URL(BASE_URL), request.localOnly)
    return StreamingResponse(stream_chat(request), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
