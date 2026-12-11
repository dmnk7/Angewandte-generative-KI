import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronRight, File, Folder, FolderOpen } from 'lucide-react'
import type { DocumentItem } from '../types'
import { buildFolderTree, countFiles, findFolder } from '../lib/folderTree'
import type { FolderNode } from '../lib/folderTree'
import { cn, folderCrumbs, formatDate, formatSize } from '../lib/utils'
import { DocumentIcon, kindLabel } from './DocumentIcon'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'

interface StructureViewProps {
  indexFolder: string
  documents: DocumentItem[]
  onClose: () => void
  onOpenDocument: (document: DocumentItem) => void
}

type Cursor =
  | { kind: 'folder'; path: string; open: boolean }
  | { kind: 'file'; path: string; id: string }

export function StructureView({ indexFolder, documents, onClose, onOpenDocument }: StructureViewProps) {
  const root = useMemo(() => buildFolderTree(documents), [documents])
  const [cursor, setCursor] = useState<Cursor | null>(() => firstCursor(root))
  const scrollerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setCursor((current) => (current && cursorExists(root, current) ? current : firstCursor(root)))
  }, [root])

  useEffect(() => {
    viewRef.current?.focus()
  }, [])

  const trail = folderCrumbs(openPathOf(cursor))
  const columns = useMemo(() => columnsFor(root, cursor), [root, cursor])
  const selectedFile =
    cursor?.kind === 'file' ? documents.find((document) => document.id === cursor.id) ?? null : null

  useEffect(() => {
    const scroller = scrollerRef.current
    if (scroller) {
      scroller.scrollLeft = scroller.scrollWidth
    }
  }, [columns.length, selectedFile?.id])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (!cursor) {
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const column = findFolder(root, cursor.kind === 'file' ? cursor.path : parentPath(cursor.path))
      const items = column ? columnItems(column) : []
      const index = items.findIndex((item) => sameCursor(item, cursor))
      if (items.length === 0) {
        return
      }
      const step = event.key === 'ArrowDown' ? 1 : -1
      setCursor(items[(index + step + items.length) % items.length])
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (cursor.kind !== 'folder') {
        return
      }
      const folder = findFolder(root, cursor.path)
      const first = folder ? columnItems(folder)[0] : undefined
      setCursor(first ?? { ...cursor, open: true })
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (cursor.kind === 'file') {
        if (cursor.path.length > 0) {
          setCursor({ kind: 'folder', path: cursor.path, open: false })
        }
        return
      }
      if (cursor.open) {
        setCursor({ ...cursor, open: false })
        return
      }
      const parent = parentPath(cursor.path)
      if (parent !== cursor.path && cursor.path.includes('/')) {
        setCursor({ kind: 'folder', path: parent, open: false })
      }
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (cursor.kind === 'file' && selectedFile) {
        onOpenDocument(selectedFile)
        return
      }
      if (cursor.kind === 'folder') {
        const folder = findFolder(root, cursor.path)
        const first = folder ? columnItems(folder)[0] : undefined
        setCursor(first ?? { ...cursor, open: true })
      }
    }
  }

  return (
    <div
      ref={viewRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="flex min-h-0 flex-1 flex-col bg-canvas outline-none"
      aria-label="Ordnerstruktur"
    >
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
        <Button size="sm" variant="ghost" onClick={onClose}>
          Zurück
        </Button>
        <div className="min-w-0 flex-1 truncate text-[12.5px] text-ink-muted">
          <span className="text-ink">{indexFolder}</span>
          {trail.map((part, index) => (
            <span key={`${part}-${index}`}>
              <span className="px-1 text-ink-faint">/</span>
              {part}
            </span>
          ))}
        </div>
        <p className="hidden shrink-0 text-[11px] text-ink-faint sm:block">Pfeiltasten bewegen, Enter öffnet</p>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div ref={scrollerRef} className="app-scroll flex max-w-full shrink overflow-x-auto">
          {columns.map((column) => (
            <Column
              key={column.path || 'root'}
              column={column}
              rootLabel={rootLabel(indexFolder)}
              cursor={cursor}
              onOpenFolder={(folder) => setCursor({ kind: 'folder', path: folder.path, open: true })}
              onSelectFile={(file) => setCursor({ kind: 'file', path: file.folder, id: file.id })}
              onOpenFile={onOpenDocument}
            />
          ))}
        </div>
        {selectedFile ? <FileDetail document={selectedFile} onOpen={() => onOpenDocument(selectedFile)} /> : null}
      </div>
    </div>
  )
}

function Column({
  column,
  rootLabel,
  cursor,
  onOpenFolder,
  onSelectFile,
  onOpenFile,
}: {
  column: FolderNode
  rootLabel: string
  cursor: Cursor | null
  onOpenFolder: (folder: FolderNode) => void
  onSelectFile: (file: DocumentItem) => void
  onOpenFile: (file: DocumentItem) => void
}) {
  const title = column.path.length === 0 ? rootLabel : column.name
  const total = countFiles(column)

  return (
    <section className="flex w-72 shrink-0 flex-col border-r border-line bg-surface">
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        <h2 className="truncate text-[12.5px] font-medium text-ink">{title}</h2>
        <span className="shrink-0 text-[10.5px] text-ink-faint">{total}</span>
      </header>
      <div className="app-scroll min-h-0 flex-1 overflow-y-auto p-1.5">
        {column.folders.length === 0 && column.files.length === 0 ? (
          <p className="px-2 py-3 text-[12px] text-ink-faint">Dieser Ordner ist leer.</p>
        ) : null}
        {column.folders.map((folder) => {
          const open = isFolderOpen(folder.path, cursor)
          const active = cursor?.kind === 'folder' && cursor.path === folder.path
          return (
            <button
              key={folder.path}
              type="button"
              onClick={() => onOpenFolder(folder)}
              className={cn(
                'flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] transition-colors',
                active ? 'bg-accent-soft text-accent' : open ? 'bg-raised text-ink' : 'text-ink hover:bg-raised',
              )}
            >
              {open ? <FolderOpen size={14} className="shrink-0" /> : <Folder size={14} className="shrink-0 text-ink-faint" />}
              <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              <span className="text-[10.5px] text-ink-faint">{countFiles(folder)}</span>
              <ChevronRight size={12} className="shrink-0 text-ink-faint" />
            </button>
          )
        })}
        {column.files.map((file) => {
          const active = cursor?.kind === 'file' && cursor.id === file.id
          return (
            <button
              key={file.id}
              type="button"
              onClick={() => onSelectFile(file)}
              onDoubleClick={() => onOpenFile(file)}
              className={cn(
                'flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] transition-colors',
                active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-raised',
              )}
            >
              <DocumentIcon kind={file.kind} size={14} className={active ? 'text-accent' : undefined} />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function FileDetail({ document, onOpen }: { document: DocumentItem; onOpen: () => void }) {
  return (
    <aside className="flex min-w-72 flex-1 flex-col border-l border-line bg-raised">
      <div className="flex items-start gap-2.5 border-b border-line px-4 py-3">
        <DocumentIcon kind={document.kind} size={18} className="mt-0.5" />
        <div className="min-w-0">
          <h2 className="truncate text-[13.5px] font-semibold text-ink">{document.name}</h2>
          <p className="mt-0.5 text-[11.5px] text-ink-faint">{kindLabel(document.kind)}</p>
        </div>
      </div>
      <div className="app-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        <Detail label="Ordner" value={document.folder.replaceAll('/', ' / ')} />
        <Detail label="Geändert" value={formatDate(document.modified)} />
        <Detail label="Größe" value={formatSize(document.sizeKb)} />
        <div>
          <p className="text-[10.5px] text-ink-faint">Status</p>
          <div className="mt-1">
            <Badge tone={document.status === 'excluded' ? 'warn' : document.status === 'failed' ? 'danger' : 'ok'}>
              {statusLabel(document.status)}
            </Badge>
          </div>
        </div>
        <p className="text-[12.5px] leading-relaxed text-ink-muted">{document.excerpt}</p>
      </div>
      <div className="border-t border-line px-4 py-3">
        <Button size="sm" variant="primary" onClick={onOpen} icon={<File size={13} />}>
          Im Viewer öffnen
        </Button>
      </div>
    </aside>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10.5px] text-ink-faint">{label}</p>
      <p className="mt-0.5 text-[12.5px] text-ink">{value}</p>
    </div>
  )
}

function openPathOf(cursor: Cursor | null): string {
  if (!cursor) {
    return ''
  }
  if (cursor.kind === 'file') {
    return cursor.path
  }
  return cursor.open ? cursor.path : parentPath(cursor.path)
}

function columnsFor(root: FolderNode, cursor: Cursor | null): FolderNode[] {
  const columns = [root]
  let node = root
  for (const part of folderCrumbs(openPathOf(cursor))) {
    const next = node.folders.find((folder) => folder.name === part)
    if (!next) {
      break
    }
    columns.push(next)
    node = next
  }
  return columns
}

function isFolderOpen(path: string, cursor: Cursor | null): boolean {
  const openPath = openPathOf(cursor)
  return openPath === path || openPath.startsWith(`${path}/`)
}

function columnItems(column: FolderNode): Cursor[] {
  return [
    ...column.folders.map((folder): Cursor => ({ kind: 'folder', path: folder.path, open: false })),
    ...column.files.map((file): Cursor => ({ kind: 'file', path: file.folder, id: file.id })),
  ]
}

function firstCursor(root: FolderNode): Cursor | null {
  return columnItems(root)[0] ?? null
}

function cursorExists(root: FolderNode, cursor: Cursor): boolean {
  if (cursor.kind === 'folder') {
    return findFolder(root, cursor.path) !== null
  }
  const folder = findFolder(root, cursor.path)
  return folder?.files.some((file) => file.id === cursor.id) ?? false
}

function sameCursor(a: Cursor, b: Cursor): boolean {
  if (a.kind === 'file' && b.kind === 'file') {
    return a.id === b.id
  }
  return a.kind === 'folder' && b.kind === 'folder' && a.path === b.path
}

function parentPath(path: string): string {
  const parts = folderCrumbs(path)
  parts.pop()
  return parts.join('/')
}

function rootLabel(indexFolder: string): string {
  const parts = indexFolder.split('/').filter(Boolean)
  return parts[parts.length - 1] ?? indexFolder
}

function statusLabel(status: DocumentItem['status']): string {
  if (status === 'indexed') {
    return 'indexiert'
  }
  if (status === 'indexing') {
    return 'wird indexiert'
  }
  if (status === 'excluded') {
    return 'ausgeschlossen'
  }
  return 'fehlgeschlagen'
}
