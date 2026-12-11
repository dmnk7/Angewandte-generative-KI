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

if ! command -v python3 >/dev/null 2>&1; then
  echo "Fehler: python3 ist nicht installiert." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Fehler: Node.js ist nicht installiert. Es wird Node.js >= 20.9 benötigt." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Fehler: npm ist nicht installiert." >&2
  exit 1
fi

if [[ ! -d "$VENV" ]]; then
  echo "Lege virtuelle Umgebung an: $VENV"
  python3 -m venv "$VENV"
fi

# shellcheck source=/dev/null
source "$VENV/bin/activate"

echo "Installiere Python-Abhängigkeiten …"
python -m pip install --upgrade pip
python -m pip install -r "$REQUIREMENTS"

cd "$FRONTEND"

echo "Installiere npm-Abhängigkeiten …"
npm install

echo "Starte Dev-Server (http://127.0.0.1:5173) …"
exec npm run dev
