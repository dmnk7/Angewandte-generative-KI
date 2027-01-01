import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

interface PdfPageProps {
  url: string
  page: number
  zoom: number
  onPageCount: (count: number) => void
}

/** Zeichnet eine Originalseite. Bei Zoom 1 füllt sie die Breite des Panels. */
export function PdfPage({ url, page, zoom, onPageCount }: PdfPageProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [width, setWidth] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPdf(null)
    setError(null)
    let active = true
    const task = getDocument({ url, isEvalSupported: false })
    task.promise.then(
      (loaded) => {
        if (active) {
          setPdf(loaded)
          onPageCount(loaded.numPages)
        }
      },
      () => {
        if (active) {
          setError('Das PDF konnte nicht geladen werden. Wurde die Datei verschoben, hilft ein erneutes Indexieren.')
        }
      },
    )
    return () => {
      active = false
      void task.destroy()
    }
  }, [url, onPageCount])

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) {
      return
    }
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!pdf || !width || page > pdf.numPages) {
      return
    }
    let active = true
    let task: RenderTask | null = null

    void (async () => {
      try {
        const source = await pdf.getPage(page)
        if (!active) {
          return
        }
        const cssWidth = width * zoom
        const density = window.devicePixelRatio || 1
        const viewport = source.getViewport({
          scale: (cssWidth * density) / source.getViewport({ scale: 1 }).width,
        })
        // Erst unsichtbar zeichnen, sonst flackert die Seite beim Ziehen der Panelbreite.
        const buffer = window.document.createElement('canvas')
        buffer.width = Math.round(viewport.width)
        buffer.height = Math.round(viewport.height)
        task = source.render({ canvasContext: buffer.getContext('2d')!, viewport })
        await task.promise
        const canvas = canvasRef.current
        if (!active || !canvas) {
          return
        }
        canvas.width = buffer.width
        canvas.height = buffer.height
        canvas.style.width = `${cssWidth}px`
        canvas.getContext('2d')!.drawImage(buffer, 0, 0)
        setError(null)
      } catch {
        if (active) {
          setError('Diese Seite konnte nicht dargestellt werden.')
        }
      }
    })()

    return () => {
      active = false
      task?.cancel()
    }
  }, [pdf, page, width, zoom])

  return (
    <div ref={frameRef} className="w-full">
      {error ? (
        <p className="mt-8 rounded-xl border border-warn/30 bg-warn/10 p-3 text-[11.5px] leading-relaxed text-warn">
          {error}
        </p>
      ) : null}
      {!pdf && !error ? <p className="mt-8 text-center text-[11.5px] text-ink-faint">PDF wird geladen …</p> : null}
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Seite ${page} des Originaldokuments`}
        className={pdf && !error ? 'block max-w-none bg-white shadow-[0_1px_4px_rgba(0,0,0,0.3)]' : 'hidden'}
      />
    </div>
  )
}
