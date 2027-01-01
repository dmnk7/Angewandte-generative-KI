# Angewandte-generative-KI

## Kurzbeschreibung

Wir entwickeln einen lokalen KI-Assistenten für die persönliche Dokumentenverwaltung. Das System durchsucht lokale Dateien per Chat, beantwortet Fragen direkt mit Angabe der jeweiligen Quelle und organisiert neue sowie bestehende Dokumente automatisch. Da die Kernfunktionen lokal laufen, bleiben sensible Daten auf dem eigenen Rechner.

## Installation und erster Start

Lade das Repository herunter, entpacke gegebenenfalls das ZIP und öffne ein Terminal im Ordner mit dieser README. Du kannst dich vom [Installationsassistenten](#geführte-installation) durch die Einrichtung führen lassen oder die [manuelle Installation](#manuelle-installation) verwenden. Für die [Demo](#frontend-ohne-python-oder-ollama) genügt Node.js mit npm.

**Für den Live-Betrieb muss Ollama separat installiert und gestartet sein.** Die Anwendung und der Assistent installieren weder Ollama noch Modelle und starten oder beenden den Dienst nicht. Ein bestehender Dokumentenindex ist nicht erforderlich.

### Geführte Installation

Für den Assistenten brauchst du nur [Python](https://www.python.org/downloads/) und einen Browser. Wenn Python noch fehlt, installiere am besten Python 3.13. Starte im Projektordner einen der folgenden Befehle.

**macOS oder Linux**

```bash
python3 prerequisites.py
```

**Windows PowerShell**

```powershell
py prerequisites.py
```

1. Der Assistent öffnet eine lokale Seite. Falls sich kein Fenster öffnet, kopiere die Adresse aus dem Terminal in den Browser. Lass das Terminal geöffnet.
2. Klicke pro Schritt zuerst auf **Prüfen**. Bei **Erfüllt** geht es mit **Weiter** zur nächsten Voraussetzung. Fehlt etwas, folge den Hinweisen und prüfe erneut. Die angezeigten Befehle führst du selbst in einem anderen Terminal aus. Nach Änderungen am Suchpfad kann ein Neustart des Assistenten in einem neuen Terminal nötig sein.
3. Der Assistent prüft Python, Node.js, npm, den lokalen Ollama-Dienst, das Chatmodell und ein Embedding-Modell. Für einzelne Anhänge kannst du den letzten Modellcheck **überspringen**.
4. Starte die Anwendung nach den Anweisungen im letzten Schritt. Klicke anschließend auf **Prüfen**. Auch mit null Dokumenten ist die Einrichtung erfolgreich.
5. Beende den Assistenten in seinem eigenen Terminal mit **Strg+C**. Lass die Anwendung laufen und folge dem Abschnitt [Erster Funktionstest](#erster-funktionstest).

### Manuelle Installation

1. Installiere Python 3.11–3.13 mit `venv` und `pip` sowie [Node.js](https://nodejs.org/) ab 22.13 mit npm. Für die Paketinstallation ist ein Internetzugang erforderlich.
2. Installiere [Ollama](https://ollama.com/download) und öffne die Ollama-App. Alternativ kannst du den Dienst mit `ollama serve` starten. Prüfe unter [localhost:11434/api/tags](http://localhost:11434/api/tags), ob eine Modellliste angezeigt wird.
3. Stelle mindestens ein lokales Chatmodell bereit. Für PDF-Seitenbilder muss es Vision unterstützen. Nur für die Ordnerindexierung brauchst du zusätzlich ein Embedding-Modell. Diese Befehle zeigen Beispiele für den separaten Download, falls die jeweiligen Modelle noch fehlen.

```bash
ollama pull qwen3.5:9b
ollama pull nomic-embed-text
```

**macOS oder Linux mit Bash**

```bash
bash startDevServer.sh
```

Das Skript verwendet eine passende `.venv` oder legt `.venv-rag` an, installiert die Python- und npm-Pakete und startet FastAPI und Vite. Die Ports 8000 und 5173 müssen frei sein. Für den nativen Ordnerdialog unter Linux wird Zenity benötigt.

**Windows PowerShell**

Öffne zwei Terminals im Projektordner. Verwende bei Bedarf `py -3.12` oder `py -3.11` statt `py -3.13`. Im ersten Terminal richtest du das Backend ein und startest es.

```powershell
py -3.13 -m venv .venv-rag
.\.venv-rag\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-rag\Scripts\python.exe -m uvicorn backend.main:app --port 8000
```

Im zweiten Terminal startest du das Frontend.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

Bei späteren Starts genügt jeweils die letzte Zeile pro Terminal, solange sich die Abhängigkeiten nicht geändert haben. Unter Windows steht derzeit kein nativer Ordnerdialog zur Verfügung. Verwende dort den Direktupload. Die optionale lokale OCR des Ordnerindex ist auf macOS verfügbar.

### Erster Funktionstest

1. Öffne [Lokalassistent](http://127.0.0.1:5173). Schalte unter **Einstellungen** den **Demo-Modus** aus und speichere.
2. Wähle das Chatmodell und lade über die Büroklammer `tests/manual/ticket.txt` hoch.
3. Frage „Wie lautet der Buchungscode?“ Die erwartete Antwort ist **RS-69317**. Für diesen Test brauchst du weder einen Index noch ein Embedding-Modell.
4. Für die Ordnersuche kannst du später einen Ordner wählen und den ersten Index erstellen. Zum Beenden der Anwendung drücke **Strg+C** in den Server-Terminals.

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
Der Browser merkt sich die Moduswahl. Bei einem früheren Live-Start unter **Einstellungen → Demo-Modus** wieder einschalten und speichern.

### Live-Chat

Die [Installationsanleitung](#installation-und-erster-start) beschreibt die Voraussetzungen und Startbefehle für den Live-Betrieb.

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

Beide Suchwege liefern unabhängig voneinander bis zu 20 Kandidaten. Bei erkannten Kennungen oder Beträgen wie `MM-2017-001` oder `12.083,20` sucht die Volltextsuche zuerst danach. Ohne passenden Treffer berücksichtigt sie die übrigen Suchbegriffe. Die Rangfolge kombiniert Vektorähnlichkeit (45 %) und relativen BM25-Wert (55 %). Ohne Stichworttreffer zählt allein die Vektorsuche. Der angezeigte Wert ist ein Suchwert, keine Wahrscheinlichkeit für eine korrekte Antwort. Bis zu fünf Abschnitte (`RETRIEVAL_TOP_K`) bilden die Grundlage für den Modellkontext. Die Suche reserviert zunächst Platz für die Treffer. Innerhalb des Budgets von 9.000 Textzeichen ergänzt sie Dokumente mit bis zu drei Seiten möglichst vollständig, danach ganze Trefferseiten und direkt benachbarte Seiten. Dadurch können mehr als fünf Quellen im Kontext stehen. Ergänzte Seiten ohne eigenen Suchwert erhalten 0,0. Jede Seite ist separat zitierbar.

Bei Rückfragen zu einer zitierten Datei haben explizite Seitenangaben wie „Seite 5“ Vorrang. „Rückseite“ bezeichnet Seite 2, „Vorderseite“ Seite 1. Das gilt für getrennt gescannte Seiten. Der Direktupload bleibt davon unberührt. Die Trefferzahl ist keine GUI-Einstellung.

### Gesprächsverlauf und Korrekturen

Die Oberfläche sendet abgeschlossene Frage-Antwort-Paare und die aktuelle Frage an FastAPI. Ordnersuche und jeder Direktupload haben getrennte Verläufe. Der Verlauf bleibt im Arbeitsspeicher der Seite. „Neue Unterhaltung“ oder ein Neuladen der Seite löscht ihn.

- **Ordnersuche** prüft bei erkannten Rückfragen bis zu vier vorherige Paare bis zur letzten zitierten Antwort oder Ausgangsfrage. Die Vektorsuche über `/api/embed` verwendet gekürzte Vorfragen und die letzte relevante Antwort ohne alte Zitatnummern. Die Volltextsuche verwendet nur Nutzertext. Gültige Quellenverweise können die Suche auf die zitierten Dateien begrenzen. Eine korrigierte Kennung kann diese Einschränkung lösen und das erfragte Merkmal beibehalten. Die Erkennung nutzt deutsche und englische Formulierungen und kann mehrdeutige Fragen falsch zuordnen.
- **Antwortgenerierung** erhält über `/api/chat` die bisherigen Fragen und Antworten in Reihenfolge. Die aktuelle Frage enthält den neu ausgewählten Dokumentkontext. Alte Zitatnummern werden bei der Anreicherung entfernt. Frühere Antworten dienen der Gesprächsführung. Belege stammen aus dem aktuellen Kontext. Wie viel Verlauf das Modell tatsächlich verarbeitet, hängt von seinem Kontextfenster ab.
- **Diagnose** zeigt unter `/debug` bei aktiviertem `APP_DEBUG` die Rollenfolge der Chat-Anfrage und bei der Ordnersuche mit Index den verwendeten Suchbereich. Fragen und Antworten stehen dort nicht.

Für einen Funktionstest zwei Textdateien in einem separaten Testordner indexieren. Eine enthält „Reise ZIRKON-4419. Abfahrt 08:15. Ankunft 10:25.“, die andere „Reise RUBIN-9321. Abfahrt 15:10. Ankunft 18:35.“ In derselben Unterhaltung nacheinander fragen:

1. „Wann ist die Abfahrt für ZIRKON-4419?“ Erwartet wird 08:15.
2. „Nein, ich meinte die Ankunft.“ Erwartet wird 10:25.
3. „Korrektur: RUBIN-9321.“ Erwartet wird die Ankunft um 18:35 aus der zweiten Datei.

Der NDJSON-Stream liefert Textteile (`delta`) und am Ende Metadaten (`done`) oder einen Fehler (`error`). `done.sources` enthält nur Treffer, deren Nummer die aktuelle Antwort zitiert, z. B. `[2]` oder `[1, 3]`. Ohne gültigen Verweis bleibt die Liste leer. Die Nummern bleiben unverändert, damit die Links zur passenden Seite führen. Dieser Filter prüft die Zuordnung der Nummern, nicht die inhaltliche Richtigkeit einer Aussage.

### Automatische Tests ohne Ollama

- Im Projektverzeichnis mit aktivierter Python-Umgebung (Python 3.11–3.13) `python -m unittest discover -s tests` ausführen.
- Im Ordner `frontend` mit Node.js 22.13+ `npm test` und `npm run build` ausführen.

### Live-Diagnose für Ordnersuche und Chat

Den Entwicklungsserver mit `APP_DEBUG=true bash startDevServer.sh` starten. Unter Windows im Backend-Terminal vor dem Start von Uvicorn `$env:APP_DEBUG="true"` setzen. Dann [RAG-Diagnose](http://127.0.0.1:8000/debug) neben dem Chat öffnen. Die Seite aktualisiert sich alle zwei Sekunden. Im Demo-Modus erreichen keine Fragen das Backend.

- **Ordnerindex** zeigt den letzten Indexstand mit Dateinamen, Status und Abschnittszahl. Änderungen im Dateisystem erscheinen erst nach erneuter Indexierung.
- **Kontext** zeigt pro Anfrage die ausgewählten Seiten. Die Ordnersuche sucht bis zu fünf Treffer, auch mehrere aus derselben Datei. Das Zeichenbudget kann die Auswahl weiter begrenzen. Ein Direktupload verwendet nur den Anhang. Die Antwort kann weniger Quellen zitieren als im Kontext stehen.
- **Zeitangaben** zeigen Sekunden seit Anfragebeginn. „Warte auf Ollama“ umfasst auch die Verarbeitung der Eingabe. „Ollama sendet Denkschritte“ erscheint nur bei entsprechenden Meldungen des Modells. Die Zeit seit dem letzten Ereignis hilft, eine Pause zu erkennen.

Nur lokal verwenden. Die letzten zehn Anfragen pro Backend-Prozess sind für alle Benutzer mit Zugriff auf diese Seite sichtbar. Die Diagnose hält Metadaten einschließlich Dateinamen im Arbeitsspeicher, keine Fragen, Dokumenttexte, Denkschritte oder Antworten. Zum Abschalten das Backend ohne `APP_DEBUG` neu starten (PowerShell zuvor `Remove-Item Env:APP_DEBUG`).

### Thinking und Antwortlänge

Im Live-Modus unter **Einstellungen** direkt unter „Temperatur“ lassen sich Thinking und das Tokenlimit für Ordnersuche und Direktuploads ändern. Der Browser speichert beide Werte. Sie gelten ab der nächsten Frage und erfordern allein keine Neuindexierung.

- **Thinking** ist standardmäßig aus. Der Server sendet diese Einstellung nur für Modelle, die über Ollama die Fähigkeit `thinking` melden.
- **Tokenlimit für Denken und Antwort** setzt `num_predict` auf 512, 1024, 2048 (Standard), 4096 oder 8192. Das ist keine Zeitgrenze. Meldet Ollama das Erreichen des Limits, kann die Antwort unvollständig sein. Bei fehlendem Antworttext Thinking ausschalten oder das Limit erhöhen.
- Bis zum ersten Antworttext zeigt der Chat den aktuellen Schritt und die Wartezeit in Sekunden. „Modell denkt nach“ erscheint nur, wenn der Server entsprechende Daten empfängt. Die Denkschritte selbst werden nicht angezeigt.
