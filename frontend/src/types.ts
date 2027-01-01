export type DocKind = 'PDF' | 'DOCX' | 'XLSX' | 'MD' | 'CSV' | 'EML' | 'TXT'

export type IndexStatus = 'indexed' | 'indexing' | 'excluded' | 'failed'

export interface DocumentPage {
  number: number
  heading?: string
  paragraphs: string[]
}

export interface DocumentItem {
  id: string
  name: string
  kind: DocKind
  folder: string
  modified: string
  sizeKb: number
  pageCount?: number
  chunks: number
  status: IndexStatus
  tags: string[]
  excerpt: string
  pageText: DocumentPage[]
  /** Adresse der Originaldatei, nur im Live-Modus. */
  fileUrl?: string
}

export interface SourceRef {
  marker: number
  docId: string
  page: number
  locator: string
  snippet: string
  score: number
}

export type MessageRole = 'user' | 'assistant' | 'system'

export type MessageStatus = 'pending' | 'streaming' | 'done'

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  createdAt: string
  sources: SourceRef[]
  status: MessageStatus
  meta?: {
    model: string
    tokens: number
    durationMs: number
  }
  action?: 'suggestions'
}

export interface SortSuggestion {
  id: string
  docId: string
  targetFolder: string
  targetName?: string
  reason: string
  confidence: number
}

export interface AssistantSettings {
  demo: boolean
  model: string
  indexFolder: string
  extraIndexFolders: string[]
  chunkSize: number
  temperature: number
  localOnly: boolean
  inboxAddress: string | null
}

export interface AskResult {
  text: string
  sources: SourceRef[]
  model: string
  tokens: number
  durationMs: number
}

export interface ViewerTarget {
  docId: string
  page: number
  snippet?: string
  marker?: number
}
