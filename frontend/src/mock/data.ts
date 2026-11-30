import type { ChatMessage, DocumentItem, SortSuggestion } from '../types'

const DAY = 86_400_000

function daysAgo(days: number, hour = 9, minute = 14): string {
  const date = new Date(Date.now() - days * DAY)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

export const DOCUMENTS: DocumentItem[] = [
  {
    id: 'doc-expose',
    name: 'Expose_Masterarbeit_v3.pdf',
    kind: 'PDF',
    folder: 'Studium/Master/Thesis',
    modified: daysAgo(2, 16, 40),
    sizeKb: 412,
    pageCount: 3,
    chunks: 34,
    status: 'indexed',
    tags: ['Exposé', 'Thesis'],
    excerpt:
      'Fragestellung: Wie lässt sich ein lokales Retrieval-Augmented-Generation-System für die persönliche Dokumentenverwaltung hinsichtlich Antworttreue und Quellennachvollziehbarkeit bewerten? Der Prototyp umfasst Ingestion-Pipeline, Vektorindex und Chat-Oberfläche.',
    pageText: [
      {
        number: 1,
        heading: '1 Einleitung',
        paragraphs: [
          'Die persönliche Dokumentenverwaltung ist in den letzten Jahren zum Engpass geworden: Verträge, Rechnungen, Notizen und Studienunterlagen liegen verstreut über mehrere Ordner, ohne dass eine Suche Zusammenhänge herstellt.',
          'Die vorliegende Arbeit untersucht, ob ein lokal betriebenes Sprachmodell diese Lücke schließen kann, ohne dass Dokumentinhalte den Rechner verlassen.',
        ],
      },
      {
        number: 2,
        heading: '1.2 Fragestellung und Zielsetzung',
        paragraphs: [
          'Fragestellung: Wie lässt sich ein lokales Retrieval-Augmented-Generation-System für die persönliche Dokumentenverwaltung hinsichtlich Antworttreue und Quellennachvollziehbarkeit bewerten? Kapitel 4 (Evaluation) ist noch als Platzhalter geführt.',
          'Ziel ist ein Prototyp, der Fragen in natürlicher Sprache beantwortet und jede Aussage auf eine konkrete Fundstelle zurückführt.',
          'Der Betreuer empfiehlt, die Evaluation auf zwei Kennzahlen zu beschränken.',
        ],
      },
      {
        number: 3,
        heading: '2 Aufbau der Arbeit',
        paragraphs: [
          'Der Prototyp umfasst Ingestion-Pipeline, Vektorindex und Chat-Oberfläche.',
          'Kapitel 1 führt in Problemstellung und Zielsetzung ein. Kapitel 2 beschreibt verwandte Arbeiten zu Retrieval und lokaler Inferenz. Kapitel 3 dokumentiert Entwurf und Umsetzung. Kapitel 4 enthält die Evaluation. Kapitel 5 fasst Ergebnisse und Grenzen zusammen.',
        ],
      },
    ],
  },
  {
    id: 'doc-eval-notes',
    name: 'RAG-Evaluierung_Notizen.md',
    kind: 'MD',
    folder: 'Studium/Master/Thesis',
    modified: daysAgo(1, 21, 5),
    sizeKb: 18,
    pageCount: 1,
    chunks: 12,
    status: 'indexed',
    tags: ['Evaluierung', 'Notizen'],
    excerpt:
      'Metriken: Trefferquote der Quellen (Recall@5), Antworttreue gegenüber Kontext (Faithfulness), Latenz bis zum ersten Token.',
    pageText: [
      {
        number: 1,
        heading: 'Notizen zur Evaluierung',
        paragraphs: [
          'Metriken: Trefferquote der Quellen (Recall@5), Antworttreue gegenüber Kontext (Faithfulness), Latenz bis zum ersten Token.',
          'Embedding-Modell: bge-m3, mehrsprachig, trennt deutsche Komposita besser als all-MiniLM-L6-v2.',
          'Hybrid-Retrieval: BM25 plus Vektorsuche, Reranking der Top 20 auf Top 5.',
          'Offene Frage: Wie wird ein Zitat gemessen, das inhaltlich stimmt, aber auf den falschen Abschnitt zeigt?',
        ],
      },
    ],
  },
  {
    id: 'doc-literatur',
    name: 'Literaturuebersicht.xlsx',
    kind: 'XLSX',
    folder: 'Studium/Master/Thesis',
    modified: daysAgo(6, 11, 20),
    sizeKb: 96,
    pageCount: 1,
    chunks: 6,
    status: 'indexed',
    tags: ['Literatur'],
    excerpt: '37 Einträge mit Spalten Quelle, Jahr, Methode, Relevanz und Zitathäufigkeit.',
    pageText: [
      {
        number: 1,
        heading: 'Literaturübersicht, Blatt 1',
        paragraphs: [
          '37 Einträge mit den Spalten Quelle, Jahr, Methode, Relevanz und Zitathäufigkeit.',
          'Schwerpunkte: RAG-Grundlagen (Lewis 2020), Chunking-Strategien, Messung von Halluzinationen, lokale Inferenz mit quantisierten Modellen.',
        ],
      },
    ],
  },
  {
    id: 'doc-vorlesung-rag',
    name: 'Vorlesung_04_RAG-Pipeline.pdf',
    kind: 'PDF',
    folder: 'Studium/Master/Angewandte Generative KI',
    modified: daysAgo(21, 8, 30),
    sizeKb: 1240,
    pageCount: 3,
    chunks: 41,
    status: 'indexed',
    tags: ['Vorlesung', 'RAG'],
    excerpt:
      'Aufbau einer RAG-Pipeline: Ingestion, Chunking, Embedding, Index, Retrieval, Reranking, Generation.',
    pageText: [
      {
        number: 1,
        heading: 'Agenda der Sitzung',
        paragraphs: [
          'Aufbau einer RAG-Pipeline: Ingestion, Chunking, Embedding, Index, Retrieval, Reranking, Generation.',
          'Jede Stufe hat eigene Fehlerquellen; die Qualität der Antwort hängt an der schwächsten Stufe.',
        ],
      },
      {
        number: 2,
        heading: 'Chunking',
        paragraphs: [
          'Empfohlene Chunk-Größe als Ausgangswert: 500 bis 800 Token mit 10 bis 15 Prozent Überlappung.',
          'Zu kleine Abschnitte verlieren Kontext, zu große verwässern den Vektor.',
        ],
      },
      {
        number: 3,
        heading: 'Zitate und Nachvollziehbarkeit',
        paragraphs: [
          'Zitate sollten auf Chunk-Ebene zurückgeführt werden, damit Antworten nachvollziehbar bleiben.',
          'In der Praxis hat sich bewährt, jedem Satz der Antwort eine Chunk-ID zuzuordnen und diese im Frontend als Sprungmarke zu verwenden.',
        ],
      },
    ],
  },
  {
    id: 'doc-vorlesung-llm',
    name: 'Vorlesung_02_LLM-Grundlagen.pdf',
    kind: 'PDF',
    folder: 'Studium/Master/Angewandte Generative KI',
    modified: daysAgo(35, 8, 30),
    sizeKb: 1880,
    pageCount: 1,
    chunks: 52,
    status: 'indexed',
    tags: ['Vorlesung', 'LLM'],
    excerpt:
      'Tokenisierung, Attention, Kontextfenster, Temperatur und Sampling. Quantisierung als Voraussetzung für lokale Inferenz.',
    pageText: [
      {
        number: 1,
        heading: 'Grundlagen großer Sprachmodelle',
        paragraphs: [
          'Tokenisierung, Attention, Kontextfenster, Temperatur und Sampling.',
          'Quantisierung mit 4 oder 8 Bit ist Voraussetzung für lokale Inferenz auf Consumer-Hardware.',
          'Vergleich gängiger offener Modelle nach Parameterzahl und Speicherbedarf.',
        ],
      },
    ],
  },
  {
    id: 'doc-projektplan',
    name: 'Projektplan_AP-Liste.pdf',
    kind: 'PDF',
    folder: 'Studium/Master/Angewandte Generative KI',
    modified: daysAgo(4, 12, 0),
    sizeKb: 148,
    pageCount: 1,
    chunks: 5,
    status: 'indexed',
    tags: ['Projekt', 'Planung'],
    excerpt: 'Acht Arbeitspakete über fünf Wochen, Zuordnung der Pakete auf drei Personen.',
    pageText: [
      {
        number: 1,
        heading: 'Arbeitspakete',
        paragraphs: [
          'Acht Arbeitspakete über fünf Wochen, Zuordnung der Pakete auf drei Personen.',
          'AP 1 Repo und Planung, AP 2 GUI-Entwurf, AP 3 LLM-Auswahl, AP 4 RAG, AP 5 LLM in der GUI, AP 6 Dateisortierung, AP 7 Zusammenführung, AP 8 Doku und Präsentation.',
          'AP 2 und AP 4 liegen bei Dominik und Moritz, AP 3 und AP 5 bei Robert, AP 6 und AP 7 gemeinsam.',
        ],
      },
    ],
  },
  {
    id: 'doc-mail-weber',
    name: 'Mail_ProfWeber_Thesis.eml',
    kind: 'EML',
    folder: 'Studium/Master/Thesis',
    modified: daysAgo(3, 18, 45),
    sizeKb: 34,
    pageCount: 1,
    chunks: 3,
    status: 'indexed',
    tags: ['Korrespondenz', 'Betreuung'],
    excerpt:
      'Der Betreuer merkt an, dass die Evaluation zu breit angelegt sei und rät zu zwei Kennzahlen statt vier.',
    pageText: [
      {
        number: 1,
        heading: 'Betreff: Rückmeldung zum Exposé',
        paragraphs: [
          'Von: weber@universitaet.example, An: moritz@example.org, Datum: vor drei Tagen.',
          'Der Betreuer merkt an, dass die Evaluation zu breit angelegt sei und rät zu zwei Kennzahlen statt vier. Zusätzlich wird ein Termin für die Zwischenpräsentation vorgeschlagen.',
          'Bitte senden Sie die überarbeitete Fassung bis Ende des Monats.',
        ],
      },
    ],
  },
  {
    id: 'doc-bewerbung',
    name: 'Anschreiben_DataEngineering.docx',
    kind: 'DOCX',
    folder: 'Arbeit/Bewerbungen',
    modified: daysAgo(9, 19, 10),
    sizeKb: 64,
    pageCount: 1,
    chunks: 3,
    status: 'indexed',
    tags: ['Bewerbung', 'Anschreiben'],
    excerpt: 'Anschreiben für die Stelle als Data Engineer mit Verweis auf das RAG-Projekt.',
    pageText: [
      {
        number: 1,
        heading: 'Bewerbung als Data Engineer',
        paragraphs: [
          'Anschreiben für die Stelle als Data Engineer.',
          'Betont Erfahrung mit Retrieval-Pipelines, Python und Vektordatenbanken.',
          'Verweis auf das Masterprojekt als Praxisbeispiel für lokale KI-Systeme.',
        ],
      },
    ],
  },
  {
    id: 'doc-zeugnis',
    name: 'Bachelorzeugnis_Transcript.pdf',
    kind: 'PDF',
    folder: 'Arbeit/Bewerbungen',
    modified: daysAgo(120, 10, 0),
    sizeKb: 890,
    pageCount: 1,
    chunks: 8,
    status: 'indexed',
    tags: ['Zeugnis', 'Nachweis'],
    excerpt: 'Bachelorzeugnis mit Gesamtnote 1,8, Transcript ohne englische Übersetzung.',
    pageText: [
      {
        number: 1,
        heading: 'Urkunde und Transcript',
        paragraphs: [
          'Bachelorzeugnis mit Gesamtnote 1,8. Eine englische Übersetzung liegt dem Dokument nicht bei.',
          'Das Transcript listet Module aus Informatik und Statistik sowie die Abschlussarbeit im Bereich Informationsretrieval.',
        ],
      },
    ],
  },
  {
    id: 'doc-arbeitszeugnis',
    name: 'Arbeitszeugnis_Werkstudent.pdf',
    kind: 'PDF',
    folder: 'Arbeit/Bewerbungen',
    modified: daysAgo(45, 14, 30),
    sizeKb: 210,
    pageCount: 1,
    chunks: 2,
    status: 'indexed',
    tags: ['Zeugnis'],
    excerpt: 'Qualifiziertes Arbeitszeugnis über die Werkstudententätigkeit im Bereich Datenanalyse.',
    pageText: [
      {
        number: 1,
        heading: 'Arbeitszeugnis',
        paragraphs: [
          'Qualifiziertes Arbeitszeugnis über die Werkstudententätigkeit im Bereich Datenanalyse.',
          'Bewertung der Selbstständigkeit und Sorgfalt, ohne Angabe von Fehlzeiten.',
        ],
      },
    ],
  },
  {
    id: 'doc-hetzner',
    name: 'Rechnung_Hetzner_CX22.pdf',
    kind: 'PDF',
    folder: 'Finanzen/Rechnungen',
    modified: daysAgo(8, 7, 15),
    sizeKb: 96,
    pageCount: 1,
    chunks: 2,
    status: 'indexed',
    tags: ['Rechnung', 'Server'],
    excerpt: 'Cloud-Server CX22: 8,62 Euro netto pro Monat, Zahlung per SEPA-Lastschrift.',
    pageText: [
      {
        number: 1,
        heading: 'Rechnung 2026-11482',
        paragraphs: [
          'Monatliche Rechnung für einen Cloud-Server CX22: 8,62 Euro netto, zuzüglich Umsatzsteuer. Rechnungsnummer und Leistungszeitraum sind ausgewiesen.',
          'Zahlung per SEPA-Lastschrift, Gesamtbetrag 10,26 Euro brutto.',
        ],
      },
    ],
  },
  {
    id: 'doc-telekom',
    name: 'Rechnung_Telekom_Anschluss.pdf',
    kind: 'PDF',
    folder: 'Finanzen/Rechnungen',
    modified: daysAgo(14, 7, 15),
    sizeKb: 78,
    pageCount: 1,
    chunks: 2,
    status: 'indexed',
    tags: ['Rechnung', 'Internet'],
    excerpt: 'Festnetzanschluss mit 250 Mbit/s, Grundpreis 44,95 Euro brutto.',
    pageText: [
      {
        number: 1,
        heading: 'Rechnung Festnetzanschluss',
        paragraphs: [
          'Festnetzanschluss mit 250 Mbit/s: Grundpreis 44,95 Euro brutto, davon 4,90 Euro Anteil für den Router.',
          'Vertragslaufzeit endet im übernächsten Jahr, Kündigungsfrist drei Monate.',
        ],
      },
    ],
  },
  {
    id: 'doc-steuer',
    name: 'Steuerunterlagen_Ausgaben.csv',
    kind: 'CSV',
    folder: 'Finanzen/Steuern',
    modified: daysAgo(27, 20, 0),
    sizeKb: 12,
    pageCount: 1,
    chunks: 2,
    status: 'indexed',
    tags: ['Steuer', 'Ausgaben'],
    excerpt: 'Ausgabenübersicht mit Datum, Kategorie, Betrag und Belegpfad.',
    pageText: [
      {
        number: 1,
        heading: 'Ausgabenübersicht',
        paragraphs: [
          'Ausgabenübersicht mit Datum, Kategorie, Betrag und Belegpfad.',
          'Kategorien: Fachliteratur, Hardware, Software, Reisen.',
          'Die Monate Oktober bis Dezember sind noch nicht erfasst.',
        ],
      },
    ],
  },
  {
    id: 'doc-mietvertrag',
    name: 'Mietvertrag_Wohnung.pdf',
    kind: 'PDF',
    folder: 'Privat/Wohnung',
    modified: daysAgo(210, 15, 0),
    sizeKb: 640,
    pageCount: 3,
    chunks: 19,
    status: 'indexed',
    tags: ['Vertrag', 'Wohnung'],
    excerpt: 'Kaltmiete 780 Euro, Nebenkostenvorauszahlung 145 Euro, Kündigungsfrist drei Monate.',
    pageText: [
      {
        number: 1,
        heading: 'Vertragsparteien und Mietobjekt',
        paragraphs: [
          'Zwischen den Parteien wird über eine 62-Quadratmeter-Wohnung ein Mietvertrag geschlossen.',
          'Die Übergabe der Wohnung erfolgte zum vereinbarten Termin. Ein Übergabeprotokoll liegt dem Vertrag bei.',
        ],
      },
      {
        number: 2,
        heading: '§ 4 Miete und Nebenkosten',
        paragraphs: [
          'Kaltmiete 780 Euro, Nebenkostenvorauszahlung 145 Euro, Kaution 2.340 Euro zahlbar in drei Raten.',
          'Die Miete ist monatlich im Voraus zu entrichten.',
        ],
      },
      {
        number: 3,
        heading: '§ 9 Kündigung',
        paragraphs: [
          'Kündigungsfrist drei Monate zum Monatsende.',
          'Die Kündigung bedarf der Schriftform.',
        ],
      },
    ],
  },
  {
    id: 'doc-hausrat',
    name: 'Hausratversicherung_Police.pdf',
    kind: 'PDF',
    folder: 'Privat/Versicherungen',
    modified: daysAgo(160, 9, 30),
    sizeKb: 520,
    pageCount: 1,
    chunks: 26,
    status: 'indexed',
    tags: ['Versicherung'],
    excerpt: 'Deckungssumme 65.000 Euro, Elementarschäden nicht eingeschlossen.',
    pageText: [
      {
        number: 1,
        heading: '§ 3 Umfang des Versicherungsschutzes',
        paragraphs: [
          'Hausratversicherung mit Deckungssumme 65.000 Euro.',
          'Elementarschäden sind nur über einen zusätzlichen Baustein eingeschlossen, der derzeit nicht vereinbart ist.',
          'Selbstbeteiligung 150 Euro je Schadenfall.',
        ],
      },
    ],
  },
  {
    id: 'doc-zugangsdaten',
    name: 'Zugangsdaten.txt',
    kind: 'TXT',
    folder: 'Privat',
    modified: daysAgo(70, 22, 10),
    sizeKb: 4,
    pageCount: 0,
    chunks: 0,
    status: 'excluded',
    tags: ['sensibel'],
    excerpt:
      'Diese Datei wurde manuell vom Index ausgeschlossen, weil sie Zugangsdaten enthält. Sie erscheint nicht in Antworten und nicht in der Suche.',
    pageText: [],
  },
  {
    id: 'doc-scan',
    name: 'Scan_20261128_1423.pdf',
    kind: 'PDF',
    folder: 'Downloads',
    modified: daysAgo(5, 14, 23),
    sizeKb: 1560,
    pageCount: 1,
    chunks: 7,
    status: 'indexed',
    tags: [],
    excerpt: 'Scan ohne Textebene, per OCR erschlossen: Quartalsbericht eines Seminars.',
    pageText: [
      {
        number: 1,
        heading: 'Quartalsbericht (OCR)',
        paragraphs: [
          'Quartalsbericht des Seminars mit Teilnehmerzahlen und Budgetposten.',
          'Beschlüsse zur Mittelverwendung: Verlängerung der Tutoriumsstunden, Anschaffung von zwei Laptops.',
          'Die Textebene stammt aus einer automatischen Zeichenerkennung und kann Fehler enthalten.',
        ],
      },
    ],
  },
]

export const SUGGESTIONS: SortSuggestion[] = [
  {
    id: 'sug-mail',
    docId: 'doc-mail-weber',
    targetFolder: 'Studium/Master/Thesis/Korrespondenz',
    reason:
      'Absender stammt von einer Universitätsdomain, der Betreff nennt die Betreuung der Masterarbeit.',
    confidence: 0.94,
  },
  {
    id: 'sug-telekom',
    docId: 'doc-telekom',
    targetFolder: 'Finanzen/Rechnungen/Internet',
    reason:
      'Rechnungsnummer und Betrag erkannt, Anbieter ist ein Telekommunikationsunternehmen mit monatlichem Intervall.',
    confidence: 0.88,
  },
  {
    id: 'sug-scan',
    docId: 'doc-scan',
    targetFolder: 'Studium/Master/Angewandte Generative KI/Sitzungen',
    targetName: 'Quartalsbericht_Seminar_Q4.pdf',
    reason:
      'Der gescannte Text nennt ein Seminar, ein Quartal und Beschlüsse. Der Dateiname enthält nur einen Zeitstempel und ist nicht sprechend.',
    confidence: 0.81,
  },
  {
    id: 'sug-zeugnis',
    docId: 'doc-zeugnis',
    targetFolder: 'Arbeit/Bewerbungen/Nachweise',
    reason:
      'Dokumenttyp Zeugnis mit Abschlussjahr, thematisch zu den übrigen Bewerbungsunterlagen passend.',
    confidence: 0.76,
  },
]

export const STARTER_QUESTION = 'Wie ist der Stand meiner Masterarbeit und was fehlt noch?'

export const STARTER_ANSWER = `Der Stand ist in drei Punkten festgehalten:

- Die Fragestellung steht in Version 3 des Exposés, Kapitel 4 zur Evaluation ist dort noch ein Platzhalter [1].
- Du hast drei Kennzahlen notiert — Recall@5, Faithfulness und Latenz bis zum ersten Token [2].
- Dein Betreuer rät in der Mail dazu, die Evaluation auf zwei Kennzahlen zu reduzieren [3].

Offen ist damit vor allem die Begründung der Chunk-Größe: Die Vorlesungsfolie nennt 500 bis 800 Token als Ausgangswert, ohne Quelle [4]. Das solltest du belegen, bevor du die Evaluation schreibst.`

export const STARTER_SOURCES = [
  {
    marker: 1,
    docId: 'doc-expose',
    page: 2,
    locator: 'S. 2, Abschnitt 1.2',
    snippet:
      'Fragestellung: Wie lässt sich ein lokales Retrieval-Augmented-Generation-System für die persönliche Dokumentenverwaltung hinsichtlich Antworttreue und Quellennachvollziehbarkeit bewerten? Kapitel 4 (Evaluation) ist noch als Platzhalter geführt.',
    score: 0.92,
  },
  {
    marker: 2,
    docId: 'doc-eval-notes',
    page: 1,
    locator: 'Abschnitt „Metriken“',
    snippet:
      'Metriken: Trefferquote der Quellen (Recall@5), Antworttreue gegenüber Kontext (Faithfulness), Latenz bis zum ersten Token.',
    score: 0.88,
  },
  {
    marker: 3,
    docId: 'doc-mail-weber',
    page: 1,
    locator: 'Mail-Text, Absatz 2',
    snippet:
      'Der Betreuer merkt an, dass die Evaluation zu breit angelegt sei und rät zu zwei Kennzahlen statt vier. Zusätzlich wird ein Termin für die Zwischenpräsentation vorgeschlagen.',
    score: 0.84,
  },
  {
    marker: 4,
    docId: 'doc-vorlesung-rag',
    page: 2,
    locator: 'S. 2, Folie „Chunking“',
    snippet: 'Empfohlene Chunk-Größe als Ausgangswert: 500 bis 800 Token mit 10 bis 15 Prozent Überlappung.',
    score: 0.71,
  },
]

export function createStarterMessages(): ChatMessage[] {
  const now = Date.now()
  return [
    {
      id: 'msg-starter-user',
      role: 'user',
      content: STARTER_QUESTION,
      createdAt: new Date(now - 120_000).toISOString(),
      sources: [],
      status: 'done',
    },
    {
      id: 'msg-starter-assistant',
      role: 'assistant',
      content: STARTER_ANSWER,
      createdAt: new Date(now - 110_000).toISOString(),
      sources: STARTER_SOURCES,
      status: 'done',
      meta: { model: 'Llama 3.1 8B', tokens: 286, durationMs: 2140 },
    },
  ]
}

export const MODEL_OPTIONS = [
  { id: 'llama-3.1-8b', label: 'Llama 3.1 8B (Q4_K_M)', size: '4,7 GB' },
  { id: 'mistral-nemo-12b', label: 'Mistral Nemo 12B (Q4_K_M)', size: '7,1 GB' },
  { id: 'qwen2.5-7b', label: 'Qwen2.5 7B (Q4_K_M)', size: '4,4 GB' },
  { id: 'gemma2-9b', label: 'Gemma 2 9B (Q4_K_M)', size: '5,4 GB' },
]

export const SAMPLE_QUESTIONS = [
  'Was kostet mich der Server im Monat?',
  'Welche Chunk-Größe habe ich für den Index gewählt?',
  'Wann endet die Kündigungsfrist meiner Wohnung?',
  'Welche Unterlagen fehlen für die Bewerbung?',
]
