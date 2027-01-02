import { useEffect, useState } from 'react'
import { uploadFormats } from '../lib/formats'
import { Button } from './ui/Button'

type Category = { id: string; name: string; children?: Category[] }
type Plan = {
  id: string
  root: string
  action: 'organise' | 'rewind' | 'add'
  directories: string[]
  moves: { id: string; source: string; target: string; original: boolean }[]
}
type Status = {
  active: boolean
  automatic: boolean
  model: string
  count: number
  root: string
  categories: Category[]
  pending: Plan | null
  error?: string
}

async function request<T>(path = '', body?: object): Promise<T> {
  const response = await fetch('/api/organisation' + path, body instanceof FormData
    ? { method: 'POST', headers: { 'X-Import': 'permanent' }, body }
    : body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' })
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail || 'Vorgang fehlgeschlagen.')
  return data
}

function Categories({ items }: { items: Category[] }) {
  return <ul className="ml-2 border-l border-line pl-3">
    {items.map(item => <li key={item.id} className="py-0.5">
      {item.children?.length ? <details>
        <summary className="cursor-pointer font-medium">{item.name}</summary>
        <Categories items={item.children} />
      </details> : item.name}
    </li>)}
  </ul>
}

export function Organisation({ model, refresh }: { model: string; refresh?: () => Promise<void> }) {
  const [status, setStatus] = useState<Status>()
  const [preview, setPreview] = useState<Plan>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [automatic, setAutomatic] = useState(true)
  const plan = status?.pending ?? preview
  const rewind = plan?.action === 'rewind'
  useEffect(() => {
    if (busy) return
    let disposed = false
    const load = () => request<Status>().then(value => {
      if (!disposed) setStatus(value)
    }).catch(e => { if (!disposed) setError(e.message) })
    void load()
    const timer = setInterval(load, 10000)
    return () => { disposed = true; clearInterval(timer) }
  }, [busy])

  async function run(path: string, body: object, label: string) {
    setBusy(label)
    setError('')
    try {
      if (path === '/preview') {
        setPreview(await request<Plan>(path, body))
      } else {
        setStatus(await request<Status>(path, body))
        setPreview(undefined)
        await refresh?.()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Vorgang fehlgeschlagen.')
      setPreview(undefined)
    } finally { setBusy('') }
  }

  return <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-[13px] leading-5 text-ink [overflow-wrap:anywhere]">
    <div aria-live="polite">
      <strong>{status ? status.active ? 'Organisation aktiv' : 'Noch nicht organisiert' : 'Status laden …'}</strong>
      <p className="text-ink-muted">{status?.root || 'Zuerst einen eigenen Dokumentordner indexieren.'}</p>
      {status?.active && <p>{status.count} Dateien · {status.model}</p>}
      {busy && <p className="text-accent">{busy} …</p>}
      {(error || status?.error) && <p role="alert" className="text-danger">{error || status?.error}</p>}
    </div>
    {status && <>
      <details className="rounded-lg border border-line p-2">
        <summary className="cursor-pointer font-medium">Kategorien ansehen</summary>
        <Categories items={status.categories} />
      </details>
      {!plan && status.root && <fieldset disabled={!!busy} className="space-y-3">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={status.active ? status.automatic : automatic}
            onChange={e => status.active
              ? void run('/automatic', { enabled: e.target.checked }, 'Automatik speichern')
              : setAutomatic(e.target.checked)} />
          Neue Dokumente automatisch einordnen
        </label>
        {status.active && status.automatic && <label className="block rounded-lg border border-line p-2">
          Dauerhaft importieren
          <input className="mt-1 block w-full cursor-pointer text-xs" type="file" accept={uploadFormats}
            onChange={e => {
              const file = e.target.files?.[0]
              if (!file) return
              const form = new FormData()
              form.append('file', file)
              e.target.value = ''
              void run('/import', form, 'Datei importieren')
            }} />
        </label>}
        <p className="text-ink-muted">{status.active
          ? 'Rewind stellt die ursprünglichen Ordner wieder her und verschiebt spätere Zugänge nach „New Documents“.'
          : 'Nur der erste Indexordner wird verwaltet. Die Vorschau verändert keine Dateien. Modell: ' + (model || 'Bitte auswählen')}</p>
        <Button disabled={!!busy || (!status.active && !model)} onClick={() => void run('/preview',
          { action: status.active ? 'rewind' : 'organise', model, automatic }, 'Vorschau erstellen')}>
          {status.active ? 'Rewind ansehen' : 'Organisation vorschauen'}
        </Button>
      </fieldset>}
      {plan && <div className="space-y-3">
        <strong>{status.pending ? 'Unterbrochener Vorgang' : rewind ? 'Rewind bestätigen' : 'Organisation bestätigen'}</strong>
        <p>{plan.root}</p>
        <details className="rounded-lg border border-line p-2">
          <summary className="cursor-pointer">Zielstruktur · {plan.directories.length} Ordner</summary>
          {plan.directories.map(dir => <p key={dir}>{dir}/</p>)}
        </details>
        <p>{plan.moves.filter(m => m.source !== m.target).length} Dateien werden auf der Festplatte verschoben.</p>
        {plan.moves.map(move => <div key={move.id} className="border-t border-line pt-2">
          <p className="text-ink-muted">{move.source}</p>
          <p>{move.target === move.source ? 'Unverändert' : '→ ' + move.target}</p>
        </div>)}
        <div className="flex flex-wrap gap-2">
          {!status.pending && <Button disabled={!!busy} onClick={() => setPreview(undefined)}>Abbrechen</Button>}
          <Button variant={rewind ? 'danger' : 'primary'} disabled={!!busy}
            onClick={() => void run('/confirm', { id: plan.id }, 'Änderungen anwenden')}>
            {status.pending ? 'Fortsetzen' : rewind ? 'Rewind ausführen' : 'Jetzt organisieren'}
          </Button>
        </div>
      </div>}
    </>}
  </div>
}
