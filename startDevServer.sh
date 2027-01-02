#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
FRONTEND="$ROOT/frontend"
VENV="$ROOT/.venv"
REQUIREMENTS="$ROOT/requirements.txt"

if [[ ! -d "$FRONTEND" ]]; then
  echo "Fehler: Ordner frontend/ nicht gefunden unter $ROOT" >&2
  exit 1
fi

# Prefer a project-local Node installation when available.
if [[ -x "$ROOT/.node/node_modules/.bin/node" ]]; then
  export PATH="$ROOT/.node/node_modules/.bin:$PATH"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Fehler: Node.js ist nicht installiert. Bitte Node.js ab 22.13 mit npm installieren." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Fehler: npm ist nicht installiert." >&2
  exit 1
fi

if [[ "${1:-}" == "--demo" ]]; then
  cd "$FRONTEND"
  npm install
  exec npm run dev
fi

# Chroma benötigt ein passendes ONNX-Runtime-Paket. Bestehende venv behalten.
if [[ ! -x "$VENV/bin/python" ]] || ! "$VENV/bin/python" -c 'import sys; sys.exit(not (3, 11) <= sys.version_info[:2] <= (3, 13))'; then
  VENV="$ROOT/.venv-rag"
fi

if [[ ! -x "$VENV/bin/python" ]]; then
  for candidate in python3.13 python3.12 python3.11 python3; do
    if command -v "$candidate" >/dev/null && "$candidate" -c 'import sys; sys.exit(not (3, 11) <= sys.version_info[:2] <= (3, 13))'; then
      "$candidate" -m venv "$VENV"
      break
    fi
  done
fi
if [[ ! -x "$VENV/bin/python" ]]; then
  echo "Fehler: Bitte Python 3.11 bis 3.13 für die RAG-Abhängigkeiten installieren." >&2
  exit 1
fi

# shellcheck source=/dev/null
source "$VENV/bin/activate"

echo "Installiere Python-Abhängigkeiten …"
python -m pip install --upgrade pip
python -m pip install -r "$REQUIREMENTS"

cd "$FRONTEND"

echo "Installiere npm-Abhängigkeiten …"
npm install

if lsof -nP -iTCP:8000 -sTCP:LISTEN >/dev/null 2>&1 || lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Fehler: Port 8000 oder 5173 ist schon belegt. Beende die alte Instanz, bevor du neu startest." >&2
  exit 1
fi

echo "Starte FastAPI (http://127.0.0.1:8000) …"
python -m uvicorn backend.main:app --app-dir "$ROOT" --host 127.0.0.1 --port 8000 &
API_PID=$!
trap 'kill "$API_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 50); do
  if curl -sf "http://127.0.0.1:8000/api/index" >/dev/null; then
    break
  fi
  if ! kill -0 "$API_PID" 2>/dev/null; then
    echo "Fehler: FastAPI ist nicht gestartet." >&2
    exit 1
  fi
  sleep 0.2
done

echo "Starte Dev-Server (http://127.0.0.1:5173) …"
npm run dev
