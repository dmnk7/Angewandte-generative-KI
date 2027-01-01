import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { AppHeader } from './components/AppHeader'
import { ChatPanel } from './components/ChatPanel'
import { DocumentsPanel } from './components/DocumentsPanel'
import type { PanelTab } from './components/DocumentsPanel'
import { SettingsDialog } from './components/SettingsDialog'
import { StructureView } from './components/StructureView'
import { ToastProvider, useToast } from './components/ui/ToastProvider'
import { applySuggestion, dismissSuggestion, indexDocument, reindexAll, requestSortSuggestions } from './api/mock'
import { askAssistant } from './api/assistant'
import { getIndexStatus, indexFolders, listDocuments, listModels } from './api/backend'
import type { ModelOption } from './components/Composer'
import { createStarterMessages, DOCUMENTS, MODEL_OPTIONS } from './mock/data'
import type { CommandId } from './lib/commands'
import { pickDirectory } from './lib/pickDirectory'
import { createId, sleep } from './lib/utils'
import type { AssistantSettings, ChatMessage, DocumentItem, SortSuggestion, SourceRef, ViewerTarget } from './types'

function readStoredFolders(): { indexFolder: string; extraIndexFolders: string[] } {
  try {
    const raw = localStorage.getItem('assistant.indexFolders')
    if (!raw) {
      return { indexFolder: 'Ordner wählen', extraIndexFolders: [] }
    }
    const parsed = JSON.parse(raw) as { indexFolder?: string; extraIndexFolders?: string[] }
    return {
      indexFolder: parsed.indexFolder || 'Ordner wählen',
      extraIndexFolders: parsed.extraIndexFolders ?? [],
    }
  } catch {
    return { indexFolder: 'Ordner wählen', extraIndexFolders: [] }
  }
}

function storeFolders(indexFolder: string, extraIndexFolders: string[]) {
  localStorage.setItem('assistant.indexFolders', JSON.stringify({ indexFolder, extraIndexFolders }))
}

const DEFAULT_SETTINGS: AssistantSettings = {
  demo: true,
  model: MODEL_OPTIONS[0].id,
  indexFolder: '~/Dokumente',
  extraIndexFolders: [],
  chunkSize: 800,
  temperature: 0.2,
  localOnly: true,
  inboxAddress: null,
}

export default function App() {
  const [demo, setDemo] = useState(() => localStorage.getItem('assistant.mode') !== 'live')
  function changeMode(next: boolean) {
    localStorage.setItem('assistant.mode', next ? 'demo' : 'live')
    setDemo(next)
  }

  return (
    <ToastProvider key={String(demo)}>
      <Workspace demo={demo} changeMode={changeMode} />
    </ToastProvider>
  )
}

function createSystemMessage(content: string, action?: ChatMessage['action']): ChatMessage {
  return {
    id: createId('msg'),
    role: 'system',
    content,
    createdAt: new Date().toISOString(),
    sources: [],
    status: 'done',
    action,
  }
}

function Workspace({ demo, changeMode }: { demo: boolean; changeMode: (demo: boolean) => void }) {
  const { pushToast } = useToast()

  const [documents, setDocuments] = useState<DocumentItem[]>(demo ? DOCUMENTS : [])
  const [suggestions, setSuggestions] = useState<SortSuggestion[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>(demo ? createStarterMessages : [])
  const [settings, setSettings] = useState<AssistantSettings>({
    ...DEFAULT_SETTINGS,
    demo,
    model: demo ? DEFAULT_SETTINGS.model : '',
    indexFolder: demo ? DEFAULT_SETTINGS.indexFolder : readStoredFolders().indexFolder,
    extraIndexFolders: demo ? [] : readStoredFolders().extraIndexFolders,
  })
  const [models, setModels] = useState<ModelOption[]>(demo ? MODEL_OPTIONS : [])
  const [modelStatus, setModelStatus] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [isIndexing, setIsIndexing] = useState(false)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [])

  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    setModelStatus('Modelle werden geladen …')
    setModels([])
    listModels(settings.localOnly, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return
        setModels(options)
        setModelStatus(options.length ? '' : 'Keine passenden Chatmodelle verfügbar.')
        setSettings((current) => ({
          ...current,
          model: options.find((item) => item.id === current.model)?.id ?? options[0]?.id ?? '',
        }))
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setModelStatus(error instanceof TypeError ? 'FastAPI nicht erreichbar.' : error.message)
        }
      })
    return () => controller.abort()
  }, [demo, settings.localOnly, refresh])

  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    Promise.all([getIndexStatus(controller.signal), listDocuments(controller.signal)])
      .then(([status, items]) => {
        if (controller.signal.aborted) return
        setDocuments(items)
        if (status.folders.length > 0) {
          setSettings((current) => ({
            ...current,
            indexFolder: status.folders[0],
            extraIndexFolders: status.folders.slice(1),
          }))
          storeFolders(status.folders[0], status.folders.slice(1))
        }
        if (status.ready) {
          setModelStatus((current) => current || `${status.documents} Dokumente indexiert`)
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setModelStatus(error instanceof TypeError ? 'FastAPI nicht erreichbar.' : error.message)
        }
      })
    return () => controller.abort()
  }, [demo, refresh])

  const [isAsking, setIsAsking] = useState(false)
  const [isSorting, setIsSorting] = useState(false)
  const [activeTab, setActiveTab] = useState<PanelTab>('files')
  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null)
  const [activeSourceMarker, setActiveSourceMarker] = useState<number | null>(null)
  const [busySuggestionId, setBusySuggestionId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [structureOpen, setStructureOpen] = useState(false)
  const [panelWidth, setPanelWidth] = useState(392)

  const chunkCount = useMemo(() => documents.reduce((total, document) => total + document.chunks, 0), [documents])

  async function handleAsk(question: string) {
    if (isAsking || isIndexing || !models.length) {
      return
    }
    if (!demo && documents.every((document) => document.status !== 'indexed')) {
      pushToast({
        title: 'Kein Ordner indexiert',
        description: 'Wähle zuerst einen Ordner, damit die Dokumente durchsucht werden können.',
        tone: 'warn',
      })
      return
    }

    const controller = new AbortController()
    pending.current = controller
    const placeholderId = createId('msg')
    const now = new Date().toISOString()

    setMessages((current) => [
      ...current,
      {
        id: createId('msg'),
        role: 'user',
        content: question,
        createdAt: now,
        sources: [],
        status: 'done',
      },
      {
        id: placeholderId,
        role: 'assistant',
        content: '',
        createdAt: now,
        sources: [],
        status: 'pending',
      },
    ])
    setIsAsking(true)

    try {
      const result = await askAssistant(question, settings, messages, controller.signal, (partial) => {
        setMessages((current) =>
          current.map((message) =>
            message.id === placeholderId ? { ...message, content: partial, status: 'streaming' } : message,
          ),
        )
      })

      setMessages((current) =>
        current.map((message) =>
          message.id === placeholderId
            ? {
                ...message,
                content: result.text,
                status: 'done',
                sources: result.sources,
                meta: { model: result.model, tokens: result.tokens, durationMs: result.durationMs },
              }
            : message,
        ),
      )
    } catch (error) {
      if (controller.signal.aborted) return
      setMessages((current) =>
        current.map((message) =>
          message.id === placeholderId
            ? {
                ...message,
                role: 'system',
                content: error instanceof Error ? error.message : 'Anfrage fehlgeschlagen.',
                status: 'done',
              }
            : message,
        ),
      )
      pushToast({ title: 'Anfrage fehlgeschlagen', description: 'Das Modell hat nicht geantwortet.', tone: 'warn' })
    } finally {
      if (!controller.signal.aborted) setIsAsking(false)
    }
  }

  function handleSelectSource(source: SourceRef) {
    setActiveSourceMarker(source.marker)
    setActiveTab('files')
    setViewerTarget({
      docId: source.docId,
      page: source.page,
      snippet: source.snippet,
      marker: source.marker,
    })
  }

  async function handleSort() {
    if (!demo) {
      pushToast({ title: 'Dokumentfunktionen sind derzeit nur im Demo-Modus verfügbar.' })
      return
    }
    if (isSorting) {
      return
    }

    setIsSorting(true)
    setActiveTab('suggestions')

    const found = await requestSortSuggestions(documents)
    setSuggestions(found)
    setIsSorting(false)

    if (found.length === 0) {
      setMessages((current) => [...current, createSystemMessage('Keine Datei braucht einen neuen Platz')])
      pushToast({ title: 'Nichts zu sortieren', description: 'Alle Dateien liegen bereits passend.' })
      return
    }

    setMessages((current) => [
      ...current,
      createSystemMessage(`${found.length} Sortiervorschläge erzeugt, keine Datei wurde verändert`, 'suggestions'),
    ])
    pushToast({
      title: `${found.length} Vorschläge erzeugt`,
      description: 'Rechts prüfen und einzeln bestätigen.',
      tone: 'success',
    })
  }

  async function handleApplySuggestion(suggestion: SortSuggestion) {
    if (busySuggestionId) {
      return
    }

    setBusySuggestionId(suggestion.id)
    await applySuggestion(suggestion)

    const moved = documents.find((document) => document.id === suggestion.docId)
    setDocuments((current) =>
      current.map((document) =>
        document.id === suggestion.docId
          ? { ...document, folder: suggestion.targetFolder, name: suggestion.targetName ?? document.name }
          : document,
      ),
    )
    setSuggestions((current) => current.filter((entry) => entry.id !== suggestion.id))
    setBusySuggestionId(null)

    pushToast({
      title: 'Datei einsortiert',
      description: `${moved?.name ?? 'Datei'} liegt jetzt in ${suggestion.targetFolder}.`,
      tone: 'success',
    })
  }

  async function handleDismissSuggestion(suggestion: SortSuggestion) {
    if (busySuggestionId) {
      return
    }

    setBusySuggestionId(suggestion.id)
    await dismissSuggestion(suggestion)
    setSuggestions((current) => current.filter((entry) => entry.id !== suggestion.id))
    setBusySuggestionId(null)

    pushToast({ title: 'Vorschlag verworfen', description: 'Die Datei bleibt, wo sie ist.' })
  }

  async function handleApplyAll() {
    if (suggestions.length === 0 || busySuggestionId) {
      return
    }

    const queue = suggestions
    setBusySuggestionId('all')
    await sleep(650)

    setDocuments((current) =>
      current.map((document) => {
        const match = queue.find((entry) => entry.docId === document.id)
        return match ? { ...document, folder: match.targetFolder, name: match.targetName ?? document.name } : document
      }),
    )
    setSuggestions([])
    setBusySuggestionId(null)

    pushToast({
      title: `${queue.length} Dateien einsortiert`,
      description: 'Alle Vorschläge wurden übernommen.',
      tone: 'success',
    })
  }

  async function handleUpload(file: File) {
    if (!demo) {
      pushToast({ title: 'Dokumentfunktionen sind derzeit nur im Demo-Modus verfügbar.' })
      return
    }
    const created = await indexDocument(file)
    setDocuments((current) => [created, ...current])
    setActiveTab('files')
    setViewerTarget(null)
    pushToast({ title: 'Datei aufgenommen', description: `${file.name} wird indexiert.` })

    window.setTimeout(() => {
      setDocuments((current) =>
        current.map((document) => (document.id === created.id ? { ...document, status: 'indexed' } : document)),
      )
      pushToast({
        title: 'Indexierung abgeschlossen',
        description: `${file.name} ist jetzt durchsuchbar.`,
        tone: 'success',
      })
    }, 2600)
  }

  function applyIndexFolders(indexFolder: string, extraIndexFolders: string[]) {
    // Nach dem nativen Ordnerdialog zeichnet React sonst oft erst beim nächsten Klick.
    flushSync(() => {
      setSettings((current) => ({ ...current, indexFolder, extraIndexFolders }))
    })
    if (!demo) {
      storeFolders(indexFolder, extraIndexFolders)
    }
  }

  function applyIndexFolder(folder: string) {
    flushSync(() => {
      setSettings((current) => ({
        ...current,
        indexFolder: folder,
        extraIndexFolders: (current.extraIndexFolders ?? []).filter((entry) => entry !== folder),
      }))
    })
  }

  async function runLiveIndex(folders: string[], chunkSize: number, localOnly: boolean) {
    setIsIndexing(true)
    setModelStatus('Dokumente werden gelesen und vektorisiert …')
    try {
      const result = await indexFolders(folders, chunkSize, localOnly)
      const items = await listDocuments(new AbortController().signal)
      setDocuments(items)
      setSettings((current) => ({
        ...current,
        indexFolder: result.folders[0] ?? current.indexFolder,
        extraIndexFolders: result.folders.slice(1),
      }))
      storeFolders(result.folders[0] ?? folders[0], result.folders.slice(1))
      setModelStatus(`${result.documents} Dokumente indexiert`)
      setMessages((current) => [
        ...current,
        createSystemMessage(
          `Index neu aufgebaut: ${result.documents} Dokumente, ${result.chunks} Abschnitte`,
        ),
      ])
      pushToast({
        title: 'Index neu aufgebaut',
        description: `${result.documents} Dokumente, ${result.chunks} Abschnitte.`,
        tone: 'success',
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Indexierung fehlgeschlagen.'
      setModelStatus(message)
      pushToast({ title: 'Indexierung fehlgeschlagen', description: message, tone: 'warn' })
    } finally {
      setIsIndexing(false)
    }
  }

  async function handleReindex(folder?: string) {
    const selected = folder ?? (await pickDirectory())
    if (!selected) {
      return
    }

    applyIndexFolder(selected)
    const extraIndexFolders = (settings.extraIndexFolders ?? []).filter((entry) => entry !== selected)
    storeFolders(selected, extraIndexFolders)

    if (demo) {
      const result = await reindexAll()
      setMessages((current) => [
        ...current,
        createSystemMessage(
          `Index neu aufgebaut für ${selected}: ${result.documents} Dokumente, ${result.chunks} Abschnitte`,
        ),
      ])
      pushToast({
        title: 'Index neu aufgebaut',
        description: `${selected} · ${result.documents} Dokumente, ${result.chunks} Abschnitte.`,
        tone: 'success',
      })
      return
    }

    await runLiveIndex([selected, ...extraIndexFolders], settings.chunkSize, settings.localOnly)
  }

  function handleNewConversation() {
    pending.current?.abort()
    setIsAsking(false)
    setMessages([])
    setActiveSourceMarker(null)
  }

  function handleCommand(id: CommandId) {
    switch (id) {
      case 'sort':
        void handleSort()
        break
      case 'reindex':
        void handleReindex()
        break
      case 'new':
        handleNewConversation()
        break
      case 'settings':
        setSettingsOpen(true)
        break
    }
  }

  function handleResizeStart(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = panelWidth
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    function move(moveEvent: PointerEvent) {
      const next = startWidth - (moveEvent.clientX - startX)
      setPanelWidth(Math.min(Math.max(620, window.innerWidth * 0.55), Math.max(320, next)))
    }

    function stop() {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }

  const extraFolders = settings.extraIndexFolders ?? []
  const indexLabel = extraFolders.length > 0 ? `${settings.indexFolder} +${extraFolders.length}` : settings.indexFolder
  const indexTitle = [settings.indexFolder, ...extraFolders].join('\n')

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      <AppHeader
        demo={demo}
        indexFolder={indexLabel}
        indexTitle={indexTitle}
        documentCount={documents.length}
        chunkCount={chunkCount}
        onOpenSettings={() => setSettingsOpen(true)}
        onNewConversation={handleNewConversation}
        structureOpen={structureOpen}
        onToggleStructure={() => setStructureOpen((open) => !open)}
      />

      {structureOpen ? (
        <StructureView
          indexFolder={settings.indexFolder}
          documents={documents}
          onClose={() => setStructureOpen(false)}
          onOpenDocument={(document) => {
            setStructureOpen(false)
            setActiveTab('files')
            setViewerTarget({ docId: document.id, page: document.pageText[0]?.number ?? 1 })
            setActiveSourceMarker(null)
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {!demo && (
              <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-2 text-xs text-ink-muted">
                <span role="status">
                  {isIndexing ? 'Dokumente werden gelesen und vektorisiert …' : modelStatus || 'Ollama · RAG bereit'}
                </span>
                <button className="text-accent" onClick={() => setRefresh(refresh + 1)}>
                  Modelle aktualisieren
                </button>
              </div>
            )}
            <ChatPanel
              demo={demo}
              messages={messages}
              documents={documents}
              isAsking={isAsking || isIndexing}
              indexFolder={indexLabel}
              indexTitle={indexTitle}
              model={models.length ? settings.model : ''}
              modelOptions={models}
              onModelChange={(model) => setSettings((current) => ({ ...current, model }))}
              activeSourceMarker={activeSourceMarker}
              onAsk={handleAsk}
              onPickIndexFolder={() => void handleReindex()}
              onSelectSource={handleSelectSource}
              onUpload={handleUpload}
              onCommand={handleCommand}
              onOpenSuggestions={() => setActiveTab('suggestions')}
            />
          </div>

          <div
            onPointerDown={handleResizeStart}
            role="separator"
            aria-orientation="vertical"
            className="hidden w-1 shrink-0 cursor-col-resize transition-colors hover:bg-accent/40 md:block"
          />

          <div className="hidden shrink-0 md:block" style={{ width: panelWidth }}>
            <DocumentsPanel
              documents={documents}
              suggestions={suggestions}
              activeTab={activeTab}
              viewer={viewerTarget}
              busySuggestionId={busySuggestionId}
              isSorting={isSorting}
              allowUpload={demo}
              onTabChange={setActiveTab}
              onOpenDocument={(target) => {
                setActiveTab('files')
                setViewerTarget(target)
                setActiveSourceMarker(target.marker ?? null)
              }}
              onCloseDocument={() => setViewerTarget(null)}
              onApplySuggestion={handleApplySuggestion}
              onDismissSuggestion={handleDismissSuggestion}
              onApplyAll={handleApplyAll}
              onUpload={handleUpload}
              onToast={(title, description) => pushToast({ title, description })}
            />
          </div>
        </div>
      )}

      <SettingsDialog
        models={models}
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onIndexFolderChange={applyIndexFolders}
        onSave={(next) => {
          if (next.demo !== demo) {
            changeMode(next.demo)
            return
          }
          flushSync(() => setSettings(next))
          setSettingsOpen(false)
          pushToast({ title: 'Einstellungen gespeichert', tone: 'success' })
          if (demo) {
            void handleReindex(next.indexFolder)
            return
          }
          storeFolders(next.indexFolder, next.extraIndexFolders ?? [])
          const folders = [next.indexFolder, ...(next.extraIndexFolders ?? [])].filter(
            (folder) => folder && folder !== 'Ordner wählen',
          )
          if (folders.length > 0) {
            void runLiveIndex(folders, next.chunkSize, next.localOnly)
          }
        }}
      />
    </div>
  )
}
