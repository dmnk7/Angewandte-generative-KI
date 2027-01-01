# GUI-Prototyp

Klickbarer Prototyp der Oberfläche für den lokalen KI-Assistenten (AP 2).
Der Demo-Modus läuft eigenständig. Für den Live-Chat siehe [Projektanleitung](../README.md#installation-und-erster-start).

## Starten

Voraussetzung: Node.js >= 22.13 mit npm

```bash
npm install
npm run dev
```

Danach http://127.0.0.1:5173 öffnen.

Weitere Befehle:

```bash
npm run build     # Typprüfung und Produktionsbuild nach dist/
npm run preview   # gebauten Build lokal ansehen
```

## Bedienung im Demo-Modus

- **Chat links** – Frage stellen, Antwort streamingweise, jede Aussage mit
  Quellenverweis `[1]`, `[2]`.
- **Quellenverweis oder Quellenkarte anklicken** – rechts öffnet sich das
  Dokument an der zitierten Stelle, der Absatz ist gelb markiert. Seitenwechsel
  und Zoom liegen unten in der Leiste.
- **Befehle mit `/`** – im Eingabefeld `/` tippen, dann Pfeiltasten und Enter:
  - `/sortieren` – prüft die Dateien und erzeugt Sortiervorschläge
  - `/indexieren` – Index neu aufbauen
  - `/neu` – neue Unterhaltung
  - `/einstellungen` – Modell und Index konfigurieren
- **Rechts: Dateien** – Suche, Ordnerfilter, Liste, Dokumentansicht mit
  Metadaten und Aktionen.
- **Rechts: Vorschläge** – Sortiervorschläge aus `/sortieren`. Nichts wird ohne
  Bestätigung verschoben oder umbenannt.
- **Modellwahl** – unten in der Eingabeleiste, direkt neben dem Suchbereich.
  Dieselbe Auswahl steckt in den Einstellungen.

## Gestaltung

Helles Theme, angelehnt an das Refract-Theme aus
[Nutlope/hallmark](https://github.com/Nutlope/hallmark): Papierweiß, ein
Petrol-Akzent, harte Kanten (Radien 2–8 px), keine getrackten Versalien-Labels
und keine Mittelpunkt-Ketten. Alle Tokens stehen in `src/index.css` unter
`:root`; die Radien-Skala wird im selben `@theme`-Block überschrieben.

Aktuelle Werte: Grund weiß, Flächen `#f5f9fa`, Text `#0a1f26`, Akzent
`#0d7a84`. Sobald die exakten Refract-Werte vorliegen, sind das die Zeilen, die
in `:root` zu tauschen sind.

## Chat und Quellen

Die Moduswahl in `src/api/assistant.ts` verbindet die Oberfläche mit `mock.ts` oder `backend.ts`.
Beide liefern während der Generierung den bisherigen Antworttext und zum Abschluss ein `AskResult`.
Im Live-Modus kommen Dateiliste, Indexierung und Quellen aus FastAPI. Sortierung und Datei-Upload bleiben der Demo vorbehalten.

Wichtig für die Quellenanzeige: Jede Quelle braucht `docId`, `page` und
`snippet`. Der Viewer sucht den Absatz, der den Snippet-Anfang enthält, und
markiert ihn.

## Struktur

```
src/
  api/assistant.ts     Datenschicht, einzige Stelle mit Mock-Logik
  mock/data.ts         Beispieldokumente mit Seitentext, Vorschläge, Antworten
  lib/commands.ts      Slash-Befehle
  types.ts             gemeinsame Typen
  components/          UI-Bausteine, inkl. DocumentViewer
  App.tsx              Zustand und Layout
  index.css            Theme-Tokens und Radien-Skala
```
