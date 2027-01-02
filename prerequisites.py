"""Local installation guide. Uses only Python's standard library."""
import argparse
import json
import os
import re
import secrets
import shutil
import subprocess
import webbrowser
from html import escape
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parent
WINDOWS = os.name == "nt"
OLLAMA = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
BIN = ROOT / ".node/node_modules/.bin"
STEPS = ("Python", "Node.js", "npm", "Ollama", "Chatmodell", "Embedding-Modell", "Anwendung starten")


class CheckFailed(Exception):
    pass


def output(args):
    env = os.environ.copy()
    if not WINDOWS and (BIN / "node").is_file():
        env["PATH"] = str(BIN) + os.pathsep + env.get("PATH", "")
    executable = shutil.which(args[0], path=env.get("PATH"))
    if not executable:
        return ""
    try:
        result = subprocess.run([executable, *args[1:]], cwd=ROOT, env=env, capture_output=True,
                                text=True, timeout=10)
        return result.stdout.strip() if result.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def python_command():
    candidates = [["python3." + str(v)] for v in (13, 12, 11)] + [["python3"]]
    if WINDOWS:
        candidates = [["py", "-3." + str(v)] for v in (13, 12, 11)] + [["python"]]
    probe = "import sys, venv, ensurepip; print('.'.join(map(str, sys.version_info[:3])))"
    for cmd in candidates:
        version = output(cmd + ["-c", probe])
        if re.fullmatch(r"3\.1[123]\.\d+", version):
            return " ".join(cmd), version
    raise CheckFailed("Python 3.11–3.13 mit venv und ensurepip fehlt. Unter Linux ggf. python3-venv installieren.")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def local_json(base, path, body=None):
    if urlsplit(base).hostname not in ("localhost", "127.0.0.1", "::1"):
        raise CheckFailed("Der Assistent prüft nur lokale Dienste. Bitte OLLAMA_BASE_URL prüfen.")
    req = Request(base + path, data=json.dumps(body).encode() if body else None,
                  headers={"Content-Type": "application/json"})
    with build_opener(ProxyHandler({}), NoRedirect()).open(req, timeout=5) as response:
        return json.load(response)


def check_model(capability):
    models = local_json(OLLAMA, "/api/tags")["models"]
    for entry in models:
        name = entry["name"]
        if name.endswith(("-cloud", ":cloud")) or entry.get("remote_host") or entry.get("remote_model"):
            continue
        details = entry
        if entry.get("capabilities") is None:
            try:
                details = local_json(OLLAMA, "/api/show", {"model": name})
            except (OSError, ValueError):
                continue
        if details.get("remote_host") or details.get("remote_model"):
            continue
        caps = details.get("capabilities") or []
        if capability in caps:
            return name + (" · unterstützt Vision" if "vision" in caps else "")
    kind = "Chatmodell" if capability == "completion" else "Embedding-Modell"
    raise CheckFailed(f"Kein lokales {kind} mit bestätigter Funktion gefunden.")


def check(step):
    if step == 0:
        cmd, version = python_command()
        return f"Python {version} mit venv und ensurepip ({cmd})"
    if step == 1:
        version = output(["node", "--version"])
        match = re.fullmatch(r"v(\d+)\.(\d+)\.\d+", version)
        if not match or tuple(map(int, match.groups())) < (22, 13):
            raise CheckFailed(f"Node.js 22.13 oder neuer erforderlich. Gefunden: {version or 'keine Installation'}.")
        return "Node.js " + version
    if step == 2:
        version = output(["npm", "--version"])
        if not version:
            raise CheckFailed("npm wurde nicht gefunden. Bitte die Node.js-Installation prüfen.")
        return "npm " + version
    if step == 3:
        if not isinstance(local_json(OLLAMA, "/api/tags")["models"], list):
            raise CheckFailed("Ungültige Modellliste von Ollama.")
        return f"Ollama antwortet unter {OLLAMA}."
    if step in (4, 5):
        return check_model("completion" if step == 4 else "embedding")
    base = "http://127.0.0.1:5173"
    index = local_json(base, "/api/index")
    models = local_json(base, "/api/models")["models"]
    if not models:
        raise CheckFailed("FastAPI antwortet, findet aber kein lokales Chatmodell.")
    return f"Frontend, FastAPI und Modellliste erreichbar. Dokumente im Index: {index['documents']}. Ein leerer Index ist in Ordnung."


def instructions(step):
    if step == 6:
        if WINDOWS:
            cmd, _ = python_command()
            return ("Öffne zwei PowerShell-Fenster im Projektordner. Die ersten drei Befehle gehören ins erste Fenster, "
                    "die letzten beiden ins zweite. Warte, bis beide Server laufen.",
                    f"{cmd} -m venv .venv-rag\n.\\.venv-rag\\Scripts\\python.exe -m pip install -r requirements.txt\n"
                    ".\\.venv-rag\\Scripts\\python.exe -m uvicorn backend.main:app --port 8000\n\n"
                    "npm.cmd --prefix frontend ci\nnpm.cmd --prefix frontend run dev", "")
        return ("Öffne ein zweites Terminal im Projektordner. Das Skript installiert die Projektpakete und startet beide Server. "
                "Warte, bis Vite die Adresse anzeigt. Lass das Terminal geöffnet.",
                "bash startDevServer.sh", "")
    return [
        ("Installiere Python 3.11, 3.12 oder 3.13 mit venv und pip. Eine weitere Python-Version darf installiert bleiben.",
         "", "https://www.python.org/downloads/"),
        ("Installiere Node.js ab 22.13 mit npm. Eine aktuelle LTS-Version ist geeignet.",
         "node --version", "https://nodejs.org/"),
        ("Prüfe, ob der Paketmanager npm zusammen mit Node.js installiert wurde.",
         "npm --version", "https://nodejs.org/"),
        (f"Installiere Ollama separat und starte die App. Falls kein Dienst läuft, kannst du ihn alternativ im Terminal starten. Ziel: {OLLAMA}",
         "ollama serve", "https://ollama.com/download"),
        ("Ein lokales Chatmodell genügt für einzelne Dateien. Für Seitenbilder ein Modell mit Vision wählen. Beispiel für einen manuellen Download:",
         "ollama pull qwen3.5:9b", "https://ollama.com/library"),
        ("Für Direktuploads überspringbar. Für die Ordnersuche und die Indexierung von Mail-Importen wird ein lokales Embedding-Modell benötigt. Beispiel für einen manuellen Download:",
         "ollama pull nomic-embed-text", "https://ollama.com/library"),
    ][step]


class Wizard(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.page(False)

    def do_POST(self):
        self.page(True)

    def page(self, posted):
        server = self.server
        if self.headers.get("Host") != server.address or self.path != server.route:
            self.send_error(404)
            return
        if posted:
            raw_size = self.headers.get("Content-Length", "")
            size = int(raw_size) if re.fullmatch(r"[0-9]{1,2}", raw_size) else 0
            if not 0 < size < 64 or self.headers.get("Origin", server.origin) != server.origin:
                self.send_error(403)
                return
            action = self.rfile.read(size).decode("ascii", "replace")
            if server.step == len(STEPS):
                self.send_error(409)
                return
            if action == "action=check":
                try:
                    server.message = check(server.step)
                    server.passed = True
                except CheckFailed as exc:
                    server.passed, server.message = False, str(exc)
                except (OSError, ValueError, KeyError, TypeError):
                    server.passed = False
                    server.message = ("Anwendung noch nicht erreichbar. Startausgabe und Ports 5173/8000 prüfen."
                                      if server.step == 6 else "Ollama ist nicht erreichbar oder antwortet unerwartet. Dienst und Adresse prüfen.")
            elif action == "action=back" and server.step:
                server.move(-1)
            elif (action == "action=next" and server.passed) or (action == "action=skip" and server.step == 5):
                server.move(1)
            self.send_response(303)
            self.send_header("Location", server.route)
            self.end_headers()
            return

        step = server.step
        if step == len(STEPS):
            title = "Bereit für den ersten Chat"
            content = ('<p>Öffne <a href="http://127.0.0.1:5173/" target="_blank" rel="noreferrer">Lokalassistent</a>. '
                       'Unter <b>Einstellungen</b> den Demo-Modus ausschalten und speichern. '
                       'Lade z. B. <code>tests/manual/ticket.txt</code> hoch und frage nach dem Buchungscode.</p>'
                       '<p>Optionaler Mail-Import: Die Einrichtung des Postfachs erfolgt separat unter '
                       '<b>Einstellungen → E-Mail-Verarbeitung</b>. Sie ist für den ersten Chat nicht nötig.</p>'
                       '<p>Beende nur den Assistenten im ersten Terminal mit Strg+C. Die Anwendung läuft weiter.</p>')
        else:
            title = STEPS[step]
            try:
                text, command, link = instructions(step)
            except CheckFailed as exc:
                text, command, link = str(exc), "", ""
            content = f"<p>{escape(text)}</p>"
            if link:
                content += f'<a target="_blank" rel="noreferrer" href="{link}">Zur offiziellen Website ↗</a>'
            if command:
                content += f"<pre>{escape(command)}</pre>"
            status = "Erfüllt" if server.passed else "Bitte prüfen"
            if server.message:
                content += f'<p class="{"ok" if server.passed else "error"}"><b>{status}</b> · {escape(server.message)}</p>'
            content += '<form method="post">'
            if step:
                content += '<button name="action" value="back">Zurück</button>'
            content += '<button name="action" value="check">Prüfen</button>'
            if step == 5:
                content += '<button name="action" value="skip">Überspringen</button>'
            content += f'<button name="action" value="next" {"" if server.passed else "disabled"}>Weiter</button></form>'
            content += '<small>Erst prüfen, dann bei Bedarf die Anleitung ausführen und erneut prüfen. Der Assistent installiert nichts. Nach PATH-Änderungen in einem neuen Terminal neu starten.</small>'
        html = (ROOT / "setup-guide.html").read_text(encoding="utf-8")
        payload = html.replace("{step}", str(min(step + 1, len(STEPS)))).replace("{count}", str(len(STEPS)))
        payload = payload.replace("{title}", title).replace("{content}", content).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "same-origin")
        self.end_headers()
        self.wfile.write(payload)


class Guide(HTTPServer):
    def __init__(self):
        super().__init__(("127.0.0.1", 0), Wizard)
        self.address = f"127.0.0.1:{self.server_port}"
        self.origin = "http://" + self.address
        self.route = "/" + secrets.token_urlsafe(24)
        self.step = 0
        self.move(0)

    def move(self, offset):
        self.step += offset
        self.passed = False
        self.message = ""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true", help="Nur die Adresse ausgeben")
    args = parser.parse_args()
    with Guide() as guide:
        url = guide.origin + guide.route
        print(f"Installationsassistent: {url}\nZum Beenden Strg+C drücken.", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            guide.serve_forever()
        except KeyboardInterrupt:
            pass
