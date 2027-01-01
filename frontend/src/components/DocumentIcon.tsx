import { FileCode, FileSpreadsheet, FileText, FileType, Mail } from 'lucide-react'
import type { DocKind } from '../types'
import { cn } from '../lib/utils'

const KIND_MAP: Record<DocKind, { Icon: typeof FileText; label: string }> = {
  PDF: { Icon: FileText, label: 'PDF' },
  ODT: { Icon: FileType, label: 'Writer' },
  DOCX: { Icon: FileType, label: 'Word' },
  ODS: { Icon: FileSpreadsheet, label: 'Calc' },
  XLSX: { Icon: FileSpreadsheet, label: 'Tabelle' },
  CSV: { Icon: FileSpreadsheet, label: 'CSV' },
  MD: { Icon: FileCode, label: 'Markdown' },
  TXT: { Icon: FileText, label: 'Text' },
  EML: { Icon: Mail, label: 'E-Mail' },
}

interface DocumentIconProps {
  kind: DocKind
  size?: number
  className?: string
}

export function DocumentIcon({ kind, size = 15, className }: DocumentIconProps) {
  const { Icon } = KIND_MAP[kind]
  return <Icon size={size} strokeWidth={1.7} className={cn('shrink-0 text-ink-faint', className)} />
}

export function kindLabel(kind: DocKind): string {
  return KIND_MAP[kind].label
}
