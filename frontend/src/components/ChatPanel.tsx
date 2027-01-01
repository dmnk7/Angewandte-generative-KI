import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FolderSearch, ShieldCheck, Sparkles } from 'lucide-react'
import type { ChatMessage, DocumentItem, SourceRef } from '../types'
import type { CommandId } from '../lib/commands'
import { SAMPLE_QUESTIONS } from '../mock/data'
import { MessageItem } from './MessageItem'
import { Composer } from './Composer'
import type { ModelOption } from './Composer'

interface ChatPanelProps {
  attached: boolean
  demo: boolean
  messages: ChatMessage[]
  documents: DocumentItem[]
  isAsking: boolean
  indexFolder: string
  indexTitle: string
  model: string
  modelOptions: ModelOption[]
  activeSourceMarker: number | null
  onAsk: (question: string) => void
  onPickIndexFolder: () => void
  onModelChange: (model: string) => void
  onSelectSource: (source: SourceRef) => void
  onUpload: (file: File) => void
  onCommand: (id: CommandId) => void
  onOpenSuggestions: () => void
}

export function ChatPanel({
  attached,
  demo,
  messages,
  documents,
  isAsking,
  indexFolder,
  indexTitle,
  model,
  modelOptions,
  activeSourceMarker,
  onAsk,
  onPickIndexFolder,
  onModelChange,
  onSelectSource,
  onUpload,
  onCommand,
  onOpenSuggestions,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = scrollRef.current
    if (element) {
      element.scrollTop = element.scrollHeight
    }
  }, [messages])

  function submit() {
    const question = draft.trim()
    if (question.length === 0 || isAsking || !model) {
      return
    }
    setDraft('')
    onAsk(question)
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-surface">
      <div ref={scrollRef} className="app-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-5 py-4">
          {messages.length === 0 ? (
            <EmptyChat demo={demo} onAsk={onAsk} onCommand={onCommand} onPickIndexFolder={onPickIndexFolder} />
          ) : (
            messages.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                documents={documents}
                activeSourceMarker={activeSourceMarker}
                onSelectSource={onSelectSource}
                onOpenSuggestions={onOpenSuggestions}
              />
            ))
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl">
        <Composer
          attached={attached}
          demo={demo}
          value={draft}
          indexFolder={indexFolder}
          indexTitle={indexTitle}
          model={model}
          modelOptions={modelOptions}
          disabled={isAsking}
          onChange={setDraft}
          onPickIndexFolder={onPickIndexFolder}
          onModelChange={onModelChange}
          onSubmit={submit}
          onUpload={onUpload}
          onCommand={onCommand}
        />
      </div>
    </section>
  )
}

function EmptyChat({
  demo,
  onAsk,
  onCommand,
  onPickIndexFolder,
}: {
  demo: boolean
  onAsk: (question: string) => void
  onCommand: (id: CommandId) => void
  onPickIndexFolder: () => void
}) {
  return (
    <div className="flex flex-col items-center pt-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/30 bg-accent-soft text-accent">
        <Sparkles size={22} strokeWidth={2} />
      </div>

      <h2 className="mt-4 text-[19px] font-semibold tracking-tight text-ink">Frag deine eigenen Dateien</h2>
      <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-ink-muted">
        Der Assistent durchsucht deine lokalen Dokumente und antwortet mit Quellenangabe. Tippe{' '}
        <code className="rounded bg-raised px-1 font-mono text-[12px]">/</code> für Befehle
        {demo ? ' wie das Sortieren' : ''}.
      </p>

      {demo ? (
        <div className="mt-6 grid w-full max-w-xl gap-1.5">
          {SAMPLE_QUESTIONS.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => onAsk(question)}
              className="group flex items-center gap-2.5 rounded-xl border border-line bg-surface/70 px-3 py-2.5 text-left transition-colors hover:border-line-strong hover:bg-raised"
            >
              <FolderSearch size={14} className="shrink-0 text-ink-faint group-hover:text-accent" />
              <span className="flex-1 text-[12.5px] text-ink-muted group-hover:text-ink">{question}</span>
              <ArrowRight
                size={13}
                className="shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100"
              />
            </button>
          ))}
        </div>
      ) : (
        <button
          type="button"
          onClick={onPickIndexFolder}
          className="mt-6 flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 py-2.5 text-[12.5px] text-ink-muted transition-colors hover:border-line-strong hover:bg-raised hover:text-ink"
        >
          <FolderSearch size={14} className="shrink-0 text-accent" />
          Ordner wählen und Dokumente indexieren
        </button>
      )}

      {demo ? (
        <button
          type="button"
          onClick={() => onCommand('sort')}
          className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-[12px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
        >
          <span className="font-mono text-accent">/sortieren</span>
          Dateien prüfen und Ablagevorschläge erzeugen
          <ArrowRight size={12} />
        </button>
      ) : null}

      <div className="mt-6 flex items-center gap-1.5 text-[11px] text-ink-faint">
        <ShieldCheck size={12} className="text-ok" />
        Antworten ausschließlich aus lokalen Quellen, ohne Internetverbindung
      </div>
    </div>
  )
}
