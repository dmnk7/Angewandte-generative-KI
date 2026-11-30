import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

/**
 * Faengt Renderfehler ab, damit ein Fehler in einer Komponente nicht die
 * gesamte Oberflaeche auf eine leere Flaeche reduziert.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Renderfehler in der Oberfläche:', error, info)
  }

  render() {
    const { error } = this.state

    if (!error) {
      return this.props.children
    }

    return (
      <div className="flex h-full items-start justify-center bg-canvas p-8">
        <div className="w-full max-w-2xl border border-danger/40 bg-surface p-5">
          <h1 className="text-[15px] font-semibold text-ink">Die Oberfläche konnte nicht gerendert werden</h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">
            Diese Meldung ersetzt die leere Seite. Der vollständige Fehler steht in der Browser-Konsole.
          </p>
          <pre className="mt-3 overflow-x-auto border border-line bg-raised p-3 font-mono text-[11.5px] leading-relaxed text-danger">
            {error.name}: {error.message}
          </pre>
          {error.name === 'ReferenceError' ? (
            <p className="mt-2 text-[11.5px] leading-relaxed text-ink-muted">
              Ein ReferenceError kommt fast immer von einem veralteten Dev-Server. Beende den laufenden Prozess und
              starte ihn neu, statt die Seite nur neu zu laden.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 h-8 border border-line-strong bg-raised px-3 text-[12.5px] font-medium text-ink hover:border-ink-muted"
          >
            Seite neu laden
          </button>
        </div>
      </div>
    )
  }
}
