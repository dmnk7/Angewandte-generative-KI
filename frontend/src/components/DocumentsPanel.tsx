import { Organisation } from './Organisation'
import { uploadFormats } from '../lib/formats'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpDown, ChevronRight, Folder, Search, SearchX, Upload, X } from 'lucide-react'
import type { DocumentItem, SortSuggestion, ViewerTarget } from '../types'
import { cn, folderCrumbs, formatDate, formatSize } from '../lib/utils'
import { DocumentIcon } from './DocumentIcon'
import { DocumentViewer } from './DocumentViewer'
import { ReviewQueue } from './ReviewQueue'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'

export type PanelTab = 'files' | 'suggestions'

interface DocumentsPanelProps {
  documents: DocumentItem[]
  suggestions: SortSuggestion[]
  activeTab: PanelTab
  viewer: ViewerTarget | null
  busySuggestionId: string | null
  isSorting: boolean
  onTabChange: (tab: PanelTab) => void
  onOpenDocument: (target: ViewerTarget) => void
  onCloseDocument: () => void
  onApplySuggestion: (suggestion: SortSuggestion) => void
  onDismissSuggestion: (suggestion: SortSuggestion) => void
  onApplyAll: () => void
  onUpload: (file: File) => void
  onToast: (title: string, description?: string) => void
  model?: string
  refresh?: () => Promise<void>
  directUpload?: boolean
}

const ALL_FOLDERS = 'Alle'

export function DocumentsPanel({
  documents,
  suggestions,
  activeTab,
  viewer,
  busySuggestionId,
  isSorting,
  onTabChange,
  onOpenDocument,
  onCloseDocument,
  onApplySuggestion,
  onDismissSuggestion,
  onApplyAll,
  onUpload,
  onToast,
  model = '', refresh, directUpload = false,
}: DocumentsPanelProps) {
  const [query, setQuery] = useState('')
  const [folderFilter, setFolderFilter] = useState<string>(ALL_FOLDERS)

  const folders = useMemo(() => {
    const top = new Set<string>()
    for (const document of documents) {
      const first = folderCrumbs(document.folder)[0]
      if (first) {
        top.add(first)
      }
    }
    return [ALL_FOLDERS, ...Array.from(top).sort()]
  }, [documents])

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return documents
      .filter((document) => {
        if (folderFilter !== ALL_FOLDERS) {
          const matchesFolder =
            document.folder === folderFilter || document.folder.startsWith(`${folderFilter}/`)
          if (!matchesFolder) {
            return false
          }
        }
        if (normalizedQuery.length === 0) {
          return true
        }
        const haystack = `${document.name} ${document.folder} ${document.tags.join(' ')}`.toLowerCase()
        return haystack.includes(normalizedQuery)
      })
      .sort((a, b) => b.modified.localeCompare(a.modified))
  }, [documents, folderFilter, query])

  const openDocument = viewer ? documents.find((document) => document.id === viewer.docId) ?? null : null

  const emailSource = openDocument?.emailId
    ? documents.find(item => item.email && item.emailId === openDocument.emailId)
    : undefined

  return (
    <aside className="flex h-full min-h-0 w-full flex-col border-l border-line bg-raised">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 pt-2">
        <TabButton active={activeTab === 'files'} onClick={() => onTabChange('files')}>
          Dateien
          <Badge tone="neutral" className="ml-1 px-1">
            {documents.length}
          </Badge>
        </TabButton>
        <TabButton active={activeTab === 'suggestions'} onClick={() => onTabChange('suggestions')}>
          {directUpload ? 'Organisation' : 'Vorschläge'}
          {suggestions.length > 0 ? (
            <Badge tone="accent" className="ml-1 px-1">
              {suggestions.length}
            </Badge>
          ) : null}
        </TabButton>
      </div>

      {activeTab === 'files' ? (
        openDocument && viewer ? (
          <DocumentViewer key={openDocument.id} document={openDocument} emailSource={emailSource} target={viewer} onClose={onCloseDocument} onToast={onToast} />
        ) : (
          <>
            <div className="shrink-0 space-y-2 border-b border-line p-2.5">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Dateien durchsuchen"
                  className="h-8 w-full rounded-lg border border-line bg-canvas pl-7.5 pr-7 text-[12px] text-ink placeholder:text-ink-faint focus:border-accent/60 focus:outline-none"
                />
                {query.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Suche leeren"
                    className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-ink-faint hover:bg-raised hover:text-ink"
                  >
                    <X size={11} />
                  </button>
                ) : null}
              </div>

              <div className="app-scroll flex items-center gap-1 overflow-x-auto pb-0.5">
                {folders.map((folder) => (
                  <button
                    key={folder}
                    type="button"
                    onClick={() => setFolderFilter(folder)}
                    className={cn(
                      'h-6 shrink-0 rounded-md border px-1.5 text-[11px] transition-colors',
                      folderFilter === folder
                        ? 'border-accent/40 bg-accent-soft text-accent'
                        : 'border-line bg-raised text-ink-muted hover:border-line-strong hover:text-ink',
                    )}
                  >
                    {folder}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between px-3 py-1.5">
              <span className="text-[10.5px] text-ink-faint">
                {filtered.length} von {documents.length} Dateien
              </span>
              <span className="flex items-center gap-1 text-[10.5px] text-ink-faint">
                <ArrowUpDown size={10} />
                zuletzt geändert
              </span>
            </div>

            <div className="app-scroll min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
              {filtered.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                  <SearchX size={22} className="text-ink-faint" />
                  <p className="text-[12px] text-ink-muted">Keine Datei passt zur Suche</p>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setQuery('')
                      setFolderFilter(ALL_FOLDERS)
                    }}
                  >
                    Filter zurücksetzen
                  </Button>
                </div>
              ) : (
                filtered.map((document) => (
                  <DocumentRow
                    key={document.id}
                    document={document}
                    onSelect={() => onOpenDocument({ docId: document.id, page: 1 })}
                  />
                ))
              )}
            </div>

            <div className="shrink-0 border-t border-line p-2.5">
              <UploadButton onUpload={onUpload} direct={directUpload} />
            </div>
          </>
        )
      ) : directUpload ? <Organisation model={model} refresh={refresh} /> : (
        <ReviewQueue
          suggestions={suggestions}
          documents={documents}
          busySuggestionId={busySuggestionId}
          isSorting={isSorting}
          onApply={onApplySuggestion}
          onDismiss={onDismissSuggestion}
          onApplyAll={onApplyAll}
          onOpenDocument={(docId) => {
            onTabChange('files')
            onOpenDocument({ docId, page: 1 })
          }}
        />
      )}
    </aside>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex h-9 items-center rounded-t-lg px-2.5 text-[12.5px] font-medium transition-colors',
        active ? 'text-ink' : 'text-ink-muted hover:text-ink',
      )}
    >
      {children}
      {active ? <span className="absolute inset-x-1.5 -bottom-px h-[2px] rounded-full bg-accent" /> : null}
    </button>
  )
}

function DocumentRow({ document, onSelect }: { document: DocumentItem; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-raised"
    >
      <DocumentIcon kind={document.kind} size={15} className="mt-0.5" />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-medium text-ink">{document.name}</span>
          {document.status === 'excluded' ? (
            <Badge tone="warn" className="shrink-0">
              ausgeschlossen
            </Badge>
          ) : null}
          {document.status === 'indexing' ? (
            <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-accent">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              indexiert
            </span>
          ) : null}
        </div>

        <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-ink-faint">
          <Folder size={9} />
          <span className="truncate">{document.folder.replaceAll('/', ' / ')}</span>
          <span>,</span>
          <span className="shrink-0">{formatDate(document.modified)}</span>
          <span>,</span>
          <span className="shrink-0">{formatSize(document.sizeKb)}</span>
        </div>
      </div>

      <ChevronRight
        size={13}
        className="mt-1 shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100"
      />
    </button>
  )
}

export function UploadButton({ onUpload, direct }: { direct?: boolean; onUpload: (file: File) => void }) {
  return (
    <label className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-canvas text-[11.5px] text-ink-muted transition-colors hover:border-accent/40 hover:text-ink">
      <Upload size={12} />
      {direct ? 'Datei für den Chat hinzufügen' : 'Datei hinzufügen und indexieren'}
      <input
        type="file"
        accept={direct ? uploadFormats : undefined}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) {
            onUpload(file)
          }
          event.target.value = ''
        }}
      />
    </label>
  )
}
