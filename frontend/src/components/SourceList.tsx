import { ArrowUpRight, Folder } from 'lucide-react'
import type { DocumentItem, SourceRef } from '../types'
import { DocumentIcon } from './DocumentIcon'
import { cn } from '../lib/utils'

interface SourceListProps {
  sources: SourceRef[]
  documents: DocumentItem[]
  activeMarker: number | null
  onSelect: (source: SourceRef) => void
}

export function SourceList({ sources, documents, activeMarker, onSelect }: SourceListProps) {
  if (sources.length === 0) {
    return null
  }

  return (
    <div className="mt-3.5">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-[11.5px] font-medium text-ink-muted">Quellen</span>
        <span className="h-px flex-1 bg-line" />
        <span className="text-[10.5px] text-ink-faint">{sources.length}</span>
      </div>

      <div className="grid gap-1.5 sm:grid-cols-2">
        {sources.map((source) => {
          const document = documents.find((entry) => entry.id === source.docId)
          const isActive = activeMarker === source.marker

          return (
            <button
              key={source.marker}
              type="button"
              onClick={() => onSelect(source)}
              className={cn(
                'group flex w-full gap-2 rounded-[10px] border p-2 text-left transition-colors',
                isActive
                  ? 'border-accent/60 bg-accent-soft'
                  : 'border-line bg-surface/60 hover:border-line-strong hover:bg-raised',
              )}
            >
              <span
                className={cn(
                  'mt-px flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[5px] text-[10.5px] font-semibold',
                  isActive ? 'bg-accent text-accent-ink' : 'bg-raised text-ink-muted group-hover:text-ink',
                )}
              >
                {source.marker}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {document ? <DocumentIcon kind={document.kind} size={13} /> : null}
                  <span className="truncate text-[12px] font-medium text-ink">
                    {document ? document.name : source.docId}
                  </span>
                  <ArrowUpRight
                    size={11}
                    className="ml-auto shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </div>

                <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-ink-faint">
                  <Folder size={10} />
                  <span className="truncate">{document ? document.folder.replaceAll('/', ' / ') : 'unbekannt'}</span>
                  <span>,</span>
                  <span className="max-w-[75%] truncate" title={source.locator}>{source.locator}</span>
                </div>

                <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-ink-muted">{source.snippet}</p>

                <div className="mt-1.5 flex items-center gap-1.5">
                  <div className="h-[3px] w-full max-w-16 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent/70"
                      style={{ width: `${Math.round(source.score * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] tabular-nums text-ink-faint">
                    {source.score.toFixed(2).replace('.', ',')}
                  </span>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
