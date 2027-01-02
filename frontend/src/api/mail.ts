export const steps = {
  storeOriginal: 'Original als EML sichern',
  attachments: 'Anhänge speichern',
  includeBody: 'Nachricht als Nachricht.txt ablegen (auch ohne Anhang)',
  extract: 'Dokumentinformationen extrahieren',
  classify: 'Dokumenttyp erkennen',
  autoAssign: 'Nach Dokumenttyp ablegen',
  organise: 'Anhänge bei aktiver Automatik nach Thema ablegen',
  index: 'In die Ordnersuche aufnehmen',
}

export type Workflow = Record<keyof typeof steps, boolean> & {
  destination: string
  tags: string[]
  documentType: string
}

export type Route = { address: string; workflow: Workflow }
export type Account = {
  protocol: 'imap' | 'pop3'
  host: string
  port: number
  tls: 'implicit' | 'starttls'
  auth: 'password' | 'xoauth2'
  username: string
  interval: number
  folder: string
  workflow: Workflow
}

export type MailConfig = {
  handlingEnabled: boolean
  mode: 'local' | 'external'
  account: Account
  enabled: boolean
  host: string
  port: number
  popEnabled: boolean
  popHost: string
  popPort: number
  routes: Route[]
}

export type MailStatus = {
  config: MailConfig
  secureStore: boolean
  hasCredential: boolean
  sync?: {
    state: 'starting' | 'connecting' | 'syncing' | 'ok' | 'error'
    error?: string | null
    lastSuccess: string | null
    lastAttempt: string | null
    imported: number
    skipped: number
    pending: number
  }
  running: boolean
  popRunning: boolean
  error?: string
  inbox: string
  recent: { id: string; folder: string; created: string; recipient: string; files: string[]; status: string }[]
}

export function newRoute(): Route {
  return {
    address: '',
    workflow: {
      storeOriginal: false, attachments: true, includeBody: false, extract: false,
      classify: false, autoAssign: false, organise: false, index: false, destination: 'Eingang', tags: [], documentType: '',
    },
  }
}

export function accountPort(protocol: Account['protocol'], tls: Account['tls']) {
  if (protocol === 'imap') return tls === 'implicit' ? 993 : 143
  return tls === 'implicit' ? 995 : 110
}

async function send<T>(path: string, method: string, config?: MailConfig, password?: string): Promise<T> {
  const response = await fetch('/api/mail' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: config && JSON.stringify(password ? { ...config, password } : config),
    cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) {
    const error = result.detail
    throw new Error(Array.isArray(error)
      ? error.map(i => i.loc.slice(1).join('.') + ' – ' + i.msg).join(' · ')
      : error || 'Mail-Einstellungen nicht verfügbar.')
  }
  return result
}

export function mailRequest(config?: MailConfig, retry?: string, password?: string) {
  return send<MailStatus>(retry ? '/' + retry + '/retry' : '', config ? 'PUT' : retry ? 'POST' : 'GET', config, password)
}

export function testAccount(config: MailConfig, password?: string) {
  return send<{ ok: boolean }>('/test', 'POST', config, password)
}

export function forgetCredential() {
  return send<MailStatus>('/credential', 'DELETE')
}
