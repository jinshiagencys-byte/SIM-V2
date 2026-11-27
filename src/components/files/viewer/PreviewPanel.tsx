import { memo, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Maximize2,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { marked } from 'marked'
import { cn, resolvePreviewType } from '@/src/utils/file-utils'

export function ZoomablePreview({
  children,
  checkerboard = false,
}: {
  children: React.ReactNode
  checkerboard?: boolean
}) {
  const [zoom, setZoom] = useState(1)

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--surface-1)]'>
      <div className='absolute top-3 right-4 z-10 flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-1 shadow-[var(--shadow-subtle)]'>
        <button
          type='button'
          aria-label='Zoom out'
          onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
          className='flex size-7 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
        >
          <ZoomOut className='size-[14px]' />
        </button>
        <span className='min-w-[44px] text-center font-mono text-xs text-[var(--text-secondary)] tabular-nums'>
          {Math.round(zoom * 100)}%
        </span>
        <button
          type='button'
          aria-label='Zoom in'
          onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
          className='flex size-7 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
        >
          <ZoomIn className='size-[14px]' />
        </button>
        <button
          type='button'
          aria-label='Reset zoom'
          onClick={() => setZoom(1)}
          className='flex size-7 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
        >
          <Maximize2 className='size-[13px]' />
        </button>
      </div>

      <div
        className={cn(
          'flex flex-1 items-center justify-center overflow-auto p-8',
          checkerboard &&
            'bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px]'
        )}
      >
        <div
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className='transition-transform duration-150 ease-out'
        >
          {children}
        </div>
      </div>
    </div>
  )
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let curRow: string[] = []
  let curVal = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curVal += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        curVal += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      curRow.push(curVal)
      curVal = ''
    } else if (ch === '\r' && next === '\n') {
      curRow.push(curVal)
      rows.push(curRow)
      curRow = []
      curVal = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      curRow.push(curVal)
      rows.push(curRow)
      curRow = []
      curVal = ''
    } else {
      curVal += ch
    }
  }
  if (curVal.length > 0 || curRow.length > 0) {
    curRow.push(curVal)
    rows.push(curRow)
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

export const CsvTablePreview = memo(function CsvTablePreview({ content }: { content: string }) {
  const [search, setSearch] = useState('')
  const [sortCol, setSortCol] = useState<number | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const parsed = useMemo(() => parseCsvRows(content), [content])
  const headers = parsed[0] || []
  const bodyRows = parsed.slice(1)

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? bodyRows.filter((row) => row.some((cell) => cell.toLowerCase().includes(q)))
      : bodyRows
    if (sortCol === null) return filtered
    return [...filtered].sort((a, b) => {
      const av = a[sortCol] ?? ''
      const bv = b[sortCol] ?? ''
      const an = Number(av)
      const bn = Number(bv)
      const cmp =
        !Number.isNaN(an) && !Number.isNaN(bn) && av.trim() !== '' && bv.trim() !== ''
          ? an - bn
          : av.localeCompare(bv)
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [bodyRows, search, sortCol, sortDir])

  if (headers.length === 0) {
    return (
      <div className='flex flex-1 items-center justify-center p-8 text-[var(--text-muted)] text-sm'>
        Empty CSV file
      </div>
    )
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col bg-[var(--bg)]'>
      <div className='flex items-center justify-between gap-3 border-[var(--border)] border-b px-4 py-2'>
        <div className='flex flex-1 items-center gap-1.5'>
          <Search className='size-[14px] text-[var(--text-icon)]' />
          <input
            type='text'
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder='Filter rows...'
            className='w-full max-w-[260px] bg-transparent text-[var(--text-body)] text-[13px] outline-hidden placeholder:text-[var(--text-muted)]'
          />
        </div>
        <span className='font-mono text-xs text-[var(--text-muted)] tabular-nums'>
          {filteredAndSorted.length} rows · {headers.length} columns
        </span>
      </div>

      <div className='flex-1 overflow-auto'>
        <table className='w-full border-collapse text-left text-[13px]'>
          <thead className='sticky top-0 z-10 bg-[var(--surface-3)]'>
            <tr className='border-[var(--border)] border-b'>
              <th className='w-[44px] border-[var(--border)] border-r px-3 py-2 text-right font-mono text-[11px] text-[var(--text-muted)]'>
                #
              </th>
              {headers.map((header, idx) => {
                const isSorted = sortCol === idx
                return (
                  <th
                    key={`${header}-${idx}`}
                    onClick={() => {
                      if (isSorted) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
                      else {
                        setSortCol(idx)
                        setSortDir('asc')
                      }
                    }}
                    className='cursor-pointer border-[var(--border)] border-r px-3 py-2 font-medium text-[var(--text-primary)] whitespace-nowrap select-none hover:bg-[var(--surface-hover)]'
                  >
                    <span className='inline-flex items-center gap-1.5'>
                      <span>{header}</span>
                      {isSorted &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className='size-[12px] text-[var(--text-icon)]' />
                        ) : (
                          <ArrowDown className='size-[12px] text-[var(--text-icon)]' />
                        ))}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className='divide-y divide-[var(--border)]/60'>
            {filteredAndSorted.map((row, rIdx) => (
              <tr key={rIdx} className='hover:bg-[var(--surface-hover)]'>
                <td className='border-[var(--border)]/60 border-r px-3 py-1.5 text-right font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
                  {rIdx + 1}
                </td>
                {headers.map((_, cIdx) => {
                  const val = row[cIdx] ?? ''
                  const isNumeric = val.trim() !== '' && !Number.isNaN(Number(val))
                  return (
                    <td
                      key={cIdx}
                      className={cn(
                        'border-[var(--border)]/60 border-r px-3 py-1.5 text-[var(--text-body)] whitespace-nowrap',
                        isNumeric && 'font-mono tabular-nums text-[12.5px]'
                      )}
                    >
                      {val}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
})

interface MermaidNode {
  id: string
  label: string
  shape: 'rect' | 'diamond' | 'round'
}

interface MermaidEdge {
  from: string
  to: string
  label?: string
}

function parseSimpleMermaid(source: string): {
  direction: 'LR' | 'TD'
  nodes: MermaidNode[]
  edges: MermaidEdge[]
} {
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'))
  const header = lines[0] || ''
  const direction: 'LR' | 'TD' = /\bLR\b|\bRL\b/i.test(header) ? 'LR' : 'TD'
  const nodesMap = new Map<string, MermaidNode>()
  const edges: MermaidEdge[] = []

  const parseToken = (raw: string): MermaidNode => {
    const trimmed = raw.trim()
    const diamond = trimmed.match(/^([A-Za-z0-9_-]+)\s*\{([^}]+)\}$/)
    if (diamond) return { id: diamond[1], label: diamond[2].trim(), shape: 'diamond' }
    const round = trimmed.match(/^([A-Za-z0-9_-]+)\s*\(([^)]+)\)$/)
    if (round) return { id: round[1], label: round[2].trim(), shape: 'round' }
    const rect = trimmed.match(/^([A-Za-z0-9_-]+)\s*\[([^\]]+)\]$/)
    if (rect) return { id: rect[1], label: rect[2].trim(), shape: 'rect' }
    const idOnly = trimmed.replace(/[^A-Za-z0-9_-]/g, '') || trimmed
    return { id: idOnly, label: idOnly, shape: 'rect' }
  }

  for (const line of lines.slice(1)) {
    const arrowMatch = line.match(/^(.+?)\s*--?>\s*(?:\|([^|]+)\|\s*)?(.+)$/)
    if (arrowMatch) {
      const fromNode = parseToken(arrowMatch[1])
      const toNode = parseToken(arrowMatch[3])
      if (!nodesMap.has(fromNode.id) || fromNode.label !== fromNode.id) {
        nodesMap.set(fromNode.id, fromNode)
      }
      if (!nodesMap.has(toNode.id) || toNode.label !== toNode.id) {
        nodesMap.set(toNode.id, toNode)
      }
      edges.push({
        from: fromNode.id,
        to: toNode.id,
        label: arrowMatch[2]?.trim(),
      })
    }
  }

  return { direction, nodes: Array.from(nodesMap.values()), edges }
}

function MermaidDiagramPreview({ content }: { content: string }) {
  const { direction, nodes, edges } = useMemo(() => parseSimpleMermaid(content), [content])

  if (nodes.length === 0) {
    return (
      <div className='flex flex-1 items-center justify-center p-8'>
        <pre className='max-w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-4 font-mono text-xs text-[var(--code-foreground)]'>
          {content}
        </pre>
      </div>
    )
  }

  // Topological layering
  const levels = new Map<string, number>()
  for (const n of nodes) levels.set(n.id, 0)
  for (let pass = 0; pass < nodes.length; pass++) {
    for (const e of edges) {
      const nextLvl = (levels.get(e.from) ?? 0) + 1
      if (nextLvl > (levels.get(e.to) ?? 0)) levels.set(e.to, nextLvl)
    }
  }

  const columns = new Map<number, MermaidNode[]>()
  for (const n of nodes) {
    const lvl = levels.get(n.id) ?? 0
    const list = columns.get(lvl) || []
    list.push(n)
    columns.set(lvl, list)
  }

  const nodeW = 164
  const nodeH = 48
  const gapX = 68
  const gapY = 34
  const pad = 40

  const pos = new Map<string, { x: number; y: number }>()
  let maxW = 0
  let maxH = 0

  const sortedLevels = Array.from(columns.keys()).sort((a, b) => a - b)
  for (const lvl of sortedLevels) {
    const group = columns.get(lvl) || []
    group.forEach((node, idx) => {
      const x = direction === 'LR' ? pad + lvl * (nodeW + gapX) : pad + idx * (nodeW + gapX)
      const y = direction === 'LR' ? pad + idx * (nodeH + gapY) : pad + lvl * (nodeH + gapY)
      pos.set(node.id, { x, y })
      maxW = Math.max(maxW, x + nodeW + pad)
      maxH = Math.max(maxH, y + nodeH + pad)
    })
  }

  return (
    <ZoomablePreview>
      <svg
        width={Math.max(420, maxW)}
        height={Math.max(240, maxH)}
        viewBox={`0 0 ${Math.max(420, maxW)} ${Math.max(240, maxH)}`}
        className='rounded-xl border border-[var(--border)] bg-[var(--surface-2)] shadow-[var(--shadow-subtle)]'
      >
        <defs>
          <marker
            id='sim-mermaid-arrow'
            markerWidth='8'
            markerHeight='8'
            refX='7'
            refY='4'
            orient='auto'
          >
            <path d='M 0 1 L 7 4 L 0 7 z' fill='var(--text-icon)' />
          </marker>
        </defs>

        {edges.map((edge, idx) => {
          const a = pos.get(edge.from)
          const b = pos.get(edge.to)
          if (!a || !b) return null
          const x1 = direction === 'LR' ? a.x + nodeW : a.x + nodeW / 2
          const y1 = direction === 'LR' ? a.y + nodeH / 2 : a.y + nodeH
          const x2 = direction === 'LR' ? b.x : b.x + nodeW / 2
          const y2 = direction === 'LR' ? b.y + nodeH / 2 : b.y
          const mx = (x1 + x2) / 2
          const my = (y1 + y2) / 2
          const d =
            direction === 'LR'
              ? `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`
              : `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`
          return (
            <g key={idx}>
              <path
                d={d}
                fill='none'
                stroke='var(--text-icon)'
                strokeWidth='1.5'
                markerEnd='url(#sim-mermaid-arrow)'
              />
              {edge.label && (
                <g transform={`translate(${mx}, ${my})`}>
                  <rect
                    x='-38'
                    y='-10'
                    width='76'
                    height='20'
                    rx='4'
                    fill='var(--surface-3)'
                    stroke='var(--border)'
                  />
                  <text
                    textAnchor='middle'
                    dominantBaseline='central'
                    fill='var(--text-secondary)'
                    fontSize='10.5'
                  >
                    {edge.label}
                  </text>
                </g>
              )}
            </g>
          )
        })}

        {nodes.map((node) => {
          const p = pos.get(node.id)
          if (!p) return null
          return (
            <g key={node.id} transform={`translate(${p.x}, ${p.y})`}>
              <rect
                width={nodeW}
                height={nodeH}
                rx={node.shape === 'diamond' ? 14 : 8}
                fill='var(--surface-3)'
                stroke={node.shape === 'diamond' ? 'var(--brand-secondary)' : 'var(--border)'}
                strokeWidth='1.5'
              />
              <text
                x={nodeW / 2}
                y={nodeH / 2}
                textAnchor='middle'
                dominantBaseline='central'
                fill='var(--text-primary)'
                fontSize='12'
                fontWeight='500'
              >
                {node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label}
              </text>
            </g>
          )
        })}
      </svg>
    </ZoomablePreview>
  )
}

export const PreviewPanel = memo(function PreviewPanel({
  content,
  mimeType,
  filename,
}: {
  content: string
  mimeType: string | null
  filename: string
}) {
  const previewType = resolvePreviewType(mimeType, filename)

  if (previewType === 'html') {
    return (
      <iframe
        title={filename}
        srcDoc={content}
        sandbox='allow-scripts'
        className='h-full w-full flex-1 border-0 bg-white'
      />
    )
  }

  if (previewType === 'csv') {
    return <CsvTablePreview content={content} />
  }

  if (previewType === 'svg') {
    return (
      <ZoomablePreview checkerboard>
        <div
          className='max-w-[90vw] [&>svg]:max-h-[75vh] [&>svg]:max-w-full'
          dangerouslySetInnerHTML={{ __html: content }}
        />
      </ZoomablePreview>
    )
  }

  if (previewType === 'mermaid') {
    return <MermaidDiagramPreview content={content} />
  }

  if (previewType === 'markdown') {
    const html = marked.parse(content, { async: false }) as string
    return (
      <div className='flex-1 overflow-auto bg-[var(--bg)]'>
        <div
          className='sim-markdown-prose mx-auto max-w-[48rem] px-8 py-6'
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    )
  }

  return null
})
