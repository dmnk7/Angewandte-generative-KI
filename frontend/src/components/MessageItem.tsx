import { useEffect, useState } from 'react'
import { Check, Copy, Info, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react'
import type { ChatMessage, DocumentItem, SourceRef } from '../types'
import { cn, formatTime } from '../lib/utils'
import { RichText } from './RichText'
import { SourceList } from './SourceList'
import { useToast } from './ui/ToastProvider'

interface MessageItemProps {
  message: ChatMessage
  documents: DocumentItem[]
  activeSourceMarker: number | null
  onSelectSource: (source: SourceRef) => void
  onOpenSuggestions: () => void
}

function WaitingTime({ start }: { start: string }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return <> ({Math.max(0, Math.floor((now - Date.parse(start)) / 1000))} s)</>
}

export function MessageItem({
  message,
  documents,
  activeSourceMarker,
  onSelectSource,
  onOpenSuggestions,
}: MessageItemProps) {
  const { pushToast } = useToast()
  const [copied, setCopied] = useState(false)
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null)

  if (message.role === 'system') {
    return (
      <div className="animate-fade-in my-2.5 flex items-center gap-2">
        <span className="h-px flex-1 bg-line" />
        <span className="flex items-center gap-1.5 text-[11px] text-ink-muted">
          <Info size={11} className="text-ink-faint" />
          {message.content}
          {message.action === 'suggestions' ? (
            <button
              type="button"
              onClick={onOpenSuggestions}
              className="font-medium text-accent hover:underline"
            >
              ansehen
            </button>
          ) : null}
        </span>
        <span className="h-px flex-1 bg-line" />
      </div>
    )
  }

  if (message.role === 'user') {
    return (
      <div className="animate-fade-in flex justify-end py-2.5">
        <div className="max-w-[85%]">
          <div className="rounded-2xl rounded-br-md border border-line bg-raised px-3.5 py-2 text-[13.5px] leading-relaxed text-ink">
            {message.content}
          </div>
          <p className="mt-1 pr-1 text-right text-[10.5px] text-ink-faint">{formatTime(message.createdAt)}</p>
        </div>
      </div>
    )
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message.sources.length ? message.content.replace(/\[\d+\]/g, '') : message.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
      pushToast({ title: 'Antwort kopiert', tone: 'success' })
    } catch {
      pushToast({ title: 'Kopieren nicht möglich', description: 'Der Browser hat den Zugriff verweigert.', tone: 'warn' })
    }
  }

  return (
    <div className="animate-fade-in py-3">
      <div className="mb-1.5 flex items-center gap-2">
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
          <Sparkles size={13} strokeWidth={2.2} />
        </div>
        <span className="text-[12px] font-semibold text-ink">Assistent</span>
        {message.meta ? (
          <span className="text-[10.5px] text-ink-faint">
            {message.meta.model}, {(message.meta.durationMs / 1000).toFixed(1).replace('.', ',')} s,{' '}
            {message.meta.tokens} Token
          </span>
        ) : (
          <span className="text-[10.5px] text-ink-faint">{formatTime(message.createdAt)}</span>
        )}
      </div>

      {message.status === 'pending' ? (
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface/60 px-3 py-2.5">
          <div className="flex gap-1">
            <span className="animate-dot h-1.5 w-1.5 rounded-full bg-accent" />
            <span className="animate-dot h-1.5 w-1.5 rounded-full bg-accent [animation-delay:150ms]" />
            <span className="animate-dot h-1.5 w-1.5 rounded-full bg-accent [animation-delay:300ms]" />
          </div>
          <span className="text-[11.5px] text-ink-muted">
            {message.progress ?? 'Antwort wird erstellt …'}
            <WaitingTime start={message.createdAt} />
          </span>
        </div>
      ) : (
        <div className="pl-8">
          <RichText
            text={message.content}
            sources={message.sources}
            activeMarker={activeSourceMarker}
            onSelectSource={onSelectSource}
          />

          {message.status === 'streaming' ? (
            <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-accent align-middle" />
          ) : null}

          {message.status === 'done' ? (
            <SourceList
              sources={message.sources}
              documents={documents}
              activeMarker={activeSourceMarker}
              onSelect={onSelectSource}
            />
          ) : null}

          {message.status === 'done' ? (
            <div className="mt-2.5 flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-ink-faint transition-colors hover:bg-raised hover:text-ink"
              >
                {copied ? <Check size={12} className="text-ok" /> : <Copy size={12} />}
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedback('up')
                  pushToast({
                    title: 'Rückmeldung gespeichert',
                    description: 'Diese Antwort wird als hilfreich markiert.',
                    tone: 'success',
                  })
                }}
                aria-label="Antwort war hilfreich"
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-ink',
                  feedback === 'up' && 'text-ok',
                )}
              >
                <ThumbsUp size={12} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedback('down')
                  pushToast({
                    title: 'Rückmeldung gespeichert',
                    description: 'Diese Antwort wird als nicht hilfreich markiert.',
                    tone: 'warn',
                  })
                }}
                aria-label="Antwort war nicht hilfreich"
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-ink',
                  feedback === 'down' && 'text-danger',
                )}
              >
                <ThumbsDown size={12} />
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
