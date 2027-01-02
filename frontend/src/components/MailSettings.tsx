import { useEffect, useRef, useState } from 'react'
import { accountPort, forgetCredential, mailRequest, testAccount, newRoute, steps } from '../api/mail'
import type { Account, MailConfig, MailStatus, Route, Workflow } from '../api/mail'
import { Button } from './ui/Button'

const field = 'mt-1 h-8 w-full rounded-md border border-line bg-surface px-2 text-ink'

function WorkflowFields({ w, edit }: { w: Workflow; edit: (changes: Partial<Workflow>) => void }) {
  return (
    <>
      <label className="block">Zielordner im Posteingang
        <input className={field} value={w.destination} onChange={e => edit({ destination: e.target.value })} />
      </label>
      {(Object.keys(steps) as (keyof typeof steps)[]).map(key => (
        <label key={key} className="flex items-center gap-2">
          <input type="checkbox" checked={w[key]} disabled={w.organise && (key === 'attachments' || key === 'index')}
            onChange={e => edit(key === 'organise' && e.target.checked
              ? { organise: true, attachments: true, index: true }
              : { [key]: e.target.checked })} />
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
    </>
  )
}

const stateLabel = {
  starting: 'Wird gestartet', connecting: 'Verbindungsaufbau', syncing: 'Synchronisierung läuft',
  ok: 'Synchronisiert', error: 'Abgleich fehlgeschlagen',
}

export function MailSettings() {
  const [status, setStatus] = useState<MailStatus>()
  const [config, setConfig] = useState<MailConfig>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const password = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open || busy || !status?.sync) return
    let active = true
    const timer = window.setInterval(() => {
      mailRequest().then(data => { if (active) setStatus(data) })
        .catch(() => { if (active) setNotice('Mail-Status nicht erreichbar.') })
    }, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [open, busy, !!status?.sync])

  useEffect(() => {
    let active = true
    mailRequest().then(data => {
      if (!active) return
      setStatus(data)
      setConfig(data.config)
    }).catch(() => { if (active) setNotice('Mail-Einstellungen nicht erreichbar.') })
    return () => { active = false }
  }, [])

  async function submit(save: boolean, retry?: string, action?: 'test' | 'forget') {
    if (!config) return
    setBusy(true)
    setNotice('')
    try {
      const secret = password.current?.value
      if (action === 'test') {
        await testAccount(config, secret)
        setNotice('Verbindung und Anmeldung erfolgreich. Keine Nachrichten importiert.')
        return
      }
      const data = action === 'forget' ? await forgetCredential() :
        await mailRequest(save ? config : undefined, retry, save ? secret : undefined)
      setStatus(data)
      if (save || action === 'forget') {
        if (password.current) password.current.value = ''
        setConfig(data.config)
        setNotice(action === 'forget' ? 'Zugangsdaten entfernt.' : 'Mail-Einstellungen übernommen.')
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

  const account = config.account
  const editAccount = (changes: Partial<Account>) => {
    setConfig({ ...config, account: { ...account, ...changes } })
  }
  const external = config.handlingEnabled && config.mode === 'external'
  const sync = status.sync

  return (
    <details onToggle={event => setOpen(event.currentTarget.open)} className="rounded-xl border border-line bg-canvas p-3 text-xs text-ink">
      <summary className="cursor-pointer font-medium">
        E-Mail-Verarbeitung · {status.error ? 'Fehler' : !status.config.handlingEnabled ? 'aus'
          : sync ? stateLabel[sync.state] : status.running ? 'SMTP aktiv' : 'SMTP aus'}
        {status.popRunning && ' · POP3 aktiv'}
      </summary>
      <fieldset onChange={() => setNotice('')} disabled={busy} className="mt-3 min-w-0 space-y-3">
        <label className="flex items-center justify-between">
          E-Mail-Verarbeitung aktivieren
          <input type="checkbox" role="switch" checked={config.handlingEnabled}
            onChange={e => setConfig({ ...config, handlingEnabled: e.target.checked })} />
        </label>
        {config.handlingEnabled && (
          <label className="block">Betriebsart
            <select className={field} value={config.mode} onChange={e => setConfig({ ...config, mode: e.target.value as MailConfig['mode'] })}>
              <option value="local">Lokaler Mailserver</option>
              <option value="external">Externes E-Mail-Konto</option>
            </select>
          </label>
        )}
        {external && (
          <section className="space-y-2">
            <p className="text-ink-muted">Beim ersten Abgleich werden auch bestehende Nachrichten abgerufen, bis zu 25 je Durchlauf. Ein eigenes Importpostfach wird empfohlen.</p>
            <div className="grid grid-cols-2 gap-2">
              <label>Protokoll
                <select className={field} value={account.protocol} onChange={e => {
                  const protocol = e.target.value as Account['protocol']
                  editAccount({ protocol, port: accountPort(protocol, account.tls) })
                }}>
                  <option value="imap">IMAP</option><option value="pop3">POP3</option>
                </select>
              </label>
              <label>Verschlüsselung
                <select className={field} value={account.tls} onChange={e => {
                  const tls = e.target.value as Account['tls']
                  editAccount({ tls, port: accountPort(account.protocol, tls) })
                }}>
                  <option value="implicit">TLS</option><option value="starttls">STARTTLS / STLS</option>
                </select>
              </label>
              <label>Server
                <input className={field} value={account.host} onChange={e => editAccount({ host: e.target.value })} />
              </label>
              <label>Server-Port
                <input type="number" min={1} max={65535} className={field} value={account.port || ''}
                  onChange={e => editAccount({ port: Number(e.target.value) })} />
              </label>
              {account.protocol === 'imap' && <label>IMAP-Ordner
                <input className={field} value={account.folder} onChange={e => editAccount({ folder: e.target.value })} />
              </label>}
              <label>Intervall (Sekunden)
                <input type="number" min={30} max={86400} className={field} value={account.interval || ''}
                  onChange={e => editAccount({ interval: Number(e.target.value) })} />
              </label>
            </div>
            {account.protocol === 'pop3' && <p className="text-ink-muted">POP3 benötigt UIDL. Der Anbieter bestimmt, ob ein Abruf den Lesestatus beeinflusst. Für garantierten Lesezugriff IMAP wählen.</p>}
            <label className="block">Anmeldung
              <select className={field} value={account.auth} onChange={e => editAccount({ auth: e.target.value as Account['auth'] })}>
                <option value="password">Passwort / App-Passwort</option><option value="xoauth2">XOAUTH2-Zugriffstoken</option>
              </select>
            </label>
            <label className="block">Benutzername
              <input className={field} autoComplete="off" value={account.username} onChange={e => editAccount({ username: e.target.value })} />
            </label>
            <label className="block">{account.auth === 'password' ? 'Passwort' : 'Zugriffstoken'}
              <input className={field} ref={password} type="password" autoComplete="new-password"
                placeholder={status.hasCredential ? 'Gespeichert · zum Ändern neu eingeben' : 'Im Systemschlüsselbund speichern'} />
            </label>
            {!status.secureStore && <p role="alert" className="text-danger">Kein sicherer Systemschlüsselbund verfügbar. Automatischer Abruf deaktiviert.</p>}
            <Button size="sm" onClick={() => void submit(false, undefined, 'test')}>Verbindung testen</Button>
            {sync && <div className="rounded-lg border border-line p-2 leading-5" role="status">
              <p>{stateLabel[sync.state]} {sync.error}</p>
              <p>Letzter Versuch · {sync.lastAttempt ? new Date(sync.lastAttempt).toLocaleString() : '–'}</p>
              <p>Letzter Erfolg · {sync.lastSuccess ? new Date(sync.lastSuccess).toLocaleString() : '–'}</p>
              <p>Seit Start · {sync.imported} übernommen · {sync.skipped} übersprungen · {sync.pending} ausstehend</p>
            </div>}
            <h4 className="pt-2 font-medium">Workflow für das gesamte Postfach</h4>
            <WorkflowFields w={account.workflow} edit={changes => editAccount({ workflow: { ...account.workflow, ...changes } })} />
          </section>
        )}
        {status.hasCredential && <Button size="sm" variant="danger" onClick={() => {
          if (window.confirm('Gespeicherte Zugangsdaten entfernen und den externen Abruf beenden?')) {
            void submit(false, undefined, 'forget')
          }
        }}>Zugangsdaten entfernen</Button>}
        {config.handlingEnabled && config.mode === 'local' && <>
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
              <WorkflowFields w={w} edit={edit} />
            </section>
          )
        })}
        <Button size="sm" onClick={() => {
          setNotice('')
          setConfig({ ...config, routes: [...config.routes, newRoute()] })
        }}>
          + Route hinzufügen
        </Button>
        </>}
        {external && <p className="break-all text-ink-muted">Posteingang · {status.inbox}. Der Mailtext wird mit den Anhängen gespeichert.</p>}
        <p className="text-ink-muted">Mail-Einstellungen separat übernehmen. Die Änderung gilt sofort für das Backend.</p>
        <Button size="sm" variant="primary" disabled={external && !status.secureStore} onClick={() => void submit(true)}>Mail-Einstellungen übernehmen</Button>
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
