import { ArrowRight, Check, Inbox, LoaderCircle, X } from 'lucide-react'
import type { DocumentItem, SortSuggestion } from '../types'
import { cn } from '../lib/utils'
import { DocumentIcon } from './DocumentIcon'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'

interface ReviewQueueProps {
  suggestions: SortSuggestion[]
  documents: DocumentItem[]
  busySuggestionId: string | null
  isSorting: boolean
  onApply: (suggestion: SortSuggestion) => void
  onDismiss: (suggestion: SortSuggestion) => void
  onApplyAll: () => void
  onOpenDocument: (docId: string) => void
}

export function ReviewQueue({
  suggestions,
  documents,
  busySuggestionId,
  isSorting,
  onApply,
  onDismiss,
  onApplyAll,
  onOpenDocument,
}: ReviewQueueProps) {
  const busy = busySuggestionId !== null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[12.5px] font-medium text-ink">Sortiervorschläge</p>
            <p className="mt-0.5 text-[10.5px] text-ink-faint">
              {isSorting
                ? 'Dateien werden geprüft'
                : suggestions.length === 0
                  ? 'Keine offenen Vorschläge'
                  : `${suggestions.length} Dateien warten auf Bestätigung`}
            </p>
          </div>
          {suggestions.length > 0 && !isSorting ? (
            <Button size="sm" variant="primary" onClick={onApplyAll} disabled={busy} icon={<Check size={12} />}>
              Alle
            </Button>
          ) : null}
        </div>
      </div>

      <div className="app-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {isSorting ? (
          <>
            {[0, 1].map((index) => (
              <div key={index} className="rounded-xl border border-line bg-surface p-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 animate-pulse rounded bg-line" />
                  <span className="h-3 w-40 animate-pulse rounded bg-line" />
                  <span className="ml-auto h-4 w-9 animate-pulse rounded bg-line" />
                </div>
                <div className="mt-2.5 h-7 animate-pulse rounded-lg bg-canvas" />
                <div className="mt-2 space-y-1">
                  <span className="block h-2.5 w-full animate-pulse rounded bg-line" />
                  <span className="block h-2.5 w-2/3 animate-pulse rounded bg-line" />
                </div>
              </div>
            ))}
            <p className="flex items-center justify-center gap-1.5 py-2 text-[11px] text-ink-muted">
              <LoaderCircle size={12} className="animate-spin" />
              Ordner, Namen und Inhalte werden verglichen
            </p>
          </>
        ) : suggestions.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <Inbox size={24} className="text-ink-faint" />
            <p className="text-[12.5px] font-medium text-ink">Noch nichts sortiert</p>
            <p className="max-w-[250px] text-[11.5px] leading-relaxed text-ink-muted">
              Sortiere aus dem Chat heraus: Tippe <code className="rounded bg-raised px-1 font-mono">/sortieren</code>{' '}
              und bestätige hier, was verschoben oder umbenannt werden soll.
            </p>
          </div>
        ) : (
          suggestions.map((suggestion) => {
            const document = documents.find((entry) => entry.id === suggestion.docId)
            const isBusy = busySuggestionId === suggestion.id

            return (
              <article
                key={suggestion.id}
                className={cn('rounded-xl border border-line bg-surface p-2.5 transition-opacity', isBusy && 'opacity-60')}
              >
                <div className="flex items-start gap-2">
                  {document ? <DocumentIcon kind={document.kind} size={14} className="mt-0.5" /> : null}
                  <button
                    type="button"
                    onClick={() => onOpenDocument(suggestion.docId)}
                    className="min-w-0 flex-1 truncate text-left text-[12.5px] font-medium text-ink hover:text-accent"
                  >
                    {document ? document.name : suggestion.docId}
                  </button>
                  <ConfidenceBadge confidence={suggestion.confidence} />
                </div>

                <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-canvas px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-[10.5px] text-ink-faint">
                    {(document ? document.folder : 'unbekannt').replaceAll('/', ' / ')}
                  </span>
                  <ArrowRight size={11} className="shrink-0 text-ink-faint" />
                  <span className="min-w-0 flex-1 truncate text-right text-[10.5px] font-medium text-accent">
                    {suggestion.targetFolder.replaceAll('/', ' / ')}
                  </span>
                </div>

                {suggestion.targetName ? (
                  <p className="mt-1 text-[10.5px] text-ink-muted">
                    Neuer Name: <span className="text-ink">{suggestion.targetName}</span>
                  </p>
                ) : null}

                <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">{suggestion.reason}</p>

                <div className="mt-2 flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => onApply(suggestion)}
                    disabled={busy}
                    icon={isBusy ? <LoaderCircle size={12} className="animate-spin" /> : <Check size={12} />}
                  >
                    Übernehmen
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDismiss(suggestion)}
                    disabled={busy}
                    icon={<X size={12} />}
                  >
                    Ablehnen
                  </Button>
                </div>
              </article>
            )
          })
        )}
      </div>

      <div className="shrink-0 border-t border-line px-3 py-2">
        <p className="text-[10.5px] leading-snug text-ink-faint">
          Es wird nichts ohne deine Bestätigung verschoben oder umbenannt.
        </p>
      </div>
    </div>
  )
}

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const percent = Math.round(confidence * 100)
  const tone = confidence >= 0.9 ? 'ok' : confidence >= 0.8 ? 'accent' : 'neutral'
  return <Badge tone={tone}>{percent} %</Badge>
}
