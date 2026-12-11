import { useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { AppHeader } from './components/AppHeader'
import { ChatPanel } from './components/ChatPanel'
import { DocumentsPanel } from './components/DocumentsPanel'
import type { PanelTab } from './components/DocumentsPanel'
import { SettingsDialog } from './components/SettingsDialog'
import { StructureView } from './components/StructureView'
import { ToastProvider, useToast } from './components/ui/ToastProvider'
import {
  applySuggestion,
  askAssistant,
  dismissSuggestion,
  indexDocument,
  reindexAll,
  requestSortSuggestions,
} from './api/assistant'
import { createStarterMessages, DOCUMENTS, MODEL_OPTIONS } from './mock/data'
import type { CommandId } from './lib/commands'
import { pickDirectory } from './lib/pickDirectory'
import { createId, sleep } from './lib/utils'
import type {
  AssistantSettings,
  ChatMessage,
  DocumentItem,
  SortSuggestion,
  SourceRef,
  ViewerTarget,
} from './types'

const DEFAULT_SETTINGS: AssistantSettings = {
  model: 'llama-3.1-8b',
  indexFolder: '~/Dokumente',
  extraIndexFolders: [],
  topK: 5,
  chunkSize: 800,
  temperature: 0.2,
  localOnly: true,
  inboxAddress: null,
}

export default function App() {
  return (
    <ToastProvider>
      <Workspace />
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

function Workspace() {
  const { pushToast } = useToast()

  const [documents, setDocuments] = useState<DocumentItem[]>(DOCUMENTS)
  const [suggestions, setSuggestions] = useState<SortSuggestion[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>(createStarterMessages)
  const [settings, setSettings] = useState<AssistantSettings>(DEFAULT_SETTINGS)

  const [isAsking, setIsAsking] = useState(false)
  const [isSorting, setIsSorting] = useState(false)
  const [activeTab, setActiveTab] = useState<PanelTab>('files')
  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null)
  const [activeSourceMarker, setActiveSourceMarker] = useState<number | null>(null)
  const [busySuggestionId, setBusySuggestionId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [structureOpen, setStructureOpen] = useState(false)
  const [panelWidth, setPanelWidth] = useState(392)

  const chunkCount = useMemo(
    () => documents.reduce((total, document) => total + document.chunks, 0),
    [documents],
  )

  async function handleAsk(question: string) {
    if (isAsking) {
      return
    }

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
      const result = await askAssistant(question, settings)
      const words = result.text.split(/(?<=\s)/)
      let accumulated = ''

      for (let index = 0; index < words.length; index += 2) {
        accumulated += words.slice(index, index + 2).join('')
        const partial = accumulated
        setMessages((current) =>
          current.map((message) =>
            message.id === placeholderId ? { ...message, content: partial, status: 'streaming' } : message,
          ),
        )
        await sleep(24)
      }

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
    } catch {
      setMessages((current) =>
        current.map((message) =>
          message.id === placeholderId
            ? {
                ...message,
                content:
                  'Die Anfrage ist fehlgeschlagen. Prüfe, ob das lokale Modell geladen ist, und versuche es erneut.',
                status: 'done',
              }
            : message,
        ),
      )
      pushToast({ title: 'Anfrage fehlgeschlagen', description: 'Das Modell hat nicht geantwortet.', tone: 'warn' })
    } finally {
      setIsAsking(false)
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
      createSystemMessage(
        `${found.length} Sortiervorschläge erzeugt, keine Datei wurde verändert`,
        'suggestions',
      ),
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
        return match
          ? { ...document, folder: match.targetFolder, name: match.targetName ?? document.name }
          : document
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

  async function handleReindex(folder?: string) {
    const selected = folder ?? (await pickDirectory())
    if (!selected) {
      return
    }

    applyIndexFolder(selected)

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
  }

  function handleNewConversation() {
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
      setPanelWidth(Math.min(620, Math.max(320, next)))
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
        <div className="min-w-0 flex-1">
          <ChatPanel
            messages={messages}
            documents={documents}
            isAsking={isAsking}
            indexFolder={indexLabel}
            indexTitle={indexTitle}
            model={settings.model}
            modelOptions={MODEL_OPTIONS}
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
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onIndexFolderChange={applyIndexFolders}
        onSave={(next) => {
          flushSync(() => setSettings(next))
          setSettingsOpen(false)
          pushToast({ title: 'Einstellungen gespeichert', tone: 'success' })
          void handleReindex(next.indexFolder)
        }}
      />
    </div>
  )
}
