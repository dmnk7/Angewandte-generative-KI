import { useEffect, useState } from 'react'
import { mailRequest, newRoute, steps } from '../api/mail'
import type { MailConfig, MailStatus, Route, Workflow } from '../api/mail'
import { Button } from './ui/Button'

const field = 'mt-1 h-8 w-full rounded-md border border-line bg-surface px-2 text-ink'

export function MailSettings() {
  const [status, setStatus] = useState<MailStatus>()
  const [config, setConfig] = useState<MailConfig>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    mailRequest().then(data => {
      if (!active) return
      setStatus(data)
      setConfig(data.config)
    }).catch(() => { if (active) setNotice('Mail-Einstellungen nicht erreichbar.') })
    return () => { active = false }
  }, [])

  async function submit(save: boolean, retry?: string) {
    setBusy(true)
    setNotice('')
    try {
      const data = await mailRequest(save ? config : undefined, retry)
      setStatus(data)
      if (save) {
        setConfig(data.config)
        setNotice('Mail-Einstellungen übernommen.')
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  if (!config || !status) return <p className="text-xs text-ink-muted">{notice || 'Mail-Einstellungen werden geladen …'}</p>

  function update(index: number, route: Route) {
    setConfig(prev => prev && { ...prev, routes: prev.routes.map((r, i) => i === index ? route : r) })
    setNotice('')
  }

  return (
    <details className="rounded-xl border border-line bg-canvas p-3 text-xs text-ink">
      <summary className="cursor-pointer font-medium">
        Lokaler Mail-Empfang · {status.error ? 'Startfehler' : status.running ? 'SMTP aktiv' : 'SMTP aus'}
        {status.popRunning && ' · POP3 aktiv'}
      </summary>
      <fieldset onChange={() => setNotice('')} disabled={busy} className="mt-3 min-w-0 space-y-3">
        <label className="flex items-center justify-between">
          SMTP-Empfang aktivieren
          <input type="checkbox" role="switch" checked={config.enabled}
            onChange={e => setConfig({ ...config, enabled: e.target.checked })} />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2">Host (nur lokal)
            <input className={field} value={config.host} onChange={e => setConfig({ ...config, host: e.target.value })} />
          </label>
          <label>Port
            <input className={field} type="number" min={1} max={65535} value={config.port || ''}
              onChange={e => setConfig({ ...config, port: Number(e.target.value) })} />
          </label>
        </div>
        <label className="flex items-center justify-between">
          Leeres POP3-Postfach für Apple Mail
          <input type="checkbox" role="switch" checked={config.popEnabled}
            onChange={e => setConfig({ ...config, popEnabled: e.target.checked })} />
        </label>
        {config.popEnabled && (
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2">POP3-Host (nur lokal)
              <input className={field} value={config.popHost} onChange={e => setConfig({ ...config, popHost: e.target.value })} />
            </label>
            <label>POP3-Port
              <input className={field} type="number" min={1} max={65535} value={config.popPort || ''}
                onChange={e => setConfig({ ...config, popPort: Number(e.target.value) })} />
            </label>
            <p className="col-span-3 text-ink-muted">Nur für ein separates lokales Konto. Benutzer local@localhost, Passwort local. Keine echten Zugangsdaten eingeben.</p>
          </div>
        )}
        <p className="break-all text-ink-muted">Posteingang · {status.inbox}</p>
        <p className="text-ink-muted">
          Beim Import von Anhängen wird der Mailtext einmal mitgespeichert.
          Bei aktivierter Ordnersuche wird er als eigene Quelle indexiert.
        </p>
        {config.routes.map((route, i) => {
          const w = route.workflow
          const edit = (values: Partial<Workflow>) => update(i, { ...route, workflow: { ...w, ...values } })
          return (
            <section key={i} className="space-y-2 rounded-lg border border-line p-3">
              <div className="flex items-center justify-between">
                <label htmlFor={'recipient-' + i}>Empfänger {i + 1}</label>
                <button type="button" className="text-danger" onClick={() => {
                  setNotice('')
                  setConfig({ ...config, routes: config.routes.filter((_, n) => n !== i) })
                }}>Entfernen</button>
              </div>
              <input id={'recipient-' + i} className={field} placeholder="analyse@localhost" value={route.address}
                onChange={e => update(i, { ...route, address: e.target.value.trim() })} />
              <label className="block">Zielordner im Posteingang
                <input className={field} value={w.destination} onChange={e => edit({ destination: e.target.value })} />
              </label>
              {(Object.keys(steps) as (keyof typeof steps)[]).map(key => (
                <label key={key} className="flex items-center gap-2">
                  <input type="checkbox" checked={w[key]} onChange={e => edit({ [key]: e.target.checked })} />
                  {steps[key]}
                </label>
              ))}
              <label className="block">Fester Dokumenttyp (optional, hat Vorrang)
                <input className={field} value={w.documentType} onChange={e => edit({ documentType: e.target.value })} />
              </label>
              <label className="block">Tags (mit Komma trennen)
                <input className={field} value={w.tags.join(',')} onChange={e =>
                  edit({ tags: e.target.value ? e.target.value.split(',') : [] })} />
              </label>
            </section>
          )
        })}
        <Button size="sm" onClick={() => {
          setNotice('')
          setConfig({ ...config, routes: [...config.routes, newRoute()] })
        }}>
          + Route hinzufügen
        </Button>
        <p className="text-ink-muted">Mail-Einstellungen separat übernehmen. Die Änderung gilt sofort für das Backend.</p>
        <Button size="sm" variant="primary" onClick={() => void submit(true)}>Mail-Einstellungen übernehmen</Button>
        <p role="status" className="break-words">{notice || status.error}</p>
        <div className="flex items-center justify-between">
          Letzte Eingänge
          <Button size="sm" onClick={() => void submit(false)}>Aktualisieren</Button>
        </div>
        {!status.recent.length && <p className="text-ink-muted">Noch keine Nachrichten empfangen.</p>}
        {status.recent.map(item => (
          <details key={item.id} className="break-all">
            <summary className="cursor-pointer">{item.recipient} · {item.status}</summary>
            <p className="mt-1 text-ink-muted">{new Date(item.created).toLocaleString()} · {item.folder}</p>
            {item.files.map(name => <p key={name}>{name}</p>)}
            {item.status.includes('fehlgeschlagen') &&
              <Button size="sm" onClick={() => void submit(false, item.id)}>Erneut verarbeiten</Button>}
          </details>
        ))}
      </fieldset>
    </details>
  )
}
