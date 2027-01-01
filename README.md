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

Ollama wird separat betrieben. Benötigt wird ein erreichbarer Server mit mindestens einem Chatmodell und einem Embedding-Modell, zum Beispiel `nomic-embed-text`:

```bash
ollama pull nomic-embed-text
```

`bash startDevServer.sh` startet FastAPI und Vite. Alternativ in zwei Terminals starten.

1. Im Projektverzeichnis eine Python-Umgebung anlegen und aktivieren. Dann `python -m pip install -r requirements.txt` und `python -m uvicorn backend.main:app --port 8000` ausführen.
2. Im Ordner `frontend` wie oben Vite starten.

Unter **Einstellungen → Demo-Modus** das Häkchen entfernen und speichern. Das Modell lässt sich im Chat oder in den Einstellungen wechseln. **Modelle aktualisieren** lädt die Liste erneut.

Im Live-Modus gilt dieselbe Oberfläche wie in der Demo: Ordnerwahl unten im Chat oder in den Einstellungen, rechts die Dateiliste mit Textvorschau. Nach der Ordnerwahl liest das Backend PDF-, Text-, Markdown-, CSV- und EML-Dateien, teilt sie in Abschnitte und legt die Vektoren lokal unter `data/` ab. Fragen im Chat holen die passenden Abschnitte, das Modell antwortet daraus und die Quellen `[1]`, `[2]` öffnen die Vorschau an der Fundstelle.

FastAPI liest die Umgebungsvariable `OLLAMA_BASE_URL` beim Start (Standard `http://localhost:11434`). Für entfernte Server muss zusätzlich **Nur lokale Verarbeitung** deaktiviert werden. Dabei kann der bisherige Verlauf mit der nächsten Frage übertragen werden. Die lokale Beschränkung prüft die Serveradresse und erkennbare Cloud-Modelle. Wie der Server Anfragen verarbeitet oder protokolliert, liegt beim Betreiber.

Der Verlauf bleibt im Arbeitsspeicher der Seite. `/neu`, Neuladen und Moduswechsel löschen ihn. Ein Modellwechsel behält ihn bei. Vite leitet die API-Pfade `/api/models`, `/api/chat`, `/api/index` und `/api/documents` an FastAPI weiter. Für ein separat bereitgestelltes Frontend dieselben Pfade ohne Antwortpufferung weiterleiten.

### Schnittstelle für AP 4

`backend/rag.py` indexiert die gewählten Ordner. `backend/hybrid.py` kombiniert die semantische Suche in Chroma mit einer lokalen Volltextsuche (SQLite FTS5, BM25). Der Volltextindex entsteht bei der ersten Frage aus den vorhandenen Chroma-Abschnitten und bleibt bis zum Neuindexieren oder Serverneustart im Arbeitsspeicher. Die PDFs müssen dafür nicht neu eingelesen werden.

Beide Suchwege liefern unabhängig voneinander bis zu 20 Kandidaten. Bei erkannten Kennungen oder Beträgen wie `MM-2017-001` oder `12.083,20` sucht die Volltextsuche zuerst danach. Ohne passenden Treffer berücksichtigt sie die übrigen Suchbegriffe. Die Rangfolge kombiniert Vektorähnlichkeit (45 %) und relativen BM25-Wert (55 %). Ohne Stichworttreffer zählt allein die Vektorsuche. Der angezeigte Wert ist ein Suchwert, keine Wahrscheinlichkeit für eine korrekte Antwort. Bis zu fünf Abschnitte (`RETRIEVAL_TOP_K`) gelangen mit möglichst vollständigen Seiten in den Modellkontext. Die Trefferzahl ist keine GUI-Einstellung.

Bei Rückfragen sendet die Oberfläche neben dem Gesprächsverlauf die Dokument-IDs und Seiten der zitierten Quellen mit. Das Backend erkennt typische Rückfragen anhand deutscher Formulierungen, ergänzt die Suchanfrage um die Vorfrage und durchsucht bei gültigen Verweisen die betreffenden Dateien auch auf anderen Seiten. Neue Namen, Kennungen oder ein expliziter Themenwechsel können die Suche wieder auf den gesamten Index ausweiten. Ohne Zitat dient die Vorfrage als Suchhilfe. Diese Zuordnung ist eine Heuristik und benötigt keinen zweiten Chatmodell-Aufruf. Der Gesprächsbezug bleibt auf den jeweiligen Chat beschränkt.

Der NDJSON-Stream liefert Textteile (`delta`) und am Ende Metadaten (`done`) oder einen Fehler (`error`). `done.sources` enthält nur Treffer, deren Nummer die aktuelle Antwort zitiert, z. B. `[2]` oder `[1, 3]`. Ohne gültigen Verweis bleibt die Liste leer. Die Nummern bleiben unverändert, damit die Links zur passenden Seite führen. Dieser Filter prüft die Zuordnung der Nummern, nicht die inhaltliche Richtigkeit einer Aussage.

### Automatische Tests ohne Ollama

- Im Projektverzeichnis mit aktivierter Python-Umgebung (Python 3.11+) `python -m unittest discover -s tests` ausführen.
- Im Ordner `frontend` mit Node.js 22.13+ `npm test` und `npm run build` ausführen.
