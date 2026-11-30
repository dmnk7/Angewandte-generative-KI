import type { AskResult, AssistantSettings, DocKind, DocumentItem, SortSuggestion } from '../types'
import { MODEL_OPTIONS, SUGGESTIONS } from '../mock/data'
import { createId, sleep } from '../lib/utils'

/**
 * Diese Datei ist die einzige Stelle, die Daten liefert. Aktuell arbeiten alle
 * Funktionen mit den Mock-Daten aus `src/mock`. Fuer AP 5 (LLM in der GUI)
 * werden nur diese Funktionen gegen echte Aufrufe des FastAPI-Backends
 * getauscht, die Komponenten bleiben unveraendert.
 */

interface Topic {
  id: string
  keywords: string[]
  text: string
  sources: Array<{
    docId: string
    page: number
    locator: string
    snippet: string
    score: number
  }>
}

const TOPICS: Topic[] = [
  {
    id: 'thesis',
    keywords: [
      'thesis',
      'masterarbeit',
      'expose',
      'exposee',
      'kapitel',
      'evaluation',
      'stand',
      'betreuer',
      'gliederung',
    ],
    text: `Deine Masterarbeit steckt in der Ausarbeitung, nicht mehr in der Planung:

- Das Exposé liegt in Version 3 vor, Kapitel 4 zur Evaluation ist dort noch als Platzhalter geführt [1].
- Als Kennzahlen hast du Recall@5, Faithfulness und die Latenz bis zum ersten Token notiert [2].
- Der Betreuer empfiehlt, die Evaluation auf zwei Kennzahlen zu reduzieren [3].

Offen ist die Begründung der Chunk-Größe. Die Vorlesungsfolie nennt 500 bis 800 Token als Ausgangswert, allerdings ohne Quellenangabe [4] — das gehört belegt, bevor Kapitel 4 geschrieben wird.`,
    sources: [
      {
        docId: 'doc-expose',
        page: 2,
        locator: 'S. 2, Abschnitt 1.2',
        snippet:
          'Fragestellung: Wie lässt sich ein lokales Retrieval-Augmented-Generation-System für die persönliche Dokumentenverwaltung hinsichtlich Antworttreue und Quellennachvollziehbarkeit bewerten? Kapitel 4 (Evaluation) ist noch als Platzhalter geführt.',
        score: 0.93,
      },
      {
        docId: 'doc-eval-notes',
        page: 1,
        locator: 'Abschnitt „Metriken“',
        snippet:
          'Metriken: Trefferquote der Quellen (Recall@5), Antworttreue gegenüber Kontext (Faithfulness), Latenz bis zum ersten Token.',
        score: 0.89,
      },
      {
        docId: 'doc-mail-weber',
        page: 1,
        locator: 'Mail, Absatz 2',
        snippet:
          'Der Betreuer merkt an, dass die Evaluation zu breit angelegt sei und rät zu zwei Kennzahlen statt vier. Zusätzlich wird ein Termin für die Zwischenpräsentation vorgeschlagen.',
        score: 0.85,
      },
      {
        docId: 'doc-vorlesung-rag',
        page: 2,
        locator: 'S. 2, Folie „Chunking“',
        snippet: 'Empfohlene Chunk-Größe als Ausgangswert: 500 bis 800 Token mit 10 bis 15 Prozent Überlappung.',
        score: 0.72,
      },
    ],
  },
  {
    id: 'kosten',
    keywords: [
      'kosten',
      'kostet',
      'rechnung',
      'server',
      'hetzner',
      'ausgaben',
      'geld',
      'fixkosten',
      'monatlich',
      'telekom',
      'internet',
    ],
    text: `Deine monatlichen Fixkosten setzen sich aus drei Posten zusammen:

- Cloud-Server CX22 bei Hetzner: 8,62 € netto pro Monat [1].
- Festnetzanschluss mit 250 Mbit/s: 44,95 € brutto, davon 4,90 € Router-Anteil [2].
- Wohnung: 780 € Kaltmiete plus 145 € Nebenkostenvorauszahlung [3].

In der Ausgabenübersicht fehlen die Monate Oktober bis Dezember, die Steuerübersicht ist also nicht vollständig [4].`,
    sources: [
      {
        docId: 'doc-hetzner',
        page: 1,
        locator: 'S. 1, Rechnungsposten',
        snippet:
          'Monatliche Rechnung für einen Cloud-Server CX22: 8,62 Euro netto, zuzüglich Umsatzsteuer. Rechnungsnummer und Leistungszeitraum sind ausgewiesen.',
        score: 0.94,
      },
      {
        docId: 'doc-telekom',
        page: 1,
        locator: 'S. 1, Grundpreis',
        snippet:
          'Festnetzanschluss mit 250 Mbit/s: Grundpreis 44,95 Euro brutto, davon 4,90 Euro Anteil für den Router.',
        score: 0.87,
      },
      {
        docId: 'doc-mietvertrag',
        page: 2,
        locator: 'S. 2, § 4 Miete',
        snippet: 'Kaltmiete 780 Euro, Nebenkostenvorauszahlung 145 Euro, Kaution 2.340 Euro zahlbar in drei Raten.',
        score: 0.83,
      },
      {
        docId: 'doc-steuer',
        page: 1,
        locator: 'Zeilen 1–3',
        snippet: 'Ausgabenübersicht mit Datum, Kategorie, Betrag und Belegpfad.',
        score: 0.68,
      },
    ],
  },
  {
    id: 'technik',
    keywords: [
      'chunk',
      'chunks',
      'embedding',
      'retrieval',
      'index',
      'token',
      'pipeline',
      'vektorsuche',
      'bm25',
      'rag',
      'reranking',
      'modell',
      'ollama',
    ],
    text: `So sieht deine Pipeline in den Notizen aus:

- Embedding-Modell ist bge-m3, gewählt wegen Mehrsprachigkeit und besserer Trennung deutscher Komposita [1].
- Das Retrieval arbeitet hybrid: BM25 für exakte Begriffe, dazu Vektorsuche, danach Reranking von 20 auf 5 Treffer [2].
- Die Abschnitte liegen bei 800 Token mit 120 Token Überlappung, was bei Verträgen zu langen Kontexten führt [3].

Das Zitat-Mapping willst du über Chunk-IDs lösen, damit jeder Satz auf eine Quelle zeigt [4]. Genau das braucht die Oberfläche für die Quellenverweise.`,
    sources: [
      {
        docId: 'doc-eval-notes',
        page: 1,
        locator: 'Abschnitt „Retrieval“',
        snippet: 'Hybrid-Retrieval: BM25 plus Vektorsuche, Reranking der Top 20 auf Top 5.',
        score: 0.91,
      },
      {
        docId: 'doc-eval-notes',
        page: 1,
        locator: 'Abschnitt „Embedding“',
        snippet:
          'Embedding-Modell: bge-m3, mehrsprachig, trennt deutsche Komposita besser als all-MiniLM-L6-v2.',
        score: 0.88,
      },
      {
        docId: 'doc-expose',
        page: 3,
        locator: 'S. 3, Abschnitt 2',
        snippet: 'Der Prototyp umfasst Ingestion-Pipeline, Vektorindex und Chat-Oberfläche.',
        score: 0.79,
      },
      {
        docId: 'doc-vorlesung-rag',
        page: 3,
        locator: 'S. 3, Folie „Zitate“',
        snippet: 'Zitate sollten auf Chunk-Ebene zurückgeführt werden, damit Antworten nachvollziehbar bleiben.',
        score: 0.74,
      },
    ],
  },
  {
    id: 'wohnung',
    keywords: [
      'wohnung',
      'miete',
      'mietvertrag',
      'kaution',
      'kundigung',
      'kündigung',
      'frist',
      'hausrat',
      'versicherung',
      'nebenkosten',
    ],
    text: `Die wichtigsten Punkte aus dem Mietvertrag:

- Kaltmiete 780 €, Nebenkostenvorauszahlung 145 €, Kaution 2.340 € in drei Raten [1].
- Kündigungsfrist drei Monate zum Monatsende [2].
- Die Hausratversicherung deckt Elementarschäden nicht ab, der Zusatzbaustein fehlt [3].

Bei einer Kündigung zum Monatsende müsste das Schreiben also spätestens drei Monate vorher zugehen.`,
    sources: [
      {
        docId: 'doc-mietvertrag',
        page: 2,
        locator: 'S. 2, § 4 Miete',
        snippet: 'Kaltmiete 780 Euro, Nebenkostenvorauszahlung 145 Euro, Kaution 2.340 Euro zahlbar in drei Raten.',
        score: 0.92,
      },
      {
        docId: 'doc-mietvertrag',
        page: 3,
        locator: 'S. 3, § 9 Kündigung',
        snippet: 'Kündigungsfrist drei Monate zum Monatsende.',
        score: 0.9,
      },
      {
        docId: 'doc-hausrat',
        page: 1,
        locator: 'S. 1, § 3 Umfang',
        snippet:
          'Elementarschäden sind nur über einen zusätzlichen Baustein eingeschlossen, der derzeit nicht vereinbart ist.',
        score: 0.77,
      },
    ],
  },
  {
    id: 'bewerbung',
    keywords: [
      'bewerbung',
      'bewerben',
      'unterlagen',
      'zeugnis',
      'anschreiben',
      'lebenslauf',
      'transcript',
      'fehlt',
      'nachweis',
    ],
    text: `Für die Bewerbung liegt folgendes Paket vor:

- Anschreiben für die Data-Engineering-Stelle, mit Verweis auf das RAG-Projekt [1].
- Bachelorzeugnis mit Note 1,8, Transcript ohne englische Übersetzung [2].
- Arbeitszeugnis der Werkstudententätigkeit [3].

Es fehlt damit nur noch die englische Fassung des Transcripts, falls die Ausschreibung sie verlangt.`,
    sources: [
      {
        docId: 'doc-bewerbung',
        page: 1,
        locator: 'S. 1, Absatz 2',
        snippet: 'Betont Erfahrung mit Retrieval-Pipelines, Python und Vektordatenbanken.',
        score: 0.9,
      },
      {
        docId: 'doc-zeugnis',
        page: 1,
        locator: 'S. 1, Urkunde',
        snippet: 'Bachelorzeugnis mit Gesamtnote 1,8. Eine englische Übersetzung liegt dem Dokument nicht bei.',
        score: 0.86,
      },
      {
        docId: 'doc-arbeitszeugnis',
        page: 1,
        locator: 'S. 1, Absatz 1',
        snippet: 'Qualifiziertes Arbeitszeugnis über die Werkstudententätigkeit im Bereich Datenanalyse.',
        score: 0.8,
      },
    ],
  },
]

const FALLBACK: Topic = {
  id: 'fallback',
  keywords: [],
  text: `Dazu finde ich in den indexierten Dateien keinen belastbaren Beleg.

- Durchsucht wurden alle Ordner außer den ausgeschlossenen Dateien.
- Der beste Treffer lag unter der Relevanzschwelle, deshalb nenne ich ihn nur als Hinweis [1].

Formuliere die Frage konkreter, etwa mit Dateinamen, Zeitraum oder einer Person, dann grenzt die Suche besser ein.`,
  sources: [
    {
      docId: 'doc-projektplan',
      page: 1,
      locator: 'S. 1, Tabelle',
      snippet: 'Acht Arbeitspakete über fünf Wochen, Zuordnung der Pakete auf drei Personen.',
      score: 0.31,
    },
  ],
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ')
}

function pickTopic(question: string): Topic {
  const normalized = normalize(question)
  let best: { topic: Topic; score: number } | null = null

  for (const topic of TOPICS) {
    let score = 0
    for (const keyword of topic.keywords) {
      if (normalized.includes(keyword)) {
        score += keyword.length > 5 ? 2 : 1
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { topic, score }
    }
  }

  return best && best.score >= 2 ? best.topic : FALLBACK
}

export function modelLabel(modelId: string): string {
  const option = MODEL_OPTIONS.find((entry) => entry.id === modelId)
  return option ? option.label.replace(/\s*\(.*\)$/, '') : modelId
}

export async function askAssistant(question: string, settings: AssistantSettings): Promise<AskResult> {
  const started = Date.now()
  await sleep(650 + Math.random() * 550)
  const topic = pickTopic(question)

  return {
    text: topic.text,
    sources: topic.sources.map((source, index) => ({ marker: index + 1, ...source })),
    model: modelLabel(settings.model),
    tokens: Math.round(topic.text.length / 3.4),
    durationMs: Date.now() - started,
  }
}

/**
 * Sortierung wird nicht im Hintergrund ausgeloest, sondern auf Befehl aus dem
 * Chat (`/sortieren`). Vorschlaege werden nur fuer Dateien erzeugt, die noch
 * nicht im Zielordner liegen.
 */
export async function requestSortSuggestions(documents: DocumentItem[]): Promise<SortSuggestion[]> {
  await sleep(1400)

  return SUGGESTIONS.filter((suggestion) => {
    const document = documents.find((entry) => entry.id === suggestion.docId)
    if (!document) {
      return false
    }
    return document.folder !== suggestion.targetFolder && document.status !== 'excluded'
  })
}

const KIND_BY_EXTENSION: Record<string, DocKind> = {
  pdf: 'PDF',
  docx: 'DOCX',
  doc: 'DOCX',
  xlsx: 'XLSX',
  xls: 'XLSX',
  csv: 'CSV',
  md: 'MD',
  txt: 'TXT',
  eml: 'EML',
}

export async function indexDocument(file: File): Promise<DocumentItem> {
  await sleep(500)
  const extension = file.name.split('.').pop()?.toLowerCase() ?? 'txt'

  return {
    id: createId('doc'),
    name: file.name,
    kind: KIND_BY_EXTENSION[extension] ?? 'TXT',
    folder: 'Downloads',
    modified: new Date().toISOString(),
    sizeKb: Math.max(1, Math.round(file.size / 1024)),
    pageCount: 1,
    chunks: Math.max(1, Math.round(file.size / 24_000)),
    status: 'indexing',
    tags: ['neu'],
    excerpt:
      'Neu hinzugefügte Datei. Der Text wird gerade extrahiert, in Abschnitte geteilt und in den Vektorindex geschrieben.',
    pageText: [
      {
        number: 1,
        heading: 'Extrahierter Text',
        paragraphs: [
          'Für diese Datei liegt im Prototyp noch kein Seitentext vor. Im Betrieb würde hier der extrahierte Inhalt mit hervorgehobenen Fundstellen erscheinen.',
        ],
      },
    ],
  }
}

export async function reindexAll(): Promise<{ documents: number; chunks: number }> {
  await sleep(1400)
  return { documents: 16, chunks: 209 }
}

export async function applySuggestion(suggestion: SortSuggestion): Promise<void> {
  await sleep(450)
  void suggestion
}

export async function dismissSuggestion(suggestion: SortSuggestion): Promise<void> {
  await sleep(250)
  void suggestion
}
