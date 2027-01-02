# Angewandte-generative-KI

## Kurzbeschreibung

Der Lokalassistent beantwortet Fragen zu Dokumenten mit Quellenangaben. Du kannst einzelne Dateien hochladen, Ordner durchsuchen oder E-Mails importieren. Die Standardkonfiguration verwendet lokale Dienste. Externe E-Mail-Konten und entfernte Ollama-Server sind optional.

## Installation und erster Start

Lade das Repository herunter, entpacke gegebenenfalls das ZIP und öffne ein Terminal im Ordner mit dieser README. Die Anwendung startet als lokale Entwicklungsumgebung im Browser. Die folgenden Befehle gelten ab dem Projektordner, sofern kein anderer Ordner angegeben ist.

| Ziel | Voraussetzungen | Einstieg |
|---|---|---|
| Oberfläche mit Beispieldaten | Node.js ab 22.13 und npm | [Demo starten](#frontend-ohne-python-oder-ollama) |
| Eigene Dateien im Chat | Zusätzlich Python 3.11–3.13 mit venv und pip, Ollama und ein Chatmodell | [Geführte Installation](#geführte-installation) oder [manuelle Installation](#manuelle-installation) |
| Ordner oder Mail-Importe indexieren | Zusätzlich ein lokales Embedding-Modell | [Erster Funktionstest](#erster-funktionstest) |
| Dateien dauerhaft organisieren | Eigener Indexordner mit Hardlinks, lokale Chat- und Embedding-Modelle | [Organisation und Rewind](#dokumente-organisieren-und-rewind) |
| PDF-Seiten als Bilder auswerten | Chatmodell mit Vision für den Direktupload | [PDF-Verarbeitung](#pdf-verarbeitung-beim-direktupload) |
| Mail-Verarbeitung einrichten | Laufendes Backend, für reine Ablage kein Modell nötig | [Lokaler Mailserver](#lokaler-mail-empfang) oder [externes Konto](#externes-konto-einrichten) |

**Schon installiert?** Direkt zu [Neustart und Updates](#neustart-und-updates), [Daten und Konfiguration](#daten-und-konfiguration), [Fehlerbehebung](#fehler-bei-der-einrichtung) oder [automatischen Tests](#automatische-tests-ohne-ollama).

Für den Live-Chat muss Ollama separat bereitstehen. Installation und Betrieb von Ollama sowie die Modellauswahl liegen bei dir. Ein vorhandener Index, eine bestimmte Grafikkarte, ein bestimmtes Modell und ein Mailkonto sind für den ersten Chat nicht erforderlich. Mail-Verarbeitung ist bei einer Neuinstallation ausgeschaltet.

### Geführte Installation

Zum Starten des Assistenten brauchst du nur [Python](https://www.python.org/downloads/) und einen Browser. Wenn Python noch fehlt, installiere am besten Python 3.13. Starte im Projektordner einen der folgenden Befehle.

**macOS oder Linux**

```bash
python3 prerequisites.py
```

**Windows PowerShell**

```powershell
py prerequisites.py
```

1. Der Assistent öffnet eine lokale Seite. Mit dem Zusatz `--no-browser` wird nur die Adresse ausgegeben. Die Datei `setup-guide.html` ist eine Vorlage für das Skript. Falls sich kein Fenster öffnet, kopiere die Adresse aus dem Terminal in den Browser. Lass das Terminal geöffnet.
2. Klicke pro Schritt zuerst auf **Prüfen**. Bei **Erfüllt** geht es mit **Weiter** zur nächsten Voraussetzung. Fehlt etwas, folge den Hinweisen und prüfe erneut. Die angezeigten Befehle führst du selbst in einem anderen Terminal aus. Nach Änderungen am Suchpfad kann ein Neustart des Assistenten in einem neuen Terminal nötig sein.
3. Der Assistent prüft Python, Node.js, npm, den lokalen Ollama-Dienst, das Chatmodell und ein Embedding-Modell. Für einzelne Anhänge kannst du den letzten Modellcheck **überspringen**.
4. Starte die Anwendung nach den Anweisungen im letzten Schritt. Klicke anschließend auf **Prüfen**. Auch mit null Dokumenten ist die Einrichtung erfolgreich.
5. Klicke nach erfolgreicher Prüfung auf **Weiter**. Beende den Assistenten in seinem eigenen Terminal mit **Strg+C**. Lass die Anwendung laufen und folge dem Abschnitt [Erster Funktionstest](#erster-funktionstest).

### Manuelle Installation

1. Installiere Python 3.11–3.13 mit `venv` und `pip` sowie [Node.js](https://nodejs.org/) ab 22.13 mit npm. Für die Paketinstallation ist ein Internetzugang erforderlich.
2. Installiere [Ollama](https://ollama.com/download) und öffne die Ollama-App. Alternativ kannst du den Dienst mit `ollama serve` starten. Prüfe unter [localhost:11434/api/tags](http://localhost:11434/api/tags), ob eine Modellliste angezeigt wird.
3. Stelle mindestens ein lokales Chatmodell bereit. Für PDF-Seitenbilder muss es Vision unterstützen. Für die Ordnerindexierung und für durchsuchbare Mail-Importe brauchst du zusätzlich ein Embedding-Modell. Diese Befehle zeigen Beispiele für den separaten Download, falls die jeweiligen Modelle noch fehlen.

```bash
ollama pull qwen3.5:9b
ollama pull nomic-embed-text
```

**macOS oder Linux mit Bash**

```bash
bash startDevServer.sh
```

Das Skript benötigt Bash, `curl` und für die Portprüfung `lsof`. Es verwendet eine passende `.venv` oder legt `.venv-rag` an, aktualisiert pip, installiert bei jedem Aufruf die Python- und npm-Pakete und startet FastAPI und Vite. Die Ports 8000 und 5173 müssen frei sein. Für den nativen Ordnerdialog unter Linux wird Zenity benötigt.

Alternativ kannst du die Installation in einer frischen Kopie ohne Startskript durchführen. Ersetze bei Bedarf `python3.13` durch `python3.12` oder `python3.11`.

```bash
python3.13 -m venv .venv-rag
.venv-rag/bin/python -m pip install --upgrade pip
.venv-rag/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
```

Danach beide Server wie unter [Neustart](#neustart-und-updates) starten.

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
4. Optional auf einer frischen Installation mit Embedding-Modell die **Ordnersuche** testen. Wähle **Neue Unterhaltung**, dann den Ordner `tests/manual`. Warte auf die Indexierung, stelle dieselbe Frage und öffne die Quelle zu `ticket.txt`. Bei einem vorhandenen Bestand ersetzt dieser Schritt die bisherige Ordnerauswahl.
5. Zum Beenden der Anwendung drücke **Strg+C** in den Server-Terminals.

### Neustart und Updates

**Normaler Start nach der Installation.** Öffne zwei Terminals im Projektordner. Die folgenden Befehle verwenden die bereits installierten Pakete und funktionieren mit einem lokalen Ollama und bereits geladenen Modellen auch ohne Internet. Für die reine Demo genügt das zweite Terminal.

| Terminal | macOS und Linux | Windows PowerShell |
|---|---|---|
| 1 · Backend | `.venv-rag/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000` | `.\.venv-rag\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000` |
| 2 · Frontend | `npm --prefix frontend run dev` | `npm.cmd --prefix frontend run dev` |

Hat das Bash-Skript eine vorhandene `.venv` verwendet, ersetze im ersten Befehl `.venv-rag` durch `.venv`. Verwendest du eine projektlokale Node-Installation wie das Startskript, setze im zweiten Bash-Terminal zuvor `export PATH="$PWD/.node/node_modules/.bin:$PATH"`. Öffne [die Anwendung](http://127.0.0.1:5173) und lasse beide Terminals geöffnet. Zum Beenden in beiden **Strg+C** drücken. Ollama wird unabhängig davon verwaltet.

**Nach einem Update.** Beende zuerst die Anwendung und sichere bei wichtigen Daten das gesamte [Datenverzeichnis](#daten-und-konfiguration). Aktualisiere die Projektdateien. Unter macOS und Linux erledigt `bash startDevServer.sh` Paketinstallation und Start. Alternativ die beiden Installationsbefehle der jeweiligen Plattform ausführen und danach wie oben starten.

| Pakete | macOS und Linux | Windows PowerShell |
|---|---|---|
| Backend | `.venv-rag/bin/python -m pip install -r requirements.txt` | `.\.venv-rag\Scripts\python.exe -m pip install -r requirements.txt` |
| Frontend | `npm --prefix frontend ci` | `npm.cmd --prefix frontend ci` |

Bei einer neuen Kopie die Umgebungen neu anlegen. Virtuelle Python-Umgebungen und `node_modules` gehören nicht in einen Umzug. Für das Update der Mail-Einstellungen ist keine Neuindexierung nötig. Neue Leser oder geänderte Dokumentformate können einen erneuten Ordnerscan erfordern.

### Daten und Konfiguration

Die folgenden Variablen gelten für das Backend und werden beim Start gelesen. Setze sie bei Bedarf im selben Terminal **vor** dem Start. Die Anwendung lädt keine `.env`-Datei automatisch.

| Variable | Standard | Verwendung |
|---|---|---|
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Basisadresse ohne `/api`. Bei einem anderen lokalen Port auch im Terminal des Installationsassistenten setzen. |
| `ASSISTANT_DATA_DIR` | `data/` im Projektordner | Eigener absoluter Pfad für Katalog, Vektoren, Mail-Konfiguration und Eingänge. |
| `APP_DEBUG` | aus | `true` aktiviert die [lokale Diagnose](#live-diagnose-für-ordnersuche-und-chat). |

Beispiel für einen separaten Testbestand unter macOS oder Linux mit Bash:

```bash
export ASSISTANT_DATA_DIR="$HOME/Lokalassistent-Test"
export APP_DEBUG=true
bash startDevServer.sh
```

Unter Windows PowerShell vor dem Start des Backends:

```powershell
$env:ASSISTANT_DATA_DIR = "$HOME\Lokalassistent-Test"
$env:APP_DEBUG = "true"
```

Ein neuer Datenordner startet mit leerem Index und deaktiviertem Mail-Empfang. Für die Rückkehr zum Standard ein neues Terminal ohne diese Variablen öffnen. Die Ordnerauswahl kann zusätzlich im Browser gespeichert sein. Vor einer Indexierung den ausgewählten Pfad prüfen.

- **Dauerhaft auf dem Rechner** bleiben `index.json` mit extrahiertem Dokumenttext, `chroma/` mit Suchdaten sowie bei Mail-Nutzung `mail.json`, `inbox/` und `mail-processed.sqlite3`. Diese Dateien können vertrauliche Daten enthalten. Den Ordner außerhalb öffentlicher Freigaben aufbewahren. Bei einem eigenen Pfad im Repository prüfen, dass Git ihn ignoriert.
- **Sicherung und Umzug** umfassen zusätzlich die ursprünglichen Dokumentordner. Der Katalog verweist auf lokale Pfade. Nach einem Pfadwechsel Ordner neu wählen und indexieren. Die Mail-Zugangsdaten liegen im Systemschlüsselbund und müssen auf einem neuen Rechner erneut eingegeben werden. Vor dem Umzug bei aktiver Organisation Rewind abschließen und die Mail-Verarbeitung deaktivieren. Ein fehlender Abgleichspeicher kann erneute Importe auslösen.
- **Im Browser** bleiben unter anderem Modus, Ordnerauswahl und Antwortlimits gespeichert. Ein Neuladen löscht den aktuellen Chat und direkte Anhänge. Andere Browserprofile oder eine andere Adresse wie `localhost` statt `127.0.0.1` können andere Einstellungen anzeigen.

### Fehler bei der Einrichtung

| Symptom | Prüfung und Abhilfe |
|---|---|
| Python oder `venv` fehlt | Mit `python3.13 --version` bzw. `py -3.13 --version` prüfen. Bei Python 3.11 oder 3.12 die Versionsnummer anpassen. Unter Linux ggf. das passende `python3-venv`-Paket installieren. |
| `No module named …` oder Fehler bei Chroma | Die Backend-Pakete in genau der Umgebung installieren, mit der Uvicorn läuft. Mit deren Python `-m pip check` ausführen. Nach einem Python-Wechsel eine neue Umgebung anlegen. |
| Falsches Node.js oder npm | `node --version` und `npm --version` prüfen. Nach Änderungen am Suchpfad ein neues Terminal öffnen. Das Bash-Skript bevorzugt eine vorhandene Installation unter `.node/node_modules/.bin/`. |
| Port belegt | Bereits laufende Instanz in ihrem Terminal beenden. Im Live-Modus müssen 5173 für Vite und 8000 für FastAPI frei sein. Die optionalen lokalen Mail-Ports sind in der Oberfläche änderbar. |
| Oberfläche zeigt Beispieldaten | **Einstellungen → Demo-Modus** ausschalten und speichern. [Backend-Index](http://127.0.0.1:8000/api/index) und [Index über Vite](http://127.0.0.1:5173/api/index) müssen beide JSON liefern. Null Dokumente sind beim ersten Start normal. |
| Keine Modelle | [Ollama-Modellliste](http://localhost:11434/api/tags) und [FastAPI-Modellliste](http://127.0.0.1:8000/api/models) vergleichen. Die Oberfläche zeigt Chatmodelle. Bei fehlendem Embedding-Modell funktioniert der Direktupload weiterhin. |
| Ordnerdialog fehlt | Unter Linux Zenity installieren. Unter Windows derzeit den Direktupload verwenden. Der native Dialog wird vom Vite-Server bereitgestellt. |
| Externer Mail-Abruf deaktiviert | Unter [Zugangsdaten verwalten](#zugangsdaten-verwalten) die Voraussetzungen prüfen. Die lokale Dokumentensuche und der lokale SMTP-Empfang funktionieren ohne externes Konto. |


## Entwicklung

### Frontend ohne Python oder Ollama

Im Projektordner mit Node.js ab 22.13 starten. Unter Windows PowerShell `npm.cmd` statt `npm` verwenden.

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

Alternativ startet `bash startDevServer.sh --demo` aus dem Projektordner nur Vite.
Unter http://127.0.0.1:5173 öffnet sich beim ersten Besuch die Demo mit Beispieldateien und simulierten Antworten.
Der Browser merkt sich die Moduswahl. Bei einem früheren Live-Start unter **Einstellungen → Demo-Modus** wieder einschalten und speichern.

### Live-Chat

Die [Installationsanleitung](#installation-und-erster-start) beschreibt die Voraussetzungen und Startbefehle für den Live-Betrieb.

Unter **Einstellungen → Demo-Modus** das Häkchen entfernen und speichern. Das Modell lässt sich im Chat oder in den Einstellungen wechseln. **Modelle aktualisieren** lädt die Liste erneut.

Im Live-Modus gilt dieselbe Oberfläche wie in der Demo: Ordnerwahl unten im Chat oder in den Einstellungen, rechts die Dateiliste mit Textvorschau. Nach der Ordnerwahl liest das Backend PDF-, Text-, Office-, OpenDocument-, Markdown-, CSV- und EML-Dateien, teilt sie in Abschnitte und legt die Vektoren lokal unter `data/` ab. Fragen im Chat holen die passenden Abschnitte, das Modell antwortet daraus und die Quellen `[1]`, `[2]` öffnen die Vorschau an der Fundstelle.

FastAPI liest die Umgebungsvariable `OLLAMA_BASE_URL` beim Start (Standard `http://localhost:11434`). Für entfernte Server muss zusätzlich **Nur lokale Verarbeitung** deaktiviert werden. Dabei kann der bisherige Verlauf mit der nächsten Frage übertragen werden. Die lokale Beschränkung prüft die Serveradresse und erkennbare Cloud-Modelle. Wie der Server Anfragen verarbeitet oder protokolliert, liegt beim Betreiber.

Der Verlauf bleibt im Arbeitsspeicher der Seite. `/neu`, Neuladen und Moduswechsel löschen ihn. Ein Modellwechsel behält ihn bei. Vite leitet die API-Pfade `/api/models`, `/api/chat`, `/api/index`, `/api/documents`, `/api/mail` und `/api/organisation` an FastAPI weiter. Für ein separat bereitgestelltes Frontend dieselben Pfade ohne Antwortpufferung weiterleiten.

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
5. Mit einem verfügbaren Embedding-Modell die Testdateien in einem Testordner indexieren. „Indexierte Ordner“ auswählen, erneut fragen und die Fundstellen prüfen. Eine Neuindexierung ersetzt den Ordnerbestand. Indexierte Mail-Importe bleiben erhalten.

### Direktupload und Funktionstest

1. Ollama separat starten. Im Projektverzeichnis `bash startDevServer.sh` ausführen und http://127.0.0.1:5173 öffnen.
2. Unter **Einstellungen** den Demo-Modus ausschalten, speichern und ein Chatmodell mit Vision wählen. Kein Ordner muss indexiert sein.
3. Über **Datei für den Chat hinzufügen** rechts die Datei `tests/manual/shape.pdf` hochladen. Auf **Anhang aktiv** warten und fragen „Welche Farbe und Form siehst du? Bitte mit Quelle [1].“ Erwartet wird ein roter Kreis. Die Quelle öffnet Seite 1.
4. Über die Büroklammer `tests/manual/ticket.txt` hochladen. Auf den Wechsel des Dateinamens warten und fragen „Wie lautet der Buchungscode?“ Erwartet wird **RS-69317**. Die Rückfrage „Wann ist die Abfahrt?“ sollte **12. April, 09:30 Uhr** ergeben.
5. Über die Auswahl oberhalb des Chats zu `shape.pdf` zurückwechseln. Nur das gewählte Dokument und die dazugehörigen Gesprächsrunden werden mit der Frage übermittelt. **Indexierte Ordner** wechselt zurück zur bestehenden Ordnersuche.
6. **Neue Unterhaltung** entfernt alle Anhänge und den Verlauf. Ein bestehender Ordnerindex bleibt erhalten. Ohne Anhang und ohne indexierte Dateien fordert die Oberfläche zur Dokumentauswahl auf.

Beim Anhängen im Live-Chat ist **Auch im Dokumentordner speichern** standardmäßig ausgeschaltet. **Anhängen und speichern** legt die Datei zusätzlich dauerhaft im angezeigten ersten Indexordner ab und nimmt sie in die Suche auf. Dazu zuerst einen Ordner indexieren. Bei aktiver Automatik wird sie thematisch eingeordnet. Bestehende Dateien werden nicht überschrieben.

**Nur anhängen** hält die Datei aus dem Ordnerindex heraus. Chat-Anhänge bleiben bis zum Neuladen, Moduswechsel oder einer neuen Unterhaltung im Tab. FastAPI übergibt den Text der gewählten Datei sowie bei Vision-Modellen die ausgewählten PDF-Seitenbilder an den konfigurierten Ollama-Server. Bei externer Verarbeitung umfasst das auch den ausgewählten Anhang. Bei reinen Textmodellen werden nur verfügbare Texte und OCR-Ergebnisse verwendet.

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

Die Tests verwenden temporäre Daten und simulierte Modelle. Die Mail-Tests benötigen freie lokale TCP-Ports auf Loopback. Der TLS-Test erzeugt bei installiertem OpenSSL ein temporäres Testzertifikat. Ein echtes Mailkonto ist dafür nicht nötig.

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

## Dokumente organisieren und Rewind

Die Funktion verschiebt echte Dateien. Für den ersten Versuch einen eigenen Testordner mit Kopien unkritischer Dateien verwenden. Vor dem Einsatz mit Originalen eine unabhängige Sicherung anlegen. Der Snapshot speichert Pfade und Dateimerkmale. Er enthält keine Sicherung des Dateiinhalts.

### Vorbereitung und erster Durchlauf

1. Backend und Frontend nach dem Update neu starten. Ein einzelner FastAPI-Prozess verwaltet den Datenordner. Es werden keine zusätzlichen Pakete benötigt. Für die Klassifikation ein lokales Ollama-Chatmodell und für die Ordnersuche ein lokales Embedding-Modell bereitstellen.
2. Einen beschreibbaren Ordner auf einem Dateisystem mit Hardlinks wählen. Darin beispielsweise `Original/Police.txt` mit einem Text zur Krankenversicherung und den leeren Ordner `Original/Leer/` anlegen. Den Ordner oberhalb von `Original` im Live-Modus als **ersten Indexordner** indexieren. Projekt, Benutzerverzeichnis und Anwendungsdaten getrennt halten. Weitere Suchordner außerhalb des ersten Ordners bleiben unverändert.
3. In der Dateiseitenleiste **Organisation → Kategorien ansehen** öffnen. Das gewählte Chatmodell erhält die Hierarchie und Regeln aus [categories.json](categories.json), Dokumentauszüge, Tags und gegebenenfalls den zugehörigen Mailtext. Das Thema hat Vorrang vor dem Dateityp. Das Backend akzeptiert nur zulässige Kategorie-IDs und ermittelt selbst die Verzeichnisse. Bei Unsicherheit oder ungültiger Antwort gilt die Auffangkategorie „Nicht zugeordnet“. Ein Verbindungsfehler wird angezeigt.
4. **Neue Dokumente automatisch einordnen** nach Wunsch setzen und **Organisation vorschauen** wählen. Die erste Klassifikation kann pro Datei eine Modellanfrage benötigen. Die Vorschau verändert den Dokumentordner nicht. Zielstruktur, Dateinamen und Hauptordner prüfen. Erst **Jetzt organisieren** bestätigt die Verschiebung und startet einen neuen Snapshot. Die Dateinamen bleiben erhalten. Nur benötigte Kategorieordner werden angelegt.
5. Die verschobene Datei in **Dateien** öffnen und eine Frage zum Inhalt stellen. Die Dokument-ID und die vorhandenen Vektoren bleiben erhalten. Ein erneuter Indexaufbau ist für die Verschiebung nicht nötig.

### Laufender Betrieb

- **Dauerhaft importieren** speichert eine Datei im verwalteten Ordner und nimmt sie in die Suche auf. Bei ausgeschalteter Automatik bleibt sie direkt im Hauptordner. Chat-Anhänge bleiben ohne ausdrückliche Auswahl temporär.
- Bei aktiver Automatik prüft das Backend den Ordner etwa alle zehn Sekunden auf neue unterstützte Dateien. Direkt abgelegte Dateien müssen seit mindestens zehn Sekunden unverändert sein. Bei großen Kopiervorgängen die Automatik vorübergehend ausschalten. Beim Einschalten werden auch bisher unverwaltete Dateien erkannt. Die Automatik verwendet das bei der ersten Organisation gewählte Modell und läuft bei geschlossenem Browser weiter, solange das Backend läuft.
- Für SMTP-Routen oder das externe Konto unter **E-Mail-Verarbeitung** die Aktion **Anhänge bei aktiver Automatik nach Thema ablegen** einschalten und speichern. Sie aktiviert Anhänge und Ordnersuche. Bei aktiver Automatik gelangen unterstützte Anhänge über einen temporären Ordner `Import-<ID>` direkt in den Hauptordner. Die thematische Ablage hat dort Vorrang vor der Typablage. Nachricht, Manifest und optionales Original bleiben im Posteingang. Bei ausgeschalteter Automatik oder fehlender Aktivierung gilt die normale Ablage im Posteingang.
- Die Ordnersuche bestimmt die unterstützten Formate. Versteckte Dateien, Office-Sperrdateien und vom Index ausgeschlossene Ordner wie `node_modules` oder `data` werden übersprungen. Andere Dateiformate erhalten keine thematische Kategorie. Nicht leere Verzeichnisse werden nie gelöscht.

### Rewind prüfen und Fehler beheben

1. Nach der ersten Organisation etwa einen Testkontoauszug als `Bank.txt` dauerhaft importieren. Warten, bis die Datei in der Suche erscheint. Den Zielpfad prüfen.
2. **Rewind ansehen** zeigt die Rückwege und die Ordnerstruktur. **Rewind ausführen** stellt die ursprünglichen Pfade einschließlich leerer Ordner wieder her. Spätere Dateien behalten ihren aktuellen relativen Pfad unter `New Documents/`. Bei Zuordnung zu Bankkonten entsteht beispielsweise `New Documents/Finanzen/Bankkonten/Bank.txt`. Prüfen, dass `Original/Police.txt` und `Original/Leer/` wieder vorhanden sind und jede Datei nur einmal existiert.
3. Damit endet der aktive Zyklus. Die nächste bestätigte Organisation nimmt den dann vorhandenen Bestand einschließlich `New Documents` als neuen Ausgangszustand. Vor einem Wechsel des Hauptordners oder einem Umzug auf einen anderen Rechner zuerst Rewind abschließen.

**Konflikte.** Bei zwei gleichen Zieldateinamen, fremden Verknüpfungen, fehlenden oder veränderten verwalteten Dateien stoppt der Vorgang. Die angezeigten Pfade prüfen. Eine extern verschobene Datei an ihren erwarteten Ort zurücklegen. Bei einer Namenskollision vor der ersten Organisation die Dateinamen außerhalb der Anwendung klären und den Ordner neu indexieren. Vor einer erneuten Vorschau einen laufenden Mail-Import abschließen oder unter **Letzte Eingänge** erneut verarbeiten. Während der Organisation keine Dateien parallel bearbeiten.

**Unterbrechung.** Das Backend schreibt den bestätigten Plan vor der ersten Verschiebung in `ASSISTANT_DATA_DIR/organisation/pending.json`. Ein exklusiver Hardlink und das Entfernen des alten Namens verschieben die Datei ohne Inhaltskopie. Nach einem Abbruch können vorübergehend beide Namen auf dieselbe Datei zeigen. Nach dem Neustart unter **Organisation** die Pfade prüfen und **Fortsetzen** wählen. Keine der beiden Dateien oder Protokolldateien manuell löschen. `state.json` hält den aktuellen Zustand, `history/` die abgeschlossenen Vorgänge. Diese Daten zusammen mit dem Katalog und dem Index schützen und sichern.

## E-Mail-Verarbeitung

Nach dem Update Backend und Frontend neu starten. `bash startDevServer.sh` installiert die Python-Pakete aus `requirements.txt`. Bei manueller Installation zuerst in der Backend-Umgebung `python -m pip install -r requirements.txt` ausführen. Für die Mail-Dienste einen einzelnen FastAPI-Prozess verwenden.

Im Live-Modus unter **Einstellungen → E-Mail-Verarbeitung** den Hauptschalter aktivieren und die Betriebsart wählen. **Mail-Einstellungen übernehmen** speichert die Änderungen sofort und unabhängig von den übrigen Einstellungen. Eine Neuinstallation beginnt mit ausgeschalteten Mail-Diensten. Bisherige lokale Konfigurationen behalten ihren Aktivierungszustand.

- **Lokaler Mailserver** verwendet die konfigurierten SMTP-Routen und optional das leere POP3-Postfach. Kein Internetzugang oder externes Konto erforderlich.
- **Externes E-Mail-Konto** ruft ein Postfach über IMAP oder POP3 ab. Beide lokalen Listener sind in dieser Betriebsart geschlossen. Der Workflow gilt für alle abgerufenen Nachrichten.
- **Hauptschalter aus** stoppt die Listener und den automatischen Abruf. Bereits lokal angenommene Aufträge können noch fertig verarbeitet werden. Die gespeicherten Einstellungen und der Schlüsselbundeintrag bleiben erhalten. Das Schließen des Browsers allein beendet die Hintergrunddienste nicht.

### Externes Konto einrichten

**Beim ersten Abgleich werden auch bestehende Nachrichten abgerufen**, einschließlich bereits gelesener Nachrichten. Ein eigenes Importpostfach oder ein separater IMAP-Ordner begrenzt den Umfang. Für den Test zunächst nur wenige unkritische Nachrichten bereitstellen.

1. **Externes E-Mail-Konto** wählen und die Verbindungsdaten des Anbieters eintragen. Das Protokoll und die Verschlüsselung setzen den üblichen Port ein. Abweichende Ports können anschließend eingegeben werden.

   | Protokoll | TLS ab Verbindungsbeginn | Verschlüsselung vor der Anmeldung starten |
   |---|---:|---:|
   | IMAP | 993 | 143 (STARTTLS) |
   | POP3 | 995 | 110 (STLS) |

2. Für IMAP den exakten Ordnernamen angeben, z. B. `INBOX` oder den vom Anbieter verwendeten vollständigen Unterordnernamen. Das Intervall beträgt standardmäßig 300 Sekunden und ist zwischen 30 und 86.400 Sekunden einstellbar. Der erste Lauf beginnt beim Aktivieren.
3. Benutzername und Passwort bzw. App-Passwort eingeben. Alternativ unterstützt die Anwendung ein bereits ausgestelltes **XOAUTH2-Zugriffstoken**. Ein abgelaufenes Token muss manuell ersetzt werden. Die Anwendung führt keinen OAuth-Browserdialog und keine automatische Token-Erneuerung aus.
4. **Verbindung testen** prüft TLS, Anmeldung und Ordnerzugriff bzw. POP3-UIDL. Der Test lädt keine Nachrichteninhalte herunter und speichert keine neuen Zugangsdaten.
5. Die gewünschten Aktionen wählen. Standardmäßig werden Anhänge gespeichert. Für Nachrichten ohne Anhang die Textablage oder die Originalablage aktivieren. Für den Chat **In die Ordnersuche aufnehmen** auswählen. Auch externe Importe verwenden die gemeinsame Mailquelle und die vorhandene lokale Dokumentverarbeitung.
6. **Mail-Einstellungen übernehmen** anklicken. Den Status, die letzte erfolgreiche Synchronisierung und die Zähler im geöffneten Abschnitt beobachten. Die Anzeige aktualisiert sich alle fünf Sekunden. Pro Lauf werden bis zu 25 bisher unbekannte Nachrichten bearbeitet. Danach wird die Verbindung geschlossen. Die Zähler gelten seit dem Start der aktuellen Abrufkonfiguration. Ein erfolgreicher Abruf bestätigt die lokale Ablage. Das Ergebnis der nachfolgenden Verarbeitung steht unter **Letzte Eingänge**.

**Lesestatus und Duplikate.** IMAP öffnet den Ordner schreibgeschützt mit `EXAMINE` und liest mit `BODY.PEEK[]`. Die Kombination aus Konto, Ordner, UIDVALIDITY und UID kennzeichnet die Nachricht. POP3 benötigt stabile UIDL-Kennungen. Die Anwendung sendet kein `DELE` und schließt die Verbindung ohne Übergang in den UPDATE-Zustand. POP3 definiert keinen standardisierten Gelesen-Status. Wie ein Anbieter den Abruf in anderen Clients anzeigt, liegt außerhalb der Anwendung. Wenn der Lesestatus erhalten bleiben muss, IMAP verwenden. Siehe [IMAP-Abruf und Flags](https://www.ietf.org/rfc/rfc3501.txt) und [POP3-Protokoll](https://www.ietf.org/rfc/rfc1939.txt).

Unter `data/mail-processed.sqlite3` stehen gehashte Kennungen. Nach dem Neustart werden auch Kennungen aus den Zustellmanifesten berücksichtigt. Nachrichten über 25 MiB, nicht lesbare MIME-Nachrichten und Nachrichten ohne ausgewählte Inhalte können dauerhaft als übersprungen vermerkt werden. Änderungen am Workflow verarbeiten bekannte Nachrichten nicht erneut. Bei einem lokalen Speicherfehler wird die Zustellung beim nächsten Abgleich erneut versucht. Wenn die Ablage erfolgreich war und erst die Verarbeitung scheiterte, unter **Letzte Eingänge** erneut verarbeiten. Durch Wechsel des Servers, Ports, Protokolls, Benutzernamens oder IMAP-Ordners oder durch neue serverseitige Kennungen können dieselben Inhalte erneut erscheinen.

### Zugangsdaten verwalten

Die Anwendung benutzt [Python keyring](https://keyring.readthedocs.io/en/latest/) mit macOS-Schlüsselbund, Windows-Anmeldeinformationsverwaltung bzw. Secret Service unter Linux. Eine angemeldete Benutzersitzung mit freigegebenem Schlüsselbund wird vorausgesetzt. Ohne unterstützten sicheren Speicher bleibt der automatische externe Abruf gesperrt. Der lokale Modus funktioniert weiterhin. Verbindungen prüfen Serverzertifikat und Hostnamen. Es gibt keinen unverschlüsselten Rückfall.

- Unter `data/mail.json` stehen Einstellungen einschließlich Benutzername und eine Schlüsselbundreferenz. Passwörter und Zugriffstoken werden nur im Systemschlüsselbund gespeichert. Der laufende Dienst hält die Zugangsdaten im Arbeitsspeicher. Er lädt sie beim Start und bei Änderungen der Kontoeinstellungen. Die einzelnen Abrufe lösen keine weiteren Schlüsselbundabfragen aus.
- Zum Ersetzen ein neues Passwort oder ein Token eingeben und übernehmen. Ein leeres Feld verwendet den vorhandenen Eintrag. Bei geändertem Server, Port, Protokoll, TLS-Modus, Benutzernamen oder Anmeldemethode sind neue Zugangsdaten erforderlich.
- **Zugangsdaten entfernen** löscht den Eintrag aus dem Systemschlüsselbund und beendet einen aktiven externen Abruf. Bereits importierte Nachrichten, Dokumente und gespeicherte Kennungen bleiben bestehen.
- Die Oberfläche und das Backend nur lokal betreiben. Der Schlüsselbund schützt die Zugangsdaten. Die gespeicherten Mailtexte, Anhänge, Konfiguration und der Suchindex liegen weiterhin als lokale Anwendungsdaten vor.

**Funktionstest.** Eine Testnachricht mit Anhang in den ausgewählten Ordner legen. Die Verbindung testen und den Abruf aktivieren. Nach dem ersten erfolgreichen Lauf die Ablage und bei IMAP den unveränderten Lesestatus kontrollieren. Danach das Backend neu starten und prüfen, dass kein zweiter Eintrag entsteht. Zum Abschluss den Hauptschalter ausschalten und übernehmen.

## Lokaler Mail-Empfang

Ein Desktop-Mailprogramm auf demselben Rechner kann eine Nachricht direkt an den laufenden Assistenten weiterleiten. In dieser Betriebsart empfängt der Assistent ausschließlich über SMTP. Er liest kein persönliches Postfach aus, benötigt keine Zugangsdaten und versendet keine Nachrichten. Es gibt keine Weiterleitung an externe Empfänger.

### Einrichtung im Assistenten

1. Nach einem Update Backend und Frontend neu starten. `bash startDevServer.sh` installiert auch `aiosmtpd`. Bei manueller Installation zuerst in der Backend-Umgebung `python -m pip install -r requirements.txt` ausführen. Ein einzelner FastAPI-Prozess genügt.
2. Im Live-Modus **Einstellungen → E-Mail-Verarbeitung → Lokaler Mailserver** öffnen. Standardwerte sind `127.0.0.1` und Port `1025`. Erlaubt sind Loopback-Adressen, etwa `127.0.0.1` oder `::1`. Bei einem Portkonflikt in beiden Programmen denselben freien Port wählen.
3. **Route hinzufügen** wählen. Empfängeradresse, Zielordner und Aktionen festlegen. Es gibt keine vorinstallierten Empfänger. Die Adressen der folgenden Tabelle sind Beispiele.
4. **SMTP-Empfang aktivieren** einschalten und **Mail-Einstellungen übernehmen** anklicken. Diese Schaltfläche speichert die Mail-Konfiguration separat und sofort. Der Status muss „aktiv“ anzeigen.
5. Zum Abschalten den Schalter ausschalten und erneut **Mail-Einstellungen übernehmen** anklicken. Bereits gespeicherte Nachrichten bleiben erhalten. Ein Wechsel in die Demo oder das Schließen des Browsers beendet den Empfänger im laufenden Backend nicht.

| Beispieladresse | Zielordner | Ausgewählte Aktionen |
|---|---|---|
| `store@localhost` | `Eingang` | Nur Anhänge speichern |
| `analyse@localhost` | `Analyse` | Original sichern, Anhänge speichern, Nachricht als Nachricht.txt ablegen, Informationen extrahieren, Dokumenttyp erkennen, nach Typ ablegen und in die Ordnersuche aufnehmen |
| `invoice@localhost` | `Finanzen/Rechnungen` | Anhänge speichern, Informationen extrahieren, in die Ordnersuche aufnehmen, fester Typ „Rechnung“, Tags „Finanzen,Privat“ |

Der tatsächliche SMTP-Empfänger (`RCPT TO`) bestimmt die Route. Die Kopfzeilen `To` und `Cc` dienen nur als Metadaten. Groß- und Kleinschreibung spielen bei der Zuordnung keine Rolle. Pro Zustellung genau eine lokale Zieladresse verwenden. Unbekannte Empfänger werden mit SMTP 550 abgewiesen. Die gesamte MIME-Nachricht darf einschließlich Kodierung höchstens 25 MiB und 250 MIME-Teile umfassen. Ohne passende Inhalte wird sie abgewiesen. Für reine Textnachrichten „Nachricht als Nachricht.txt ablegen“ oder die Originalablage aktivieren.

### Apple Mail mit einem separaten lokalen POP-Konto

Das leere POP3-Postfach ist eine optionale Einrichtungshilfe. Weder SMTP noch POP3 benötigen ein externes Konto. POP3 hat keinen Zugriff auf die empfangenen Nachrichten. Auch nach erfolgreicher Zustellung meldet es immer null Nachrichten. Nur der SMTP-Empfänger stößt die Verarbeitung an.

1. Im Assistenten unter **Einstellungen → E-Mail-Verarbeitung → Lokaler Mailserver** SMTP und eine Route wie `analyse@localhost` einrichten. Für den Test „Anhänge speichern“, „Original als EML sichern“ und „In die Ordnersuche aufnehmen“ aktivieren. Zusätzlich **Leeres POP3-Postfach für Apple Mail** einschalten. **Mail-Einstellungen übernehmen** anklicken. Die Anzeige sollte „SMTP aktiv · POP3 aktiv“ melden. Alternativ unter [Dienststatus](http://127.0.0.1:8000/api/mail) die Felder `running` und `popRunning` prüfen.
2. In Apple Mail über **Mail → Account hinzufügen** einen weiteren Mail-Account anlegen. Den bisherigen Account und seinen Ausgangsserver unverändert lassen. Als Namen „Nur lokal“, als Adresse `local@localhost` und als Passwort `local` eintragen. Das sind öffentliche Platzhalter für dieses leere Postfach. Niemals das Passwort eines echten Kontos eingeben.
3. Bei manueller Konfiguration als Accounttyp **POP** wählen. Falls Mail für die Absenderadresse eine Domain mit Punkt verlangt, eine lokale Testadresse wie `local@assistant.test` als Absender verwenden und den POP-Benutzernamen ausdrücklich auf `local` setzen.
4. Nur für diesen Account die folgenden Werte verwenden. Unter **Mail → Einstellungen → Accounts → Servereinstellungen** die automatische Verwaltung der Verbindungseinstellungen pro Server ausschalten, damit Port und Authentifizierung bearbeitet werden können.

| Einstellung | Eingang | Ausgang |
|---|---|---|
| Protokoll | POP3 | SMTP |
| Hostname | `127.0.0.1` | `127.0.0.1` |
| Port | `1110` | `1025` |
| TLS/SSL | Aus | Aus |
| Authentifizierung | Passwort | Keine |
| Benutzername | `local` oder `local@localhost` | Leer |
| Passwort | `local` | Leer |

5. Bei Bedarf im Menü des Ausgangsservers über **SMTP-Serverliste bearbeiten** einen eigenen Server „Lokaler Assistent“ hinzufügen und ausschließlich dem lokalen Account zuweisen. Falls angeboten, unsichere Authentifizierung nur für dieses lokale POP-Konto erlauben. Die öffentliche Testkennung schützt keine Daten. Beide Dienste sind ausschließlich an Loopback-Adressen gebunden.
6. Zum Weiterleiten im Feld **Von** den lokalen Account und als einzigen Empfänger die eingerichtete Route auswählen. Eine Nachricht mit zwei Testanhängen und einer Angabe nur im Mailtext senden, etwa „Lieferort Wolkenstadt“. Die Eingänge im Assistenten prüfen. Das Postfach in Apple Mail bleibt leer. Für normale Nachrichten wieder den regulären Absender wählen.

**Grenze der Prüfung.** Der Verbindungsaufbau wurde mit einem POP3-Client und über direkte Protokolltests geprüft. Die Kontoeinrichtung in Apple Mail selbst wurde nicht durchgeführt. Je nach macOS-Version kann der Einrichtungsdialog zunächst Standardports prüfen und vor dem Speichern keine eigenen Ports anbieten. Wenn sich der Dialog nicht bis zur manuellen Bearbeitung fortsetzen lässt, ist diese Einrichtung auf dem betreffenden System nicht bestätigt. Keine bestehenden Server umstellen. Hinweise von Apple zur [Kontoeinrichtung](https://support.apple.com/en-ca/guide/mail/mail35803/mac) und zu den [Servereinstellungen](https://support.apple.com/en-euro/guide/mail/cpmlprefacctadv).

### Gemeinsame E-Mail und Belege

Bei neuen Mail-Importen mit Anhängen legt der Assistent den Mailtext auch dann einmal im Zustellordner ab, wenn keine separate Textdatei ausgewählt wurde. **Nachricht als Nachricht.txt ablegen** macht die Textdatei sichtbar und erlaubt reine Textnachrichten. Sonst heißt die gemeinsame Datei `.email.txt`. Die Option **Original als EML sichern** bewahrt zusätzlich die unveränderte MIME-Nachricht auf. Frühere Importe werden nicht rückwirkend geändert. Fehlende Mailtexte können durch erneutes Senden importiert werden, dabei entsteht eine neue Zustellung.

- Alle Dateien derselben Zustellung teilen sich eine `emailId`. Das Manifest enthält Kopfzeilen, SMTP-Absender, Empfangszeit, Verweise auf den Text und gegebenenfalls das EML-Original. Bei einer einzelnen eingebetteten Originalmail oder erkennbaren deutschen und englischen Weiterleitungsköpfen werden ursprünglicher Absender, Datum und Betreff übernommen, soweit vorhanden. Diese Angaben sind unbestätigt.
- Bei aktivierter Typbestimmung wird der Nachrichtentext herangezogen, wenn der Anhang selbst keinen Typ erkennen lässt. Ein fest vorgegebener Typ hat Vorrang. Extrahierte Datums- und Betragsmuster aus der E-Mail stehen separat unter `email.fields` im Manifest. Die Felder der Anhänge enthalten nur Angaben aus der jeweiligen Datei.
- Die Aktion **In die Ordnersuche aufnehmen** indexiert die Mail einmal als eigene Quelle. In der Dateiliste einen importierten Anhang öffnen und **Zugehörige E-Mail** aufklappen. Dort stehen Absender, Betreff, Zeitangaben, Mailtext und gegebenenfalls der Download der Originalnachricht. Bei reiner Ablage bleiben die Informationen im Zustellordner und gelangen nicht in die Suche.
- Die Suche berücksichtigt verknüpfte Quellen auch bei Rückfragen. Die Kennzeichnungen „E-Mail 1“ und „Anhang zu E-Mail 1“ zeigen den Zusammenhang in der jeweiligen Antwort. Jede Quelle hat eine eigene Zitatnummer. Die Kontextgrenze gilt weiterhin. Beim Funktionstest sollte „Welcher Lieferort steht in der E-Mail zu meinem Anhang?“ mit „Wolkenstadt“ beantwortet werden und die Mail als Quelle nennen.

### Thunderbird als Beispiel für eine lokale Sendeidentität

Der normale SMTP-Server des Mailanbieters kann die lokale Adresse des Assistenten nicht erreichen. Eine eigene Absenderidentität erlaubt es, beim Weiterleiten gezielt den lokalen Ausgangsserver auszuwählen. Den bisherigen Standardserver und das Standardkonto beibehalten.

1. In Thunderbird **Konten-Einstellungen → Postausgangs-Server (SMTP) → Hinzufügen** öffnen. Beschreibung „Lokaler Assistent“, Server `127.0.0.1`, Port `1025`, Verbindungssicherheit „Keine“, Authentifizierung „Keine Authentifizierung“. Keinen Benutzernamen und kein Passwort eintragen. Diese Einstellungen ausschließlich für den lokalen Server verwenden.
2. In den Konten-Einstellungen das bestehende Konto auswählen. Unter **Weitere Identitäten** bzw. **Identitäten verwalten** eine Identität hinzufügen. Als Anzeigenamen „Nur lokal“, als E-Mail-Adresse z. B. `absender@localhost` und als Postausgangsserver ausdrücklich „Lokaler Assistent“ wählen. Es wird kein neues Empfangskonto benötigt.
3. In den Einstellungen für Kopien und Ordner der neuen Identität die gesendete Kopie deaktivieren oder unter „Lokale Ordner“ ablegen. Auch Entwürfe können je nach Kontoeinstellung beim Anbieter gespeichert werden. Bei vertraulichen Dokumenten diese Einstellung vor dem Weiterleiten prüfen.
4. Die Nachricht weiterleiten. Im Feld **Von** die Identität „Nur lokal“ auswählen, als einzigen Empfänger eine konfigurierte Route eintragen und kontrollieren, dass die gewünschten Anhänge enthalten sind. Erst dann senden. Bei der nächsten normalen Mail wieder die normale Identität verwenden.

Die Menübezeichnungen können je nach Version abweichen. Mozilla beschreibt [das Anlegen eines SMTP-Servers](https://support.mozilla.org/en-US/kb/manual-account-configuration) und [die Zuordnung eines Ausgangsservers zu einer Identität](https://support.mozilla.org/en-US/kb/configuration-options-accounts). Andere Desktop-Clients brauchen eine separat wählbare SMTP-Konfiguration. Serverseitige Weiterleitungsregeln, Webmail und ein Telefon auf einem anderen Gerät erreichen diesen Loopback-Empfänger nicht.

### Funktionstest

1. Die Beispielrouten `store@localhost` und `analyse@localhost` wie oben anlegen. Eine Testnachricht mit `tests/manual/ticket.txt` an die Speicherroute senden.
2. **E-Mail-Verarbeitung → Letzte Eingänge → Aktualisieren** wählen. Den Eintrag aufklappen und den angegebenen Ordner prüfen. Die Datei ist gespeichert und erscheint noch nicht in der Ordnersuche.
3. Dieselbe Datei über die Analyseroute senden. Bei laufendem lokalem Ollama mit Embedding-Modell auf „indexiert“ warten. Die Dateiliste aktualisiert sich innerhalb von etwa zehn Sekunden. Ohne aktiven Direktanhang im Chat „Wie lautet der Buchungscode?“ fragen. Erwartet wird **RS-69317**.
4. Bei einem Verarbeitungsfehler die Ursache beheben, etwa das lokale Embedding-Modell verfügbar machen. Unter den letzten 20 Eingängen den Eintrag öffnen und **Erneut verarbeiten** wählen. Erneutes Senden erzeugt dagegen eine weitere Zustellung.

### Verarbeitung und Datenschutz

- Die Anwendung speichert die Konfiguration unter `data/mail.json` und jede Zustellung separat unter `data/inbox/<Zielordner>/<ID>/`. `ASSISTANT_DATA_DIR` ersetzt das Datenverzeichnis. Zielordner sind relative Unterordner. Die Ablage erfolgt unverschlüsselt. Lokale Benutzer und Programme mit Zugriff auf diese Daten können sie lesen.
- `manifest.json` enthält die ausgewählten Kopfzeilen, SMTP-Absender und Empfänger, Dateinamen, Aktionen, Tags und Verarbeitungsstatus. „Original sichern“ legt zusätzlich `original.eml` einschließlich sämtlicher Inhalte ab. „Nachricht als Nachricht.txt ablegen“ macht die gemeinsame Textdatei mit Kopfzeilen sichtbar. HTML wird als Text gelesen. Auch Anhänge einer als Nachricht weitergeleiteten Mail werden berücksichtigt.
- Anhänge werden nummeriert. Nicht unterstützte Dateitypen erhalten zusätzlich `.bin` und werden nicht indexiert. Der Empfang prüft keine Schadsoftware. Nur vertrauenswürdige Dokumente öffnen. Jeder lokale Prozess, der den Port erreicht, kann an konfigurierte Adressen zustellen. Es gibt keine Absenderprüfung oder TLS. Keinen Port ins Netzwerk weiterleiten.
- Die Informationsextraktion schreibt Seitenzahl, Textauszug sowie erkannte Datums- und Betragsmuster ins Manifest. Die Klassifikation nutzt lokale Schlüsselwörter für Rechnung, Versicherung, Vertrag und Sonstiges. Ein fester Typ hat Vorrang. Die automatische Ablage verschiebt jede Datei in einen Typ-Unterordner ihrer Zustellung. Diese Regeln können Angaben übersehen oder falsch zuordnen.
- „In die Ordnersuche aufnehmen“ benötigt ein lokales Ollama mit passendem Embedding-Modell. Die optionale thematische Organisation verwendet zusätzlich ein lokales Chatmodell. Der Import nutzt die vorhandenen Leser, die verfügbare OCR, die Abschnittsbildung und den gemeinsamen RAG-Index. Eingangsdateien werden bei normalen Ordnerscans übersprungen. Explizit indexierte Importe bleiben auch nach einem Wechsel der Suchordner im Index. Beim Löschen von Dateien den Ordnerindex neu aufbauen, um sie auch aus dem Suchbestand zu entfernen.
- Die SMTP-Bestätigung erfolgt nach lokaler Speicherung. Die weitere Verarbeitung läuft im Hintergrund. Beim Backend-Start werden wartende Zustellungen fortgesetzt. Für reine Ablage ist kein Chatmodell nötig.

### Technische Integration

`backend/smtp_receiver.py` übernimmt den SMTP-Dialog. `backend/pop3.py` beantwortet unabhängig davon POP3-Anfragen mit einem leeren Postfach. `backend/mail_routes.py` prüft die Routen und übersetzt MIME in ein `Intake`. `backend/mail.py` verwaltet Lebenszyklus, Konfiguration und Verarbeitungsaufträge. `backend/workflows.py` nimmt Dateien und Metadaten unabhängig vom Transport entgegen. Weitere Eingänge können dieselben Funktionen `store` und `execute` nutzen. `backend/rag.py` ergänzt den bestehenden Index. Die Oberfläche verwendet `GET` und `PUT /api/mail`, `GET /api/mail/revision` und `POST /api/mail/{id}/retry`.

`backend/mail_protocols.py` kapselt die externen Protokolle, `backend/mail_sync.py` den Abgleich und `backend/credentials.py` den Systemschlüsselbund. `POST /api/mail/test` testet die Verbindung. `DELETE /api/mail/credential` entfernt die gespeicherten Zugangsdaten. Die Tests unter `tests/test_external_mail.py` simulieren das Postfach und den Schlüsselbund. `tests/test_mail_tls.py` verwendet temporäre TLS-Server auf Loopback und bei vorhandenem OpenSSL ein eigenes Testzertifikat.

Die automatischen Tests unter `tests/test_mail.py` verwenden einen temporären lokalen TCP-Port, synthetische Nachrichten und Test-Embeddings. Die Testumgebung muss Loopback-Verbindungen erlauben.

## Ursprünglicher Projektplan

Die folgende Aufgabenverteilung und die Statusangaben stammen aus der Planungsphase. Den aktuellen Funktionsumfang beschreiben die Abschnitte oben.

### Minimalversion

* Lokale Dokumentensuche (ChatBot)
* Quellenverweise
* Benutzeroberfläche (GUI)
* Dokumenten-Management
* [Dokumente aus lokal weitergeleiteten E-Mails übernehmen](#lokaler-mail-empfang)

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

### Doku & Evaluation

* Doku: Kurz, wenig technisch (minimal), Sinn des Projekts & Arbeitsverteilung ist wichtig
* Evaluation: Kein Bericht nur in der Präsi erwähnen, Nutzerstudie oder LLM as Judge, Zeigen, dass Projekt funktioniert

**möglichst viel von Nice to Have umsetzen**
