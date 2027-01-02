import type { AskResult, AssistantSettings, Attachment, ChatMessage, DocumentItem } from '../types'
import type { ModelOption } from '../components/Composer'

async function request(path: string, init: RequestInit) {
  const response = await fetch(path, init)
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(typeof error?.detail === 'string' ? error.detail : 'FastAPI nicht erreichbar.')
  }
  return response
}

export async function listModels(localOnly: boolean, signal: AbortSignal): Promise<ModelOption[]> {
  const response = await request('/api/models?localOnly=' + localOnly, { signal })
  return (await response.json()).models
}

export interface IndexStatus {
  folders: string[]
  documents: number
  chunks: number
  embeddingModel: string | null
  ready: boolean
}

export async function getIndexStatus(signal: AbortSignal): Promise<IndexStatus> {
  const response = await request('/api/index', { signal })
  return response.json()
}

export async function listDocuments(signal: AbortSignal): Promise<DocumentItem[]> {
  const response = await request('/api/documents', { signal })
  return (await response.json()).documents
}

export async function indexFolders(
  folders: string[],
  chunkSize: number,
  localOnly: boolean,
  signal?: AbortSignal,
): Promise<{ folders: string[]; documents: number; chunks: number; failed: number }> {
  const response = await request('/api/index', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folders, chunkSize, localOnly }),
    signal,
  })
  return response.json()
}

export function conversation(history: ChatMessage[], question: string, attachmentId?: string) {
  const messages = []
  for (const [index, reply] of history.entries()) {
    const prompt = history[index - 1]
    if (prompt?.attachmentId !== attachmentId) continue
    if (reply.role === 'assistant' && reply.status === 'done' && prompt?.role === 'user') {
      // Nur Verweise übertragen. Den aktuellen Text lädt das Backend aus dem lokalen Index.
      const sources = reply.sources.map(({ docId, page }) => ({ docId, page }))
      messages.push(
        { role: 'user', content: prompt.content },
        { role: 'assistant', content: reply.content, ...(sources.length ? { sources } : {}) },
      )
    }
  }
  return [...messages, { role: 'user', content: question }]
}

export async function readAnswer(body: ReadableStream<Uint8Array>, update: (text: string) => void, progress?: (message: string) => void): Promise<AskResult> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop()!
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.type === 'status') progress?.(event.message)
        if (event.type === 'error') throw new Error(event.message)
        if (event.type === 'delta') {
          text += event.content
          update(text)
        }
        if (event.type === 'done') {
          if (!text.trim() && event.limited) throw new Error('Tokenlimit vor der Antwort erreicht. Thinking ausschalten oder Limit erhöhen.')
          if (!text.trim()) throw new Error('Das Modell hat keinen Antworttext geliefert.')
          return {
            text,
            limited: event.limited,
            sources: event.sources,
            model: event.model,
            tokens: event.tokens,
            durationMs: event.durationMs,
          }
        }
      }
      if (done) throw new Error('Die Verbindung wurde vorzeitig beendet.')
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export async function chat(
  question: string,
  settings: AssistantSettings,
  history: ChatMessage[],
  signal: AbortSignal,
  update: (text: string) => void,
  attachment?: Attachment,
  progress?: (message: string) => void,
) {
  const { model, temperature, localOnly } = settings
  const response = await request('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature,
      thinking: settings.thinking,
      maxTokens: settings.maxTokens,
      progress: true,
      localOnly,
      attachment,
      contextTokens: attachment ? settings.limits.contextTokens : undefined,
      messages: conversation(history, question, attachment?.id),
    }),
    signal,
  })
  if (!response.body) throw new Error('Keine Antwort von FastAPI.')
  return readAnswer(response.body, update, progress)
}

export async function uploadDocument(
  file: File,
  signal: AbortSignal,
  limits: AssistantSettings['limits'],
): Promise<Attachment> {
  const body = new FormData()
  body.append('file', file)
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(limits)) {
    if (key !== 'contextTokens') query.set(key, String(value))
  }
  const response = await request('/api/documents?' + query, { method: 'POST', body, signal })
  return response.json()
}

export async function saveChatDocument(file: File, folder: string, signal: AbortSignal) {
  const body = new FormData()
  body.append('file', file)
  body.append('expectedFolder', folder)
  await request('/api/organisation/import', {
    method: 'POST', headers: { 'X-Import': 'permanent' }, body, signal,
  })
}
