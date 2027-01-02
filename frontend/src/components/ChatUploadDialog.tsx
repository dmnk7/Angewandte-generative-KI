import { useEffect, useRef, useState } from 'react'
import { getIndexStatus } from '../api/backend'
import { Button } from './ui/Button'

interface Props {
  file: File
  onCancel: () => void
  onConfirm: (folder?: string) => void
}

export function ChatUploadDialog({ file, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [folder, setFolder] = useState('')
  const [hint, setHint] = useState('Dokumentordner wird geprüft …')
  const [save, setSave] = useState(false)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    const controller = new AbortController()
    getIndexStatus(controller.signal).then(({ folders }) => {
      if (controller.signal.aborted) return
      setFolder(folders[0] ?? '')
      setHint('Zum Speichern zuerst einen Dokumentordner indexieren.')
    }).catch(() => {
      if (!controller.signal.aborted) setHint('Dokumentordner nicht erreichbar.')
    })
    return () => { controller.abort(); element.close() }
  }, [])

  return <dialog ref={dialog} onCancel={onCancel} aria-labelledby="upload-title"
    className="m-auto w-[min(92vw,26rem)] space-y-4 rounded-xl border border-line bg-surface p-5 text-sm text-ink shadow-xl backdrop:bg-black/40">
    <div>
      <h2 id="upload-title" className="font-semibold">Datei an den Chat anhängen</h2>
      <p className="mt-1 break-all text-ink-muted">{file.name}</p>
    </div>
    <div>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={save} disabled={!folder}
          onChange={event => setSave(event.target.checked)} />
        Auch im Dokumentordner speichern
      </label>
      <p className="mt-1 break-all pl-5 text-xs text-ink-muted">{folder || hint}</p>
      <p className="mt-2 pl-5 text-xs text-ink-muted">
        {save ? 'Die Datei bleibt nach dem Chat erhalten und wird bei aktiver Automatik eingeordnet.'
          : 'Nur für diese Sitzung. Die Datei wird nicht im Dokumentordner gespeichert.'}
      </p>
    </div>
    <div className="flex justify-end gap-2">
      <Button onClick={onCancel}>Abbrechen</Button>
      <Button variant="primary" onClick={() => onConfirm(save ? folder : undefined)}>
        {save ? 'Anhängen und speichern' : 'Nur anhängen'}
      </Button>
    </div>
  </dialog>
}
