export type DocKind = 'PDF' | 'DOCX' | 'ODT' | 'XLSX' | 'ODS' | 'MD' | 'CSV' | 'EML' | 'TXT'

export type IndexStatus = 'attached' | 'indexed' | 'indexing' | 'excluded' | 'failed'

export interface DocumentPage {
  number: number
  heading?: string
  paragraphs: string[]
}

export interface Attachment {
  id: string
  name: string
  headings?: string[]
  pages: string[]
  imagePages?: number[]
  images: string[]
}

export interface EmailMetadata {
  From?: string
  To?: string
  Cc?: string
  sender: string
  Subject?: string
  Date?: string
  originalSender?: string
  originalSubject?: string
  originalDate?: string
  received: string
  hasOriginal: boolean
}

export interface DocumentItem {
  emailId?: string
  email?: EmailMetadata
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
  attachmentId?: string
  id: string
  role: MessageRole
  content: string
  createdAt: string
  sources: SourceRef[]
  progress?: string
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
  limits: import('./lib/uploadLimits').UploadLimits
  demo: boolean
  model: string
  indexFolder: string
  extraIndexFolders: string[]
  chunkSize: number
  thinking: boolean
  maxTokens: number
  temperature: number
  localOnly: boolean
  inboxAddress: string | null
}

export interface AskResult {
  limited?: boolean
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
