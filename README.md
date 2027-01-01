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

Ollama wird separat betrieben. Für einzelne Anhänge genügt ein Chatmodell. Für die Ordnerindexierung wird zusätzlich ein Embedding-Modell benötigt, zum Beispiel `nomic-embed-text`:

```bash
ollama pull nomic-embed-text
```

`bash startDevServer.sh` startet FastAPI und Vite. Das Skript nutzt Python 3.11–3.13 und legt bei einer inkompatiblen oder fehlenden `.venv` die separate Umgebung `.venv-rag` an. Alternativ in zwei Terminals starten.

1. Im Projektverzeichnis eine Python-Umgebung anlegen und aktivieren. Dann `python -m pip install -r requirements.txt` und `python -m uvicorn backend.main:app --port 8000` ausführen.
2. Im Ordner `frontend` wie oben Vite starten.

Unter **Einstellungen → Demo-Modus** das Häkchen entfernen und speichern. Das Modell lässt sich im Chat oder in den Einstellungen wechseln. **Modelle aktualisieren** lädt die Liste erneut.

Im Live-Modus gilt dieselbe Oberfläche wie in der Demo: Ordnerwahl unten im Chat oder in den Einstellungen, rechts die Dateiliste mit Textvorschau. Nach der Ordnerwahl liest das Backend PDF-, Text-, Office-, OpenDocument-, Markdown-, CSV- und EML-Dateien, teilt sie in Abschnitte und legt die Vektoren lokal unter `data/` ab. Fragen im Chat holen die passenden Abschnitte, das Modell antwortet daraus und die Quellen `[1]`, `[2]` öffnen die Vorschau an der Fundstelle.

FastAPI liest die Umgebungsvariable `OLLAMA_BASE_URL` beim Start (Standard `http://localhost:11434`). Für entfernte Server muss zusätzlich **Nur lokale Verarbeitung** deaktiviert werden. Dabei kann der bisherige Verlauf mit der nächsten Frage übertragen werden. Die lokale Beschränkung prüft die Serveradresse und erkennbare Cloud-Modelle. Wie der Server Anfragen verarbeitet oder protokolliert, liegt beim Betreiber.

Der Verlauf bleibt im Arbeitsspeicher der Seite. `/neu`, Neuladen und Moduswechsel löschen ihn. Ein Modellwechsel behält ihn bei. Vite leitet die API-Pfade `/api/models`, `/api/chat`, `/api/index` und `/api/documents` an FastAPI weiter. Für ein separat bereitgestelltes Frontend dieselben Pfade ohne Antwortpufferung weiterleiten.

### Dateiformate und Quellen

Direktupload und Ordnerindex unterstützen dieselben neun Formate. Auf dem Rechner sind weder Microsoft Office noch LibreOffice erforderlich. Nach dem Update den Server neu starten und bestehende Ordner erneut indexieren, damit neue Formate und Abschnittsverweise in die Suche einfließen.

| Dateiformat | Auswertung | Quellenangabe |
| --- | --- | --- |
| PDF | Eingebetteter Text, optional OCR und beim Direktupload Seitenbilder | Originalseite |
| Word DOCX, Writer ODT | Text, Überschriften, Tabellen sowie Kopf- und Fußzeilen | Überschrift oder Abschnittsnummer |
| Excel XLSX, Calc ODS | Blattname, Zeilen, Spalten und gespeicherte Werte | Blatt und Zellbereich |
| CSV | Tabellenzeilen mit automatisch erkanntem Trennzeichen | Zeilenbereich |
| Markdown MD | Text mit Abschnitten anhand von Überschriften mit `#` | Überschrift oder Abschnittsnummer |
| TXT | UTF-8-Text | Textansicht |
| EML | Kopfzeilen und Nachrichtentext, ohne Dateianhänge | Textansicht |

Die Office-Vorschau zeigt extrahierte Inhalte. Schriftbild, exakte Druckseiten, eingebettete Bilder und Diagramme werden nicht rekonstruiert. Für visuelle Fragen das Dokument als PDF exportieren und mit **Vision** anhängen. Alte Binärformate wie DOC und XLS zuerst als DOCX, ODT, XLSX oder ODS speichern.

Tabellen werden in Blöcke von bis zu 20 nicht leeren Zeilen eingeteilt. Die erste belegte Zeile dient als Spaltenüberschrift und wird in späteren Blöcken wiederholt. Die erste Spalte der Vorschau enthält die ursprüngliche Zeilennummer. Formeln werden nicht ausgeführt. Gespeicherte Ergebnisse können veraltet sein. Fehlt ein Ergebnis, steht nach Möglichkeit die Formel im Text. Vor wichtigen Berechnungen die Tabelle im Office-Programm neu berechnen und speichern. Die Ordnersuche liefert nur ausgewählte Ausschnitte und eignet sich daher nicht für verlässliche Summen über ganze Arbeitsmappen.

**Kurzer Funktionstest für Office**

1. Eine Datei mit der Überschrift „Vertrag“ und dem Satz „Die Kündigungsfrist beträgt drei Monate.“ als DOCX und ODT speichern.
2. Beide Dateien einzeln hochladen und jeweils „Wie lange ist die Kündigungsfrist? Bitte mit Quelle.“ fragen. Die Quelle sollte den Abschnitt „Vertrag“ öffnen.
3. In Excel oder Calc auf dem Blatt „Reisen“ die Spalten „Ziel“ und „Code“ anlegen. In Zeile 2 „Bonn“ und „SOL-3514“ eintragen. Als XLSX und ODS speichern.
4. Beide Dateien einzeln hochladen und „Wie lautet der Code für Bonn?“ fragen. Erwartet wird SOL-3514 mit einer Quelle für „Reisen · A1:B2“. Beim Anklicken erscheint die Tabelle.
5. Mit einem verfügbaren Embedding-Modell die Testdateien in einem Testordner indexieren. „Indexierte Ordner“ auswählen, erneut fragen und die Fundstellen prüfen. Eine Neuindexierung ersetzt den aktiven Index.

### Direktupload und Funktionstest

1. Ollama separat starten. Im Projektverzeichnis `bash startDevServer.sh` ausführen und http://127.0.0.1:5173 öffnen.
2. Unter **Einstellungen** den Demo-Modus ausschalten, speichern und ein Chatmodell mit Vision wählen. Kein Ordner muss indexiert sein.
3. Über **Datei für den Chat hinzufügen** rechts die Datei `tests/manual/shape.pdf` hochladen. Auf **Anhang aktiv** warten und fragen „Welche Farbe und Form siehst du? Bitte mit Quelle [1].“ Erwartet wird ein roter Kreis. Die Quelle öffnet Seite 1.
4. Über die Büroklammer `tests/manual/ticket.txt` hochladen. Auf den Wechsel des Dateinamens warten und fragen „Wie lautet der Buchungscode?“ Erwartet wird **RS-69317**. Die Rückfrage „Wann ist die Abfahrt?“ sollte **12. April, 09:30 Uhr** ergeben.
5. Über die Auswahl oberhalb des Chats zu `shape.pdf` zurückwechseln. Nur das gewählte Dokument und die dazugehörigen Gesprächsrunden werden mit der Frage übermittelt. **Indexierte Ordner** wechselt zurück zur bestehenden Ordnersuche.
6. **Neue Unterhaltung** entfernt alle Anhänge und den Verlauf. Ein bestehender Ordnerindex bleibt erhalten. Ohne Anhang und ohne indexierte Dateien fordert die Oberfläche zur Dokumentauswahl auf.

Direkte Anhänge landen nicht im Ordnerindex. Sie bleiben bis zum Neuladen, Moduswechsel oder einer neuen Unterhaltung im Tab. FastAPI übergibt den Text der gewählten Datei sowie bei Vision-Modellen die ausgewählten PDF-Seitenbilder an den konfigurierten Ollama-Server. Bei externer Verarbeitung umfasst das auch den ausgewählten Anhang. Bei reinen Textmodellen werden nur verfügbare Texte und OCR-Ergebnisse verwendet.

### PDF-Verarbeitung beim Direktupload

Unter **Einstellungen → Grenzen für Direktuploads → PDF-Verarbeitung** den Modus auswählen und die Datei danach erneut hochladen.

- **Automatisch** ist voreingestellt. Reine Textseiten werden ohne Seitenbild verarbeitet. Seiten ohne Text, mit Anmerkungen oder erkannten Grafiken werden zusätzlich als Bild bereitgestellt. Die Erkennung ist heuristisch.
- **Nur eingebetteter Text** verzichtet auf Seitenbilder und OCR. Fehlt einer Seite eingebetteter Text, bittet die Anwendung um einen anderen Modus.
- **Vision** rendert jede Seite. Für die Bildauswertung muss das ausgewählte Ollama-Modell Vision unterstützen.

Die Moduswahl gilt nur für angehängte PDFs. Die Ordnersuche verwendet weiterhin Text und gegebenenfalls die lokale OCR.

### Grenzen für Direktuploads

Im Live-Modus unter **Einstellungen → Grenzen für Direktuploads** ändern und **Speichern** wählen. Die Werte bleiben im jeweiligen Browser gespeichert. **Standardwerte wiederherstellen** wird beim Speichern übernommen. Die Ordnerindexierung verwendet eigene Grenzen.

| Einstellung | Standard | Einstellbereich |
| --- | ---: | ---: |
| Dateigröße | 20 MiB | 1–128 MiB |
| PDF-Seiten | 16 | 1–128 |
| Textzeichen | 24.000 | 1–500.000 |
| Alle Seitenbilder zusammen, Base64 | 20 MB | 1–128 MB |
| Lange Bildkante bei maximal 150 dpi | 1.800 px | 256–4.096 px |
| Obergrenze für den angeforderten Kontext | 32.768 Token | 2.048–262.144 Token |

Die Uploadgrenzen gelten für neue Dateien. Bei anderen Formaten als PDF sind maximal 128 logische Abschnitte je Direktupload möglich. Für eine andere Bildauflösung die Datei erneut hochladen. Die Kontextgrenze gilt ab der nächsten Frage zum Anhang. Der Server schätzt den erforderlichen Kontext aus Text, Verlauf und Seitenbildern und begrenzt die Anfrage auf den eingestellten Wert. Das tatsächliche Kontextfenster und der Tokenverbrauch hängen vom Modell und der Ollama-Konfiguration ab. Eine erfolgreiche Dateiübernahme garantiert keine vollständige Auswertung. Bei langen Dokumenten die Auflösung verringern, das Dokument teilen oder die Ordnersuche nutzen.

### Schnittstelle für AP 4

`backend/rag.py` indexiert die gewählten Ordner. `backend/hybrid.py` kombiniert die semantische Suche in Chroma mit einer lokalen Volltextsuche (SQLite FTS5, BM25). Der Volltextindex entsteht bei der ersten Frage aus den vorhandenen Chroma-Abschnitten und bleibt bis zum Neuindexieren oder Serverneustart im Arbeitsspeicher. Die PDFs müssen dafür nicht neu eingelesen werden.

Beide Suchwege liefern unabhängig voneinander bis zu 20 Kandidaten. Bei erkannten Kennungen oder Beträgen wie `MM-2017-001` oder `12.083,20` sucht die Volltextsuche zuerst danach. Ohne passenden Treffer berücksichtigt sie die übrigen Suchbegriffe. Die Rangfolge kombiniert Vektorähnlichkeit (45 %) und relativen BM25-Wert (55 %). Ohne Stichworttreffer zählt allein die Vektorsuche. Der angezeigte Wert ist ein Suchwert, keine Wahrscheinlichkeit für eine korrekte Antwort. Bis zu fünf Abschnitte (`RETRIEVAL_TOP_K`) gelangen mit möglichst vollständigen Seiten in den Modellkontext. Die Trefferzahl ist keine GUI-Einstellung.

Bei Rückfragen sendet die Oberfläche neben dem Gesprächsverlauf die Dokument-IDs und Seiten der zitierten Quellen mit. Das Backend erkennt typische Rückfragen anhand deutscher Formulierungen, ergänzt die Suchanfrage um die Vorfrage und durchsucht bei gültigen Verweisen die betreffenden Dateien auch auf anderen Seiten. Neue Namen, Kennungen oder ein expliziter Themenwechsel können die Suche wieder auf den gesamten Index ausweiten. Ohne Zitat dient die Vorfrage als Suchhilfe. Diese Zuordnung ist eine Heuristik und benötigt keinen zweiten Chatmodell-Aufruf. Der Gesprächsbezug bleibt auf den jeweiligen Chat beschränkt.

Der NDJSON-Stream liefert Textteile (`delta`) und am Ende Metadaten (`done`) oder einen Fehler (`error`). `done.sources` enthält nur Treffer, deren Nummer die aktuelle Antwort zitiert, z. B. `[2]` oder `[1, 3]`. Ohne gültigen Verweis bleibt die Liste leer. Die Nummern bleiben unverändert, damit die Links zur passenden Seite führen. Dieser Filter prüft die Zuordnung der Nummern, nicht die inhaltliche Richtigkeit einer Aussage.

### Automatische Tests ohne Ollama

- Im Projektverzeichnis mit aktivierter Python-Umgebung (Python 3.11+) `python -m unittest discover -s tests` ausführen.
- Im Ordner `frontend` mit Node.js 22.13+ `npm test` und `npm run build` ausführen.
