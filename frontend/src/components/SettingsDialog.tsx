import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, ChevronDown, Copy, FolderOpen, Mail, Pencil, Plus, ShieldCheck, X } from 'lucide-react'
import type { AssistantSettings } from '../types'
import type { ModelOption } from './Composer'
import { defaultLimits, fields, validLimits } from '../lib/uploadLimits'
import { pickDirectory } from '../lib/pickDirectory'
import { cn } from '../lib/utils'
import { MailSettings } from './MailSettings'
import { Button } from './ui/Button'

interface SettingsDialogProps {
  models: ModelOption[]
  open: boolean
  settings: AssistantSettings
  onClose: () => void
  onIndexFolderChange: (indexFolder: string, extraIndexFolders: string[]) => void
  onSave: (settings: AssistantSettings) => void
}

function createInboxAddress(): string {
  const token = Math.random().toString(36).slice(2, 8)
  return `postfach-${token}@lokalassistent.local`
}

async function copyAddress(address: string, field: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(address)
    return true
  } catch {
    if (!field) {
      return false
    }
    field.focus()
    field.select()
    return document.execCommand('copy')
  }
}

export function SettingsDialog({ models, open, settings, onClose, onIndexFolderChange, onSave }: SettingsDialogProps) {
  const [draft, setDraft] = useState<AssistantSettings>(settings)
  const extraFolders = draft.extraIndexFolders ?? []
  const [copied, setCopied] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const addressRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setDraft(settings)
      setCopied(false)
      setReplaceOpen(false)
    }
  }, [open, settings])

  useEffect(() => {
    if (!open) {
      return
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) {
    return null
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Einstellungen"
        className="animate-fade-in relative w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <h2 className="flex-1 text-[13.5px] font-semibold text-ink">Einstellungen</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-raised hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        <div className="app-scroll max-h-[70vh] space-y-4 overflow-y-auto p-4">
          <label className="flex items-center justify-between rounded-xl border border-line bg-canvas p-3 text-sm text-ink">
            Demo-Modus
            <input
              type="checkbox"
              role="switch"
              checked={draft.demo}
              onChange={(event) => setDraft({ ...draft, demo: event.target.checked })}
            />
          </label>
          {draft.demo !== settings.demo ? (
            <p className="text-xs text-ink-muted">
              Beim Speichern wird der Chat zurückgesetzt.{' '}
              {draft.demo
                ? 'Die Demo verwendet Beispieldaten ohne Backend.'
                : 'Der Live-Modus benötigt FastAPI und Ollama. Modelle werden nach dem Wechsel geladen.'}
            </p>
          ) : (
            <>
              <section>
                <label className="mb-1 block text-[11.5px] font-medium text-ink-muted">Sprachmodell</label>
                <div className="relative">
                  <select
                    value={draft.model}
                    onChange={(event) => setDraft({ ...draft, model: event.target.value })}
                    className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-line bg-canvas pl-2 pr-8 text-[12.5px] text-ink focus:border-accent/60 focus:outline-none"
                  >
                    {models.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label} — {option.size}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint"
                  />
                </div>
              </section>

              <section className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-2">
                  <label className="col-span-2 text-[11.5px] font-medium text-ink-muted">Haupt-Index</label>
                  <input
                    value={draft.indexFolder}
                    readOnly
                    className="h-9 min-w-0 rounded-lg border border-line bg-canvas px-2 font-mono text-[11.5px] text-ink"
                    aria-label="Haupt-Index"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const folder = await pickDirectory()
                      if (!folder) {
                        return
                      }
                      const extraIndexFolders = extraFolders.filter((entry) => entry !== folder)
                      flushSync(() => {
                        setDraft((current) => ({ ...current, indexFolder: folder, extraIndexFolders }))
                      })
                      onIndexFolderChange(folder, extraIndexFolders)
                    }}
                    className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-raised px-2.5 text-[12px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface"
                  >
                    <FolderOpen size={14} />
                    Ändern
                  </button>

                  {extraFolders.map((folder) => (
                    <div key={folder} className="col-span-2 grid grid-cols-subgrid">
                      <input
                        value={folder}
                        readOnly
                        className="h-9 min-w-0 rounded-lg border border-line bg-canvas px-2 font-mono text-[11.5px] text-ink"
                        aria-label={`Weiterer Index ${folder}`}
                      />
                      <div className="grid h-9 grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          aria-label={`${folder} ändern`}
                          onClick={async () => {
                            const next = await pickDirectory()
                            if (!next || next === folder) {
                              return
                            }
                            if (next === draft.indexFolder || extraFolders.includes(next)) {
                              return
                            }
                            const extraIndexFolders = extraFolders.map((entry) => (entry === folder ? next : entry))
                            flushSync(() => {
                              setDraft((current) => ({ ...current, extraIndexFolders }))
                            })
                            onIndexFolderChange(draft.indexFolder, extraIndexFolders)
                          }}
                          className="inline-flex items-center justify-center rounded-lg border border-line text-ink-faint transition-colors hover:border-line-strong hover:bg-raised hover:text-ink"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label={`${folder} entfernen`}
                          onClick={() => {
                            const extraIndexFolders = extraFolders.filter((entry) => entry !== folder)
                            flushSync(() => {
                              setDraft((current) => ({ ...current, extraIndexFolders }))
                            })
                            onIndexFolderChange(draft.indexFolder, extraIndexFolders)
                          }}
                          className="inline-flex items-center justify-center rounded-lg border border-line text-ink-faint transition-colors hover:border-line-strong hover:bg-raised hover:text-ink"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={async () => {
                      const folder = await pickDirectory()
                      if (!folder || folder === draft.indexFolder || extraFolders.includes(folder)) {
                        return
                      }
                      const extraIndexFolders = [...extraFolders, folder]
                      flushSync(() => {
                        setDraft((current) => ({ ...current, extraIndexFolders }))
                      })
                      onIndexFolderChange(draft.indexFolder, extraIndexFolders)
                    }}
                    className="col-span-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-surface text-[12px] font-medium text-ink transition-colors hover:border-accent/40"
                  >
                    <Plus size={14} />
                    Weiteren Ordner
                  </button>
                </section>

              <section className="space-y-3 rounded-xl border border-line bg-canvas p-3">
                <SliderRow
                  label="Chunk-Größe"
                  value={draft.chunkSize}
                  min={200}
                  max={1200}
                  step={50}
                  display={`${draft.chunkSize} Zeichen`}
                  onChange={(value) => setDraft({ ...draft, chunkSize: value })}
                />
                <SliderRow
                  label="Temperatur"
                  value={draft.temperature}
                  min={0}
                  max={1}
                  step={0.05}
                  display={draft.temperature.toFixed(2).replace('.', ',')}
                  onChange={(value) => setDraft({ ...draft, temperature: value })}
                />
                {!draft.demo && (
                  <div className="space-y-3 text-xs text-ink">
                    <label className="flex items-center justify-between">
                      Thinking (bei unterstützten Modellen)
                      <input type="checkbox" role="switch" checked={draft.thinking}
                        onChange={event => setDraft({ ...draft, thinking: event.target.checked })} />
                    </label>
                    <label className="flex items-center justify-between">
                      Tokenlimit für Denken und Antwort
                      <select className="h-8 rounded-md border border-line bg-surface px-2"
                        value={draft.maxTokens}
                        onChange={event => setDraft({ ...draft, maxTokens: Number(event.target.value) })}>
                        {[512, 1024, 2048, 4096, 8192].map(n => <option key={n}>{n}</option>)}
                      </select>
                    </label>
                  </div>
                )}
              </section>

              {!draft.demo && (
                <details className="rounded-xl border border-line bg-canvas p-3 text-xs text-ink">
                  <summary className="cursor-pointer font-medium">Grenzen für Direktuploads</summary>
                  <p className="mt-2 text-ink-muted">
                    Maximalwerte je Datei. Änderungen gelten ab dem nächsten Upload, die Kontextgrenze ab der nächsten Frage zum Anhang.
                  </p>
                  <label className="mt-3 flex flex-col gap-1">
                    PDF-Verarbeitung
                    <select className="h-8 rounded-md border border-line bg-surface px-2"
                      value={draft.limits.pdfMode} onChange={(event) => setDraft({ ...draft, limits: {
                        ...draft.limits, pdfMode: event.target.value as typeof draft.limits.pdfMode,
                      } })}>
                      <option value="auto">Automatisch – Bilder bei Bedarf</option>
                      <option value="text">Nur eingebetteter Text</option>
                      <option value="vision">Vision – alle Seiten als Bild</option>
                    </select>
                  </label>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {fields.map(([key, label, min, max]) => (
                      <label key={key} className="flex flex-col gap-1">
                        {label}
                        <input type="number" min={min} max={max} required step={1}
                          aria-label={label}
                          className="h-8 w-full rounded-md border border-line bg-surface px-2 invalid:border-danger"
                          value={draft.limits[key] || ''}
                          onChange={(event) => setDraft({ ...draft, limits: {
                            ...draft.limits, [key]: Number(event.target.value),
                          } })} />
                        <span className="text-[10px] text-ink-muted">{min} – {max}</span>
                      </label>
                    ))}
                  </div>
                  {!validLimits(draft.limits) ? (
                    <p role="alert" className="mt-2 text-danger">Bitte ganze Zahlen im angegebenen Bereich eingeben.</p>
                  ) : draft.limits.pdfMode !== 'text' && draft.limits.pages * draft.limits.pixels ** 2 / (1024 * Math.SQRT2) + draft.limits.chars / 3 + 4096 > draft.limits.contextTokens && (
                    <p className="mt-2 text-warn">
                      Bei voller Auslastung können A4-Seiten und Text den Kontext überschreiten.
                      Schätzung für Vision-Modelle. Bei Bedarf Auflösung oder Seitenzahl reduzieren.
                    </p>
                  )}
                  <button type="button" className="mt-3 text-accent" onClick={() => setDraft({ ...draft, limits: defaultLimits })}>
                    Standardwerte wiederherstellen
                  </button>
                </details>
              )}

              {!draft.demo && <MailSettings />}
              {draft.demo && (
                <section className="rounded-xl border border-line bg-canvas p-3">
                  <div className="flex items-start gap-3">
                    <Mail size={16} className="mt-0.5 shrink-0 text-accent" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[12.5px] font-medium text-ink">Mail-Weiterleitung</p>
                        {draft.inboxAddress && !replaceOpen ? (
                          <button
                            type="button"
                            onClick={() => setReplaceOpen(true)}
                            className="shrink-0 text-[11.5px] font-medium text-ink-muted transition-colors hover:text-ink"
                          >
                            Neu erzeugen
                          </button>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-ink-faint">
                        Private Mails an diese Adresse schicken oder weiterleiten. Der Assistent arbeitet mit dem
                        Inhalt.
                      </p>
                    </div>
                  </div>
                  {draft.inboxAddress ? (
                    <>
                      <div className="mt-2.5 flex gap-1.5">
                        <input
                          ref={addressRef}
                          value={draft.inboxAddress}
                          readOnly
                          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 font-mono text-[11.5px] text-ink"
                          aria-label="Adresse für die Mail-Weiterleitung"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const address = draft.inboxAddress
                            if (!address) {
                              return
                            }
                            void copyAddress(address, addressRef.current).then((ok) => {
                              if (!ok) {
                                return
                              }
                              setCopied(true)
                              window.setTimeout(() => setCopied(false), 1600)
                            })
                          }}
                          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 text-[12px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface"
                        >
                          {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
                          {copied ? 'Kopiert' : 'Kopieren'}
                        </button>
                      </div>
                      {replaceOpen ? (
                        <div className="mt-2 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-2">
                          <p className="text-[11px] leading-snug text-ink">
                            Die bisherige Adresse wird deaktiviert. Weiterleitungen an sie kommen danach nicht mehr an.
                          </p>
                          <div className="mt-2 flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReplaceOpen(false)}
                              className="inline-flex h-7 items-center rounded-lg px-2 text-[12px] text-ink-muted transition-colors hover:bg-surface hover:text-ink"
                            >
                              Abbrechen
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDraft({ ...draft, inboxAddress: createInboxAddress() })
                                setCopied(false)
                                setReplaceOpen(false)
                              }}
                              className="inline-flex h-7 items-center rounded-lg border border-warn/50 bg-surface px-2 text-[12px] font-medium text-warn transition-colors hover:bg-warn/10"
                            >
                              Neu erzeugen
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, inboxAddress: createInboxAddress() })}
                      className="mt-2.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-surface text-[12px] font-medium text-ink transition-colors hover:border-accent/40"
                    >
                      <Mail size={14} />
                      Adresse erzeugen
                    </button>
                  )}
                </section>
              )}

              <section className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-3">
                <ShieldCheck size={16} className={draft.localOnly ? 'text-ok' : 'text-ink-faint'} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium text-ink">Nur lokale Verarbeitung</p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-ink-faint">
                    {draft.localOnly
                      ? 'Nur lokale Ollama-Adresse und keine erkennbaren Cloud-Modelle. Die Verarbeitung hängt vom Ollama-Server ab.'
                      : 'Der gesamte Chatverlauf darf an einen externen Server gesendet werden.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.localOnly}
                  aria-label="Nur lokale Verarbeitung"
                  onClick={() => setDraft({ ...draft, localOnly: !draft.localOnly })}
                  className={cn(
                    'relative mt-0.5 h-5 w-9 shrink-0 overflow-hidden rounded-full transition-colors',
                    draft.localOnly ? 'bg-accent' : 'bg-line-strong',
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform',
                      draft.localOnly ? 'translate-x-4' : 'translate-x-0',
                    )}
                  />
                </button>
              </section>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line bg-raised/60 px-4 py-3">
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Abbrechen
            </Button>
            <Button size="sm" variant="primary" disabled={!draft.demo && !validLimits(draft.limits)} onClick={() => onSave(draft)}>
              Speichern
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (value: number) => void
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11.5px] text-ink-muted">{label}</span>
        <span className="text-[11px] tabular-nums text-ink">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ accentColor: 'var(--app-accent)' }}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-line-strong"
      />
    </div>
  )
}
