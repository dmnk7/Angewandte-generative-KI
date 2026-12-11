import { Plus, RefreshCw, Settings2, Shuffle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type CommandId = 'sort' | 'reindex' | 'new' | 'settings'

export interface SlashCommand {
  id: CommandId
  label: string
  description: string
  icon: LucideIcon
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'sort',
    label: '/sortieren',
    description: 'Dateien prüfen und Sortiervorschläge erzeugen',
    icon: Shuffle,
  },
  {
    id: 'reindex',
    label: '/indexieren',
    description: 'Ordner wählen und Index neu aufbauen',
    icon: RefreshCw,
  },
  {
    id: 'new',
    label: '/neu',
    description: 'Neue Unterhaltung starten',
    icon: Plus,
  },
  {
    id: 'settings',
    label: '/einstellungen',
    description: 'Modell und Index konfigurieren',
    icon: Settings2,
  },
]

export function filterCommands(query: string): SlashCommand[] {
  const normalized = query.trim().toLowerCase()
  if (normalized.length === 0) {
    return SLASH_COMMANDS
  }
  return SLASH_COMMANDS.filter(
    (command) =>
      command.label.slice(1).includes(normalized) || command.description.toLowerCase().includes(normalized),
  )
}
