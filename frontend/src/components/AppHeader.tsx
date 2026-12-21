import { Files, Folder, Plus, Settings2 } from 'lucide-react'
import { Button } from './ui/Button'

interface AppHeaderProps {
  demo: boolean
  indexFolder: string
  indexTitle: string
  documentCount: number
  chunkCount: number
  onOpenSettings: () => void
  onNewConversation: () => void
  structureOpen: boolean
  onToggleStructure: () => void
}

export function AppHeader({
  demo,
  indexFolder,
  indexTitle,
  documentCount,
  chunkCount,
  onOpenSettings,
  onNewConversation,
  structureOpen,
  onToggleStructure,
}: AppHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center border border-line-strong bg-raised text-ink">
          <Files size={15} strokeWidth={1.9} />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-[14px] font-semibold text-ink">Lokalassistent</h1>
          <p className="truncate text-[11.5px] text-ink-faint" title={demo ? indexTitle : undefined}>
            {demo ? `Demo · ${indexFolder} · ${documentCount} Dokumente, ${chunkCount} Abschnitte` : 'Live · Ollama'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" onClick={onNewConversation} icon={<Plus size={14} />}>
          <span className="hidden sm:inline">Neue Unterhaltung</span>
        </Button>
        {demo && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onToggleStructure}
            aria-label="Ordnerstruktur"
            aria-pressed={structureOpen}
            icon={<Folder size={14} />}
            className={structureOpen ? 'bg-accent-soft text-accent' : undefined}
          />
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={onOpenSettings}
          aria-label="Einstellungen"
          icon={<Settings2 size={14} />}
        />
      </div>
    </header>
  )
}
