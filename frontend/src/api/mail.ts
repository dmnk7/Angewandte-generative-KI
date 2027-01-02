export const steps = {
  storeOriginal: 'Original als EML sichern',
  attachments: 'Anhänge speichern',
  includeBody: 'Nachricht als Nachricht.txt ablegen (auch ohne Anhang)',
  extract: 'Dokumentinformationen extrahieren',
  classify: 'Dokumenttyp erkennen',
  autoAssign: 'Nach Dokumenttyp ablegen',
  index: 'In die Ordnersuche aufnehmen',
}

export type Workflow = Record<keyof typeof steps, boolean> & {
  destination: string
  tags: string[]
  documentType: string
}

export type Route = { address: string; workflow: Workflow }
export type MailConfig = { enabled: boolean; host: string; port: number; popEnabled: boolean; popHost: string; popPort: number; routes: Route[] }
export type MailStatus = {
  config: MailConfig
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
      classify: false, autoAssign: false, index: false, destination: 'Eingang', tags: [], documentType: '',
    },
  }
}

export async function mailRequest(config?: MailConfig, retry?: string): Promise<MailStatus> {
  const response = await fetch('/api/mail' + (retry ? '/' + retry + '/retry' : ''), {
    method: config ? 'PUT' : retry ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: config && JSON.stringify(config),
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
