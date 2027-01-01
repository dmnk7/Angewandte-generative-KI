import type { ReactNode } from 'react'
import type { SourceRef } from '../types'
import { cn } from '../lib/utils'

interface RichTextProps {
  text: string
  sources: SourceRef[]
  activeMarker: number | null
  onSelectSource: (source: SourceRef) => void
}

const CITATION_PATTERN = /(\[\d+\]|\*\*[^*]+\*\*)/g

export function RichText({ text, sources, activeMarker, onSelectSource }: RichTextProps) {
  // Auch bei Sammelzitaten wie [1, 3] soll jede Quelle einzeln anklickbar sein.
  const blocks = toBlocks(sources.length
    ? text.replace(/\[\d+(?:\s*,\s*\d+)+\]/g, (group) => group.replace(/\s*,\s*/g, ']['))
    : text)

  return (
    <div className="space-y-2.5 text-[13.5px] leading-relaxed text-ink/90">
      {blocks.map((block, blockIndex) =>
        block.type === 'list' ? (
          <ul key={blockIndex} className="space-y-1.5 pl-0">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent" />
                <span>
                  {renderInline(item, sources, activeMarker, onSelectSource)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p key={blockIndex}>{renderInline(block.text, sources, activeMarker, onSelectSource)}</p>
        ),
      )}
    </div>
  )
}

type Block = { type: 'paragraph'; text: string } | { type: 'list'; items: string[] }

function toBlocks(text: string): Block[] {
  const lines = text.split('\n')
  const blocks: Block[] = []
  let list: string[] | null = null

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (line.startsWith('- ')) {
      if (!list) {
        list = []
        blocks.push({ type: 'list', items: list })
      }
      list.push(line.slice(2))
      continue
    }

    list = null
    if (line.length > 0) {
      blocks.push({ type: 'paragraph', text: line })
    }
  }

  return blocks
}

function renderInline(
  text: string,
  sources: SourceRef[],
  activeMarker: number | null,
  onSelectSource: (source: SourceRef) => void,
): ReactNode[] {
  const parts = text.split(CITATION_PATTERN)

  return parts.map((part, index) => {
    const citation = /^\[(\d+)\]$/.exec(part)
    if (citation) {
      const marker = Number(citation[1])
      const source = sources.find((entry) => String(entry.marker) === citation[1])
      if (!source) {
        return <span key={index}>{part}</span>
      }
      return (
        <button
          key={index}
          type="button"
          onClick={() => onSelectSource(source)}
          title={`Quelle ${marker}: ${source.locator}`}
          className={cn(
            'mx-0.5 inline-flex h-[17px] min-w-[17px] translate-y-[1px] items-center justify-center rounded-[5px] border px-1 align-middle text-[10.5px] font-semibold transition-colors',
            activeMarker === marker
              ? 'border-accent bg-accent text-accent-ink'
              : 'border-accent/30 bg-accent-soft text-accent hover:border-accent hover:bg-accent hover:text-accent-ink',
          )}
        >
          {marker}
        </button>
      )
    }

    const bold = /^\*\*([^*]+)\*\*$/.exec(part)
    if (bold) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {renderInline(bold[1], sources, activeMarker, onSelectSource)}
        </strong>
      )
    }

    return <span key={index}>{part}</span>
  })
}
