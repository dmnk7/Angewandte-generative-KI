import { useEffect, useRef, useState } from 'react'
import { ChevronDown, CornerDownRight, FolderOpen, LoaderCircle, Paperclip } from 'lucide-react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import type { CommandId } from '../lib/commands'
import { filterCommands } from '../lib/commands'
import { cn } from '../lib/utils'

export interface ModelOption {
  id: string
  label: string
  size: string
}

interface ComposerProps {
  demo: boolean
  value: string
  indexFolder: string
  indexTitle: string
  model: string
  modelOptions: ModelOption[]
  disabled: boolean
  onChange: (value: string) => void
  onPickIndexFolder: () => void
  onModelChange: (value: string) => void
  onSubmit: () => void
  onUpload: (file: File) => void
  onCommand: (id: CommandId) => void
}

export function Composer({
  demo,
  value,
  indexFolder,
  indexTitle,
  model,
  modelOptions,
  disabled,
  onChange,
  onPickIndexFolder,
  onModelChange,
  onSubmit,
  onUpload,
  onCommand,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [menuIndex, setMenuIndex] = useState(0)
  const [menuDismissed, setMenuDismissed] = useState(false)

  const slashQuery = value.startsWith('/') && !value.includes(' ') && !value.includes('\n') ? value.slice(1) : null
  const matches =
    slashQuery !== null
      ? filterCommands(slashQuery).filter(({ id }) => demo || id === 'new' || id === 'settings' || id === 'reindex')
      : []
  const menuOpen = slashQuery !== null && matches.length > 0 && !menuDismissed
  const selectedModel = modelOptions.find((option) => option.id === model)
  const selectedModelLabel = selectedModel ? `${selectedModel.label} — ${selectedModel.size}` : ''

  useEffect(() => {
    setMenuDismissed(false)
  }, [value])

  useEffect(() => {
    setMenuIndex(0)
  }, [slashQuery])

  useEffect(() => {
    const element = textareaRef.current
    if (!element) {
      return
    }
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 180)}px`
  }, [value])

  function runCommand(id: CommandId) {
    onChange('')
    setMenuDismissed(true)
    onCommand(id)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (menuOpen) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setMenuIndex((current) => (current + 1) % matches.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setMenuIndex((current) => (current - 1 + matches.length) % matches.length)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenuDismissed(true)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        runCommand(matches[menuIndex].id)
        return
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSubmit()
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) {
      onUpload(file)
    }
    event.target.value = ''
  }

  return (
    <div className="shrink-0 border-t border-line bg-surface px-4 pb-3 pt-3">
      <div className="relative rounded-2xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(10,31,38,0.06)] transition-colors focus-within:border-accent">
        {menuOpen ? (
          <div className="absolute bottom-[calc(100%+8px)] left-0 right-0 overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-lg">
            <p className="border-b border-line px-2.5 py-1.5 text-[11px] font-medium text-ink-muted">Befehle</p>
            {matches.map((command, index) => (
              <button
                key={command.id}
                type="button"
                onMouseEnter={() => setMenuIndex(index)}
                onClick={() => runCommand(command.id)}
                className={cn(
                  'flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors',
                  index === menuIndex ? 'bg-raised' : 'hover:bg-raised/60',
                )}
              >
                <command.icon size={13} className="shrink-0 text-ink-faint" />
                <span className="font-mono text-[11.5px] text-accent">{command.label}</span>
                <span className="truncate text-[11px] text-ink-muted">{command.description}</span>
              </button>
            ))}
            <p className="border-t border-line px-2.5 py-1 text-[10.5px] text-ink-faint">
              Enter führt aus, Esc schließt
            </p>
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder="Frage stellen oder / für Befehle"
          className="app-scroll block w-full resize-none bg-transparent px-3 pt-2.5 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-faint focus:outline-none"
        />

        <div className="flex min-w-0 items-center justify-between gap-2 px-1.5 pb-1.5 pt-0.5">
          <div className="flex min-w-0 items-center gap-0.5">
            {demo ? (
              <>
                <input ref={fileInputRef} type="file" onChange={handleFile} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Datei hinzufügen und indexieren"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-raised hover:text-ink"
                >
                  <Paperclip size={14} />
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={onPickIndexFolder}
              title={`${indexTitle}\nKlicken, um den Haupt-Index zu wechseln.`}
              aria-label="Indexierten Ordner wählen"
              className="flex h-7 max-w-[220px] items-center gap-1 rounded-lg border border-transparent px-1.5 text-[11.5px] text-ink-muted transition-colors hover:border-line hover:text-ink"
            >
              <FolderOpen size={12} className="shrink-0 text-ink-faint" />
              <span className="min-w-0 truncate">{indexFolder}</span>
            </button>
          </div>

          <div className="flex min-w-0 shrink-0 items-center gap-1.5">
            <div className="relative flex w-44 max-w-44 shrink-0 items-center">
              <select
                value={model}
                onChange={(event) => onModelChange(event.target.value)}
                title={selectedModelLabel}
                className="h-7 w-full min-w-0 max-w-full cursor-pointer appearance-none overflow-hidden text-ellipsis whitespace-nowrap rounded-lg border border-line bg-raised pl-2 pr-7 text-[11.5px] text-ink transition-colors hover:border-line-strong focus:outline-none"
                aria-label="Sprachmodell wählen"
              >
                {modelOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label} — {option.size}
                  </option>
                ))}
              </select>
              <ChevronDown size={11} className="pointer-events-none absolute right-2.5 text-ink-faint" />
            </div>

            <button
              type="button"
              onClick={onSubmit}
              disabled={disabled || !model || value.trim().length === 0}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-accent px-2.5 text-[12.5px] font-medium text-accent-ink transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {disabled ? <LoaderCircle size={13} className="animate-spin" /> : <CornerDownRight size={13} />}
              {disabled ? 'Antwortet' : 'Senden'}
            </button>
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] leading-relaxed text-ink-faint">
        {demo
          ? 'Demo-Modus · Beispieldokumente und simulierte Antworten'
          : 'Live · Antworten aus den indexierten Ordnern. Der Verlauf wird beim Neuladen gelöscht.'}
      </p>
    </div>
  )
}
