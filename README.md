# Angewandte-generative-KI

## Kurzbeschreibung

Wir entwickeln einen lokalen KI-Assistenten für die persönliche Dokumentenverwaltung. Das System durchsucht lokale Dateien per Chat, beantwortet Fragen direkt mit Angabe der jeweiligen Quelle und organisiert neue sowie bestehende Dokumente automatisch. Da die Kernfunktionen lokal laufen, bleiben sensible Daten auf dem eigenen Rechner.

## Minimal- und Optimalversion

### Minimalversion

* Lokale Dokumentensuche (ChatBot)
* Quellenverweise
* Benutzeroberfläche (GUI)
* Dokumenten-Management
* Mails lesen -> Mailserver zum forwarden

### Optimalversion (Nice-to-have)

* Kalender auslesen
* Kontakte lesen
* Externe API als Experte
* CLI


| AP Nr. | Beschreibung                                 | Wer              |         | Status      |
| ------ | -------------------------------------------- | ---------------- | ------- | ----------- |
| 1      | Repo anlegen, allgemeine Planung             | Alle             | Woche 1 | In Progress |
| 2      | GUI entwerfen                                | Dominik + Moritz | Woche 2 | Open        |
| 3      | LLM Auswahl + Erste Einrichtung              | Robert           | Woche 2 | Done        |
| 4      | RAG aufsetzen                                | Dominik + Moritz | Woche 3 | Open        |
| 5      | LLM in GUI implementieren                    | Robert           | Woche 3 | In Progress |
| 6      | Datei-Sortierungsfunktion                    | Alle             | Woche 4 | Open        |
| 7      | Finale Zusammenführung (evtl. Zusatzfeature) | Alle             | Woche 4 | Open        |
| 8      | Präsentation, Doku, Evaluation               | Alle             | Woche 5 | Open        |

### Doku & Evaulation

* Doku: Kurz, wenig technisch (minimal), Sinn des Projekts & Arbeitsverteilung ist wichtig
* Evaluation: Kein Bericht nur in der Präsi erwähnen, Nutzerstudie oder LLM as Judge, Zeigen, dass Projekt funktioniert 

**möglichst viel von Nice to Have umsetzen**

## Entwicklung

### Frontend ohne Python oder Ollama

Mit Node.js 22.13+ im Ordner `frontend` zuerst `npm install` und dann `npm run dev` ausführen.
Alternativ startet `bash startDevServer.sh --demo` nur Vite.
Unter http://127.0.0.1:5173 öffnet sich beim ersten Besuch die Demo mit Beispieldateien und simulierten Antworten.
Der Browser merkt sich nur die Moduswahl. Bei einem früheren Live-Start unter **Einstellungen → Demo-Modus** wieder einschalten und speichern.

### Live-Chat

Ollama wird separat betrieben. Benötigt wird ein erreichbarer Server mit mindestens einem Chatmodell.
`bash startDevServer.sh` startet FastAPI und Vite. Alternativ in zwei Terminals starten.

1. Im Projektverzeichnis eine Python-Umgebung anlegen und aktivieren. Dann `python -m pip install -r requirements.txt` und `python -m uvicorn backend.main:app --port 8000` ausführen.
2. Im Ordner `frontend` wie oben Vite starten.

Unter **Einstellungen → Demo-Modus** das Häkchen entfernen und speichern. Das Modell lässt sich im Chat oder in den Einstellungen wechseln. **Modelle aktualisieren** lädt die Liste erneut. Die Demo-Dokumente sind im Live-Modus ausgeblendet. Dokumentzugriff folgt mit AP 4.

FastAPI liest die Umgebungsvariable `OLLAMA_BASE_URL` beim Start (Standard `http://localhost:11434`). Für entfernte Server muss zusätzlich **Nur lokale Verarbeitung** deaktiviert werden. Dabei kann der bisherige Verlauf mit der nächsten Frage übertragen werden. Die lokale Beschränkung prüft die Serveradresse und erkennbare Cloud-Modelle. Wie der Server Anfragen verarbeitet oder protokolliert, liegt beim Betreiber.

Der Verlauf bleibt im Arbeitsspeicher der Seite. `/neu`, Neuladen und Moduswechsel löschen ihn. Ein Modellwechsel behält ihn bei. Vite leitet `GET /api/models` und `POST /api/chat` an FastAPI weiter. Für ein separat bereitgestelltes Frontend dieselben Pfade ohne Antwortpufferung weiterleiten.

### Schnittstelle für AP 4

`backend/main.py` bereitet in `prepare_chat` die Nachrichten für den aktuellen Aufruf vor. Hier können die gefundenen Passagen ergänzt und passende Quellen gemäß `SourceRef` in `frontend/src/types.ts` zurückgegeben werden. Der NDJSON-Stream enthält Textteile (`delta`) und am Ende Metadaten mit Quellen (`done`) oder einen Fehler (`error`).

### Automatische Tests ohne Ollama

- Im Projektverzeichnis mit aktivierter Python-Umgebung (Python 3.11+) `python -m unittest discover -s tests` ausführen.
- Im Ordner `frontend` mit Node.js 22.13+ `npm test` und `npm run build` ausführen.
