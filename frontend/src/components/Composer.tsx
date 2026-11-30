import { useEffect, useRef, useState } from 'react'
import { ChevronDown, CornerDownRight, LoaderCircle, Paperclip } from 'lucide-react'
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
  value: string
  scope: string
  scopeOptions: string[]
  model: string
  modelOptions: ModelOption[]
  disabled: boolean
  onChange: (value: string) => void
  onScopeChange: (value: string) => void
  onModelChange: (value: string) => void
  onSubmit: () => void
  onUpload: (file: File) => void
  onCommand: (id: CommandId) => void
}

export function Composer({
  value,
  scope,
  scopeOptions,
  model,
  modelOptions,
  disabled,
  onChange,
  onScopeChange,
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
  const matches = slashQuery !== null ? filterCommands(slashQuery) : []
  const menuOpen = slashQuery !== null && matches.length > 0 && !menuDismissed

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
      <div className="relative border border-line-strong bg-surface shadow-[0_1px_2px_rgba(10,31,38,0.06)] transition-colors focus-within:border-accent">
        {menuOpen ? (
          <div className="absolute bottom-[calc(100%+8px)] left-0 right-0 overflow-hidden border border-line-strong bg-surface shadow-lg">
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

        <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 pt-0.5">
          <div className="flex items-center gap-0.5">
            <input ref={fileInputRef} type="file" onChange={handleFile} className="hidden" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Datei hinzufügen und indexieren"
              className="flex h-7 w-7 items-center justify-center text-ink-faint transition-colors hover:bg-raised hover:text-ink"
            >
              <Paperclip size={14} />
            </button>

            <div className="relative flex items-center">
              <select
                value={scope}
                onChange={(event) => onScopeChange(event.target.value)}
                className="h-7 cursor-pointer appearance-none border border-transparent bg-transparent pl-1.5 pr-5 text-[11.5px] text-ink-muted transition-colors hover:border-line hover:text-ink focus:outline-none"
                aria-label="Suchbereich einschränken"
              >
                {scopeOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <ChevronDown size={11} className="pointer-events-none absolute right-1.5 text-ink-faint" />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative flex items-center">
              <select
                value={model}
                onChange={(event) => onModelChange(event.target.value)}
                className="h-7 cursor-pointer appearance-none border border-line bg-raised pl-2 pr-6 text-[11.5px] text-ink transition-colors hover:border-line-strong focus:outline-none"
                aria-label="Sprachmodell wählen"
              >
                {modelOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label} — {option.size}
                  </option>
                ))}
              </select>
              <ChevronDown size={11} className="pointer-events-none absolute right-1.5 text-ink-faint" />
            </div>

            <button
              type="button"
              onClick={onSubmit}
              disabled={disabled || value.trim().length === 0}
              className="inline-flex h-7 items-center gap-1.5 bg-accent px-2.5 text-[12.5px] font-medium text-accent-ink transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {disabled ? <LoaderCircle size={13} className="animate-spin" /> : <CornerDownRight size={13} />}
              {disabled ? 'Antwortet' : 'Senden'}
            </button>
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] leading-relaxed text-ink-faint">
        Antworten entstehen ausschließlich aus deinen lokalen Dateien. Jede Aussage ist mit einer Quelle belegt.
      </p>
    </div>
  )
}
