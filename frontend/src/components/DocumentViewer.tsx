import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Ban, ChevronLeft, ChevronRight, FolderInput, Minus, Plus, RefreshCw } from 'lucide-react'
import type { DocumentItem, DocumentPage, ViewerTarget } from '../types'
import { cn, formatDate, formatSize } from '../lib/utils'
import { kindLabel } from './DocumentIcon'
import { Badge } from './ui/Badge'

// pdf.js ist groß und wird erst mit dem ersten PDF geladen.
const PdfPage = lazy(() => import('./PdfPage').then((module) => ({ default: module.PdfPage })))

interface DocumentViewerProps {
  document: DocumentItem
  emailSource?: DocumentItem
  target: ViewerTarget | null
  onClose: () => void
  onToast: (title: string, description?: string) => void
}

const ZOOM_STEPS = [0.8, 1, 1.25, 1.5, 2]

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

function findHighlight(page: DocumentPage | undefined, snippet: string | undefined): number {
  if (!page || !snippet) {
    return -1
  }

  const needle = normalize(snippet)
  const exact = page.paragraphs.findIndex((paragraph) => normalize(paragraph).includes(needle.slice(0, 60)))
  if (exact >= 0) {
    return exact
  }

  const contained = page.paragraphs
    .map((paragraph, index) => ({ index, text: normalize(paragraph) }))
    .filter((entry) => entry.text.length >= 24 && needle.includes(entry.text))
    .sort((a, b) => b.text.length - a.text.length)[0]
  if (contained) {
    return contained.index
  }

  const words = new Set(needle.split(' ').filter((word) => word.length > 4))
  let bestIndex = -1
  let bestScore = 0

  page.paragraphs.forEach((paragraph, index) => {
    const score = normalize(paragraph)
      .split(' ')
      .filter((word) => words.has(word)).length
    if (score > bestScore) {
      bestScore = score
      bestIndex = index
    }
  })

  return bestScore >= 2 ? bestIndex : -1
}

function EmailDetails({ source, showBody }: { source: DocumentItem; showBody: boolean }) {
  const email = source.email
  if (!email) return null
  // The indexed text starts with transport metadata and the decoded message headers.
  const bodyStart = email.From || email.Date || email.Subject || email.To || email.Cc ? 2 : 1
  const fields = [
    ['Absender', email.From || email.sender],
    ['SMTP-Absender', email.From && email.From !== email.sender ? email.sender : undefined],
    ['Betreff', email.Subject],
    ['Gesendet', email.Date],
    ['Empfangen', new Date(email.received).toLocaleString()],
    ['Ursprünglicher Absender', email.originalSender],
    ['Ursprünglicher Betreff', email.originalSubject],
    ['Ursprüngliches Datum', email.originalDate],
  ]
  return (
    <details className="mb-3 rounded-xl border border-line bg-surface p-3 text-xs text-ink">
      <summary className="cursor-pointer font-medium">{showBody ? 'Zugehörige E-Mail' : 'Nachrichtendetails'}</summary>
      <dl className="mt-3 space-y-1.5">
        {fields.map(([label, value]) => value && (
          <div key={label} className="break-words">
            <dt className="text-ink-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {email.hasOriginal && (
        <a className="mt-3 inline-block text-accent underline" download href={'/api/documents/' + source.id + '/original-email'}>
          Originalnachricht (.eml) herunterladen
        </a>
      )}
      {showBody && (
        <div className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-line pt-3 leading-relaxed">
          {source.pageText.flatMap(page => page.paragraphs).slice(bodyStart).join('\n\n')}
        </div>
      )}
    </details>
  )
}

export function DocumentViewer({ document, emailSource, target, onClose, onToast }: DocumentViewerProps) {
  const pdfUrl = document.kind === 'PDF' ? document.fileUrl : undefined
  const [pdfPages, setPdfPages] = useState(0)
  const totalPages = pdfUrl ? pdfPages || document.pageText.length || 1 : document.pageText.length
  const [page, setPage] = useState(target?.page ?? 1)
  const [zoomIndex, setZoomIndex] = useState(1)
  const scrollRef = useRef<HTMLDivElement>(null)
  const highlightRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (target && target.docId === document.id) {
      setPage(target.page)
    }
  }, [target, document.id])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) {
      return
    }
    const highlight = highlightRef.current
    if (highlight) {
      container.scrollTop = Math.max(0, highlight.offsetTop - container.clientHeight / 3)
    } else {
      container.scrollTop = 0
    }
  }, [page, document.id, target?.snippet])

  const currentPage = document.pageText[page - 1]
  const spreadsheet = document.fileUrl && ['XLSX', 'ODS', 'CSV'].includes(document.kind)
  const highlightIndex = findHighlight(currentPage, target?.snippet)
  const zoom = ZOOM_STEPS[zoomIndex]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-1.5">
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 items-center gap-1 rounded-lg px-1.5 text-[11.5px] text-ink-muted transition-colors hover:bg-raised hover:text-ink"
        >
          <ChevronLeft size={13} />
          Zurück
        </button>

        {/* Diese Aktionen gibt es bisher nur als Demo. Live würden sie Erfolg melden, ohne etwas zu tun. */}
        <div className={cn('ml-auto flex items-center gap-0.5', document.fileUrl && 'hidden')}>
          <IconAction
            label="Im Ordner zeigen"
            icon={<FolderInput size={13} />}
            onClick={() => onToast('Im Dateimanager geöffnet', `${document.folder} wird angezeigt.`)}
          />
          <IconAction
            label="Neu indexieren"
            icon={<RefreshCw size={13} />}
            onClick={() => onToast('Neu indexiert', `${document.name} wurde erneut eingelesen.`)}
          />
          <IconAction
            label="Vom Index ausschließen"
            icon={<Ban size={13} />}
            onClick={() => onToast('Vom Index ausgeschlossen', `${document.name} bleibt auf der Festplatte.`)}
          />
        </div>
      </div>

      <div className="shrink-0 border-b border-line px-3 py-2">
        <h2 className="truncate text-[12px] font-medium text-ink">{document.name}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-ink-faint">
          <Badge tone="neutral">{kindLabel(document.kind)}</Badge>
          {document.status === 'excluded' ? <Badge tone="warn">ausgeschlossen</Badge> : null}
          <span className="truncate">{document.folder.replaceAll('/', ' / ')}</span>
          <span>,</span>
          <span>{formatDate(document.modified)}</span>
          <span>,</span>
          <span>{formatSize(document.sizeKb)}</span>
        </div>
      </div>

      <div ref={scrollRef} className="app-scroll min-h-0 flex-1 overflow-auto bg-canvas p-3">
        {emailSource && <EmailDetails source={emailSource} showBody={document.id !== emailSource.id} />}
        {pdfUrl ? (
          <Suspense fallback={<p className="mt-8 text-center text-[11.5px] text-ink-faint">PDF wird geladen …</p>}>
            <PdfPage url={pdfUrl} page={page} zoom={zoom} onPageCount={setPdfPages} />
          </Suspense>
        ) : totalPages === 0 ? (
          <div className="mt-8 rounded-xl border border-warn/30 bg-warn/10 p-3">
            <p className="text-[11.5px] leading-relaxed text-warn">
              Für diese Datei liegt kein extrahierter Text vor. Sie ist vom Index ausgeschlossen und erscheint in
              keiner Antwort.
            </p>
          </div>
        ) : (
          <article
            className="mx-auto max-w-[44rem] rounded-sm bg-white px-8 py-9 text-neutral-900 shadow-[0_1px_4px_rgba(0,0,0,0.3)]"
            style={{ fontSize: `${13 * zoom}px` }}
          >
            <p className="mb-5 text-[0.72em] text-neutral-500">
              {document.folder.replaceAll('/', ' / ')}
            </p>

            {currentPage?.heading && currentPage.heading !== currentPage.paragraphs[0] ? (
              <h3 className="mb-3 font-serif text-[1.22em] font-semibold leading-snug text-neutral-900">
                {currentPage.heading}
              </h3>
            ) : null}

            {spreadsheet ? (
              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-[0.9em]">
                  <tbody>
                    {currentPage?.paragraphs.map((row, index) => (
                      <tr key={index} className={index === highlightIndex ? 'bg-[#ffe58a]' : index === 0 ? 'bg-neutral-100 font-semibold' : ''}>
                        {row.split('\t').map((value, col) => (
                          <td key={col} className="max-w-64 border border-neutral-200 px-2 py-1 align-top break-words">
                            {value}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-3 whitespace-pre-wrap font-serif leading-[1.75] text-neutral-800">
                {currentPage?.paragraphs.map((paragraph, index) =>
                  index === highlightIndex ? (
                    <p key={index}>
                      <mark
                        ref={highlightRef as React.RefObject<HTMLElement>}
                        className="rounded-[2px] bg-[#ffe58a] px-0.5 py-0.5 text-neutral-900"
                      >
                        {paragraph}
                      </mark>
                    </p>
                  ) : (
                    <p key={index}>{paragraph}</p>
                  ),
                )}
              </div>
            )}

            <div className="mt-10 border-t border-neutral-200 pt-2 text-center text-[0.68em] text-neutral-500">
              {currentPage?.heading && document.kind !== 'PDF' ? 'Abschnitt' : 'Seite'} {page} von {totalPages}
            </div>
          </article>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <IconAction
            label="Vorherige Seite"
            icon={<ChevronLeft size={13} />}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || totalPages === 0}
          />
          <span className="px-1 text-[10.5px] tabular-nums text-ink-muted">
            {totalPages === 0 ? 'keine Seiten' : `${page} / ${totalPages}`}
          </span>
          <IconAction
            label="Nächste Seite"
            icon={<ChevronRight size={13} />}
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={page >= totalPages || totalPages === 0}
          />
        </div>

        <div className="flex items-center gap-0.5">
          <IconAction
            label="Verkleinern"
            icon={<Minus size={12} />}
            onClick={() => setZoomIndex((current) => Math.max(0, current - 1))}
            disabled={zoomIndex === 0}
          />
          <span className="w-9 text-center text-[10.5px] tabular-nums text-ink-muted">
            {Math.round(zoom * 100)} %
          </span>
          <IconAction
            label="Vergrößern"
            icon={<Plus size={12} />}
            onClick={() => setZoomIndex((current) => Math.min(ZOOM_STEPS.length - 1, current + 1))}
            disabled={zoomIndex === ZOOM_STEPS.length - 1}
          />
        </div>
      </div>
    </div>
  )
}

function IconAction({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string
  icon: React.ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        'flex h-6 w-6 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40',
      )}
    >
      {icon}
    </button>
  )
}
