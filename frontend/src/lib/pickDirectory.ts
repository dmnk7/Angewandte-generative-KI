/** Öffnet den Ordnerdialog des Betriebssystems und liefert den echten Pfad. Abbruch liefert null. */
export async function pickDirectory(): Promise<string | null> {
  const response = await fetch('/api/pick-folder', { method: 'POST' })
  if (!response.ok) {
    return null
  }
  const data = (await response.json()) as { path: string | null }
  return data.path
}
