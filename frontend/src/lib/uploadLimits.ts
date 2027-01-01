export type PdfMode = 'auto' | 'text' | 'vision'
export const defaultLimits = {
  pdfMode: 'auto' as PdfMode,
  fileMiB: 20,
  pages: 16,
  chars: 24000,
  imageMB: 20,
  pixels: 1800,
  contextTokens: 32768,
}
export type UploadLimits = typeof defaultLimits

export const fields: [Exclude<keyof UploadLimits, 'pdfMode'>, string, number, number][] = [
  ['fileMiB', 'Dateigröße (MiB)', 1, 128],
  ['pages', 'PDF-Seiten', 1, 128],
  ['chars', 'Textzeichen', 1, 500000],
  ['imageMB', 'Seitenbilder (MB Base64)', 1, 128],
  ['pixels', 'Lange Bildkante (px)', 256, 4096],
  ['contextTokens', 'Kontext (Token)', 2048, 262144],
]

export function validLimits(limits: UploadLimits) {
  return (
    ['auto', 'text', 'vision'].includes(limits.pdfMode) &&
    fields.every(([key, , min, max]) => Number.isInteger(limits[key]) && limits[key] >= min && limits[key] <= max)
  )
}

export const limitsKey = 'assistant.uploadLimits'
export function readLimits(): UploadLimits {
  try {
    const saved = JSON.parse(localStorage.getItem(limitsKey) ?? 'null')
    const merged = { ...defaultLimits, ...saved }
    return validLimits(merged) ? merged : defaultLimits
  } catch {
    return defaultLimits
  }
}
