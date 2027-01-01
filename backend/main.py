import asyncio
import json
import os
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import hybrid, ollama, rag

app = FastAPI()
BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
SERVICE_ERRORS = (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError)
UNAVAILABLE = "Ollama ist nicht erreichbar oder hat ungültig geantwortet."
# Ollama kürzt sonst bei 4096 Token stillschweigend, dann fehlen Teile der Dokumente.
CONTEXT_TOKENS = 8192
# Anzahl der Suchtreffer für das Modell, unabhängig von der Zahl der Zitate.
RETRIEVAL_TOP_K = 5
NO_EMBEDDINGS = "Kein Embedding-Modell gefunden. Bitte `ollama pull nomic-embed-text` ausführen."


class SourcePointer(BaseModel):
    docId: str = Field(min_length=1, max_length=128)
    page: int = Field(ge=1)


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1)
    sources: list[SourcePointer] = Field(default_factory=list, max_length=20)


class ChatRequest(BaseModel):
    model: str = Field(min_length=1)
    messages: list[Message] = Field(min_length=1)
    temperature: float = Field(default=0.2, ge=0, le=1)
    localOnly: bool = True


class IndexRequest(BaseModel):
    folders: list[str] = Field(min_length=1)
    chunkSize: int = Field(default=800, ge=200, le=2000)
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


@app.get("/api/index")
async def index_status():
    return rag.snapshot()


@app.get("/api/documents")
async def list_documents():
    return {"documents": rag.list_documents()}


@app.get("/api/documents/{doc_id}")
async def read_document(doc_id: str):
    document = rag.get_document(doc_id)
    if document is None:
        raise HTTPException(404, "Dokument nicht gefunden.")
    return document


@app.get("/api/documents/{doc_id}/file")
async def read_file(doc_id: str):
    path = rag.document_path(doc_id)
    if path is None:
        raise HTTPException(404, "Die Originaldatei wurde nicht gefunden.")
    media_type = "application/pdf" if path.suffix.lower() == ".pdf" else "text/plain"
    return FileResponse(path, media_type=media_type, filename=path.name, content_disposition_type="inline",
                        headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})


@app.post("/api/index")
async def build_index(request: IndexRequest):
    ollama.check_endpoint(httpx.URL(BASE_URL), request.localOnly)
    try:
        async with client() as api:
            embedding = await ollama.embedding_model(api, request.localOnly)
    except SERVICE_ERRORS as exc:
        raise HTTPException(502, UNAVAILABLE) from exc
    if not embedding:
        raise HTTPException(503, NO_EMBEDDINGS)
    try:
        return await asyncio.to_thread(rag.build_index, request.folders, request.chunkSize, embedding)
    except rag.IndexProblem as exc:
        raise HTTPException(400, str(exc)) from exc
    except SERVICE_ERRORS as exc:
        raise HTTPException(502, "Indexierung fehlgeschlagen. Prüfe Ollama und das Embedding-Modell.") from exc
    except Exception as exc:
        raise HTTPException(500, "Indexierung fehlgeschlagen. Der lokale Index konnte nicht geschrieben werden.") from exc


def _follow_up(messages: list[Message]) -> hybrid.FollowUp | None:
    """Bezug nur aus abgeschlossenen Paaren dieses Chats, niemals aus globalem Zustand."""
    if messages[-1].role != "user" or not hybrid.is_follow_up(messages[-1].content):
        return None
    questions = []
    pages = ()
    # Ohne Zitat ggf. bis zur Ausgangsfrage zurückgehen, aber nicht über einen Themenwechsel.
    for i in range(len(messages) - 2, 0, -2):
        prompt, reply = messages[i - 1], messages[i]
        if prompt.role != "user" or reply.role != "assistant":
            break
        questions.append(prompt.content[:500])
        pages = tuple((ref.docId, ref.page) for ref in reply.sources)
        if pages or len(questions) == 3 or not hybrid.is_follow_up(prompt.content):
            break
    if not questions:
        return None
    questions.reverse()
    return hybrid.FollowUp(questions[0], pages, tuple(questions[1:]))


def prepare_chat(request: ChatRequest):
    messages = [message.model_dump(exclude={"sources"}) for message in request.messages]
    question = next((item.content for item in reversed(request.messages) if item.role == "user"), "")
    follow_up = _follow_up(request.messages)
    sources = rag.retrieve_sources(question, RETRIEVAL_TOP_K, follow_up=follow_up)
    if not sources:
        return messages, []

    context = rag.format_context(sources)
    # Alte Zitatnummern sind pro Antwort vergeben und können jetzt andere Dokumente meinen.
    history = messages[:-1]
    for item in history:
        if item["role"] == "assistant":
            item["content"] = rag.CITATION.sub("", item["content"])
    enriched = [{"role": "system", "content": rag.SYSTEM_PROMPT}, *history]
    last = messages[-1]
    if last["role"] == "user":
        enriched.append({
            "role": "user",
            "content": rag.QUESTION_TEMPLATE.format(context=context, question=last["content"]),
        })
    else:
        enriched.append(last)
    return enriched, rag.public_sources(sources)


async def stream_chat(request: ChatRequest):
    try:
        async with client() as api:
            # Recheck the selected model before sending any conversation content.
            entries = [entry async for entry in ollama.models(api, request.localOnly, request.model)]
            if not any(item["name"] == request.model for item in entries):
                raise ValueError("Unavailable model")
            messages, candidates = await asyncio.to_thread(prepare_chat, request)
            payload = dict(model=request.model, messages=messages, stream=True,
                           options={"temperature": request.temperature, "num_ctx": CONTEXT_TOKENS})
            answer = []
            async for event in ollama.chat_events(api, payload):
                if event["type"] == "delta":
                    answer.append(event["content"])
                elif event["type"] == "done":
                    # Ein Verweis wie [2] kann über mehrere Stream-Teile verteilt sein.
                    event["sources"] = rag.cited_sources(candidates, "".join(answer))
                yield json.dumps(event) + "\n"
    except SERVICE_ERRORS:
        yield json.dumps({"type": "error", "message": "Antwort fehlgeschlagen. Prüfe Ollama und das gewählte Chatmodell."}) + "\n"


@app.post("/api/chat")
async def chat(request: ChatRequest):
    ollama.check_endpoint(httpx.URL(BASE_URL), request.localOnly)
    return StreamingResponse(stream_chat(request), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
