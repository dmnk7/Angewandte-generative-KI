import json
import unittest
from unittest.mock import patch

import httpx


from backend import main


class ChatTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.api = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://test"))
        self.calls = []
        self.tags = [{"name": "example:7b", "size": 2000000000}]
        self.output = [
            {"message": {"thinking": "private", "content": "Grü"}},
            {"message": {"content": "ße"}, "done": True, "eval_count": 4, "total_duration": 5000000},
        ]
        self.payload = {
            "model": "example:7b", "temperature": 0.4,
            "messages": [{"role": "user", "content": "Hallo"},
                         {"role": "assistant", "content": "Hi"},
                         {"role": "user", "content": "Wie geht es dir?"}],
        }
        self.enterContext(patch.object(main, "BASE_URL", "http://localhost:11434"))
        self.enterContext(patch.object(main, "client", lambda: httpx.AsyncClient(
            base_url=main.BASE_URL, transport=httpx.MockTransport(self.ollama))))

    def ollama(self, request):
        self.calls.append(request)
        if request.url.path == "/api/tags":
            if self.tags is None:
                raise httpx.ConnectError("offline")
            return httpx.Response(200, json={"models": self.tags})
        if request.url.path == "/api/show":
            return httpx.Response(200, json={"capabilities": ["completion"]})
        self.assertEqual(request.url.path, "/api/chat")
        return httpx.Response(200, text="\n".join(map(json.dumps, self.output)))

    async def chat(self):
        response = await self.api.post("/api/chat", json=self.payload)
        self.assertEqual(response.status_code, 200)
        return [json.loads(line) for line in response.text.splitlines()]

    async def test_discovery(self):
        self.tags.extend([{"name": "vector", "capabilities": ["embedding"]},
                          {"name": "remote", "remote_host": "example.org"}])
        self.assertEqual((await self.api.get("/api/models")).json()["models"],
                         [{"id": "example:7b", "label": "example:7b", "size": "2.0 GB"}])
        self.tags = []
        self.assertEqual((await self.api.get("/api/models")).json(), {"models": []})
        self.assertEqual((await self.chat())[0]["type"], "error")
        self.assertFalse(any(call.url.path == "/api/chat" for call in self.calls))

    async def test_stream_and_history(self):
        self.assertEqual(await self.chat(), [
            {"type": "delta", "content": "Grü"}, {"type": "delta", "content": "ße"},
            {"type": "done", "model": "example:7b", "tokens": 4, "durationMs": 5, "sources": []},
        ])
        self.assertEqual(json.loads(self.calls[-1].content), {
            "model": "example:7b", "messages": self.payload["messages"],
            "stream": True, "options": {"temperature": 0.4},
        })
        self.payload["messages"] = self.payload["messages"][-1:]
        await self.chat()
        self.assertEqual(len(json.loads(self.calls[-1].content)["messages"]), 1)

    async def test_external_endpoint(self):
        main.BASE_URL = "http://external.example:11434"
        self.assertEqual((await self.api.get("/api/models")).status_code, 403)
        self.assertEqual((await self.api.post("/api/chat", json=self.payload)).status_code, 403)
        self.assertFalse(self.calls)
        self.payload["localOnly"] = False
        self.assertEqual((await self.chat())[-1]["type"], "done")
        self.assertEqual(self.calls[-1].url.host, "external.example")

    async def test_errors(self):
        self.output.pop()
        self.assertEqual((await self.chat())[-1]["type"], "error")
        self.output.append({"error": "failed"})
        self.assertEqual((await self.chat())[-1]["type"], "error")
        self.tags = None
        self.assertEqual((await self.api.get("/api/models")).status_code, 502)
        self.assertEqual((await self.chat())[0]["type"], "error")

    async def test_reject_invalid_request(self):
        self.payload["messages"] = [{"role": "system", "content": "test"}]
        self.assertEqual((await self.api.post("/api/chat", json=self.payload)).status_code, 422)
        self.assertFalse(self.calls)
