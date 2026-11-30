import { useEffect, useState } from 'react'
import { ShieldCheck, Sparkles, X } from 'lucide-react'
import type { AssistantSettings } from '../types'
import { MODEL_OPTIONS } from '../mock/data'
import { cn } from '../lib/utils'
import { Button } from './ui/Button'

interface SettingsDialogProps {
  open: boolean
  settings: AssistantSettings
  onClose: () => void
  onSave: (settings: AssistantSettings) => void
}

export function SettingsDialog({ open, settings, onClose, onSave }: SettingsDialogProps) {
  const [draft, setDraft] = useState<AssistantSettings>(settings)

  useEffect(() => {
    if (open) {
      setDraft(settings)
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
          <Sparkles size={15} className="text-accent" />
          <h2 className="flex-1 text-[13.5px] font-semibold text-ink">Assistent konfigurieren</h2>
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
          <section>
            <label className="mb-1 block text-[11.5px] font-medium text-ink-muted">
              Sprachmodell
            </label>
            <select
              value={draft.model}
              onChange={(event) => setDraft({ ...draft, model: event.target.value })}
              className="h-9 w-full rounded-lg border border-line bg-canvas px-2 text-[12.5px] text-ink focus:border-accent/60 focus:outline-none"
            >
              {MODEL_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label} — {option.size}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10.5px] text-ink-faint">
              Das Modell läuft über Ollama auf diesem Rechner, ohne Netzwerkzugriff.
            </p>
          </section>

          <section>
            <label className="mb-1 block text-[11.5px] font-medium text-ink-muted">
              Indexierter Ordner
            </label>
            <input
              value={draft.indexFolder}
              onChange={(event) => setDraft({ ...draft, indexFolder: event.target.value })}
              className="h-9 w-full rounded-lg border border-line bg-canvas px-2 font-mono text-[11.5px] text-ink focus:border-accent/60 focus:outline-none"
            />
          </section>

          <section className="space-y-3 rounded-xl border border-line bg-canvas p-3">
            <SliderRow
              label="Treffer im Kontext (Top-K)"
              value={draft.topK}
              min={2}
              max={10}
              step={1}
              display={`${draft.topK}`}
              onChange={(value) => setDraft({ ...draft, topK: value })}
            />
            <SliderRow
              label="Chunk-Größe"
              value={draft.chunkSize}
              min={200}
              max={1200}
              step={50}
              display={`${draft.chunkSize} Token`}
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
          </section>

          <section className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-3">
            <ShieldCheck size={16} className={draft.localOnly ? 'text-ok' : 'text-ink-faint'} />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-ink">Nur lokale Verarbeitung</p>
              <p className="mt-0.5 text-[10.5px] leading-snug text-ink-faint">
                {draft.localOnly
                  ? 'Alle Anfragen bleiben auf diesem Rechner. Kein Dokumentinhalt verlässt das Gerät.'
                  : 'Ist deaktiviert: Anfragen dürfen an eine externe API gehen. Das ist nur als Zusatzfeature vorgesehen.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.localOnly}
              aria-label="Nur lokale Verarbeitung"
              onClick={() => setDraft({ ...draft, localOnly: !draft.localOnly })}
              className={cn(
                'relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors',
                draft.localOnly ? 'bg-accent' : 'bg-line-strong',
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform',
                  draft.localOnly ? 'translate-x-[18px]' : 'translate-x-0.5',
                )}
              />
            </button>
          </section>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line bg-raised/60 px-4 py-3">
          <p className="text-[10.5px] text-ink-faint">Gilt für alle neuen Fragen.</p>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Abbrechen
            </Button>
            <Button size="sm" variant="primary" onClick={() => onSave(draft)}>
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
