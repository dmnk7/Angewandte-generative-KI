import type { DocKind } from '../types'

const kinds: DocKind[] = ['PDF', 'TXT', 'DOCX', 'ODT', 'XLSX', 'ODS', 'MD', 'CSV', 'EML']
export const uploadFormats = kinds.map((kind) => '.' + kind.toLowerCase()).join(',')

export function uploadKind(name: string): DocKind {
  return kinds.find((kind) => name.toUpperCase().endsWith('.' + kind)) ?? 'TXT'
}
