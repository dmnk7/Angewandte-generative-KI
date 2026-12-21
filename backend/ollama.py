"""HTTP boundary to an independently managed Ollama service."""
import json
from ipaddress import ip_address

import httpx
from fastapi import HTTPException


def check_endpoint(url: httpx.URL, local_only: bool):
    if not local_only or url.host == "localhost":
        return
    try:
        if ip_address(url.host).is_loopback:
            return
    except ValueError:
        pass
    raise HTTPException(403, "Für diesen Ollama-Server muss die lokale Beschränkung deaktiviert werden.")


def is_remote(model: dict, name: str):
    return bool(model.get("remote_model") or model.get("remote_host") or name.endswith(("-cloud", ":cloud")))


async def models(client: httpx.AsyncClient, local_only: bool, selected=None):
    check_endpoint(client.base_url, local_only)
    response = await client.get("/api/tags", timeout=10)
    response.raise_for_status()
    entries = response.json()["models"]
    if not isinstance(entries, list):
        raise ValueError("Invalid model list")
    for entry in entries:
        name = entry["name"]
        if local_only and is_remote(entry, name):
            continue
        if selected and name != selected:
            continue
        capabilities = entry.get("capabilities")
        if capabilities is None:
            # Older servers may not implement model introspection.
            info = await client.post("/api/show", json={"model": name}, timeout=10)
            if info.is_success:
                details = info.json()
                capabilities = details.get("capabilities")
                if local_only and is_remote(details, name):
                    continue
        if capabilities and "completion" not in capabilities:
            continue
        yield entry


async def chat_events(client: httpx.AsyncClient, payload: dict):
    async with client.stream("POST", "/api/chat", json=payload) as response:
        response.raise_for_status()
        async for line in response.aiter_lines():
            if not line.strip():
                continue
            data = json.loads(line)
            if "error" in data:
                raise ValueError("Ollama stream error")
            text = data.get("message", {}).get("content", "")
            if not isinstance(text, str):
                raise ValueError("Invalid message")
            if text:
                yield {"type": "delta", "content": text}
            if data.get("done") is True:
                yield {
                    "type": "done",
                    "model": payload["model"],
                    "tokens": int(data.get("eval_count", 0)),
                    "durationMs": round(data.get("total_duration", 0) / 1_000_000),
                }
                return
    raise ValueError("Incomplete response")
