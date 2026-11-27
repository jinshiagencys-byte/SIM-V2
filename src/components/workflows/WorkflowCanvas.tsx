import {
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  AlertCircle,
  Check,
  Copy,
  LayoutGrid,
  Maximize2,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  BLOCK_BY_TYPE,
  getNodeSummaryText,
  getOutputHandlesForNode,
} from '@/src/components/workflows/block-catalog'
import type { BlockType, ExecutionSpan, WorkflowEdge, WorkflowNode } from '@/src/types/sim'
import { cn } from '@/src/utils/file-utils'

const NODE_WIDTH = 248

function estimateNodeHeight(node: WorkflowNode): number {
  const handles = getOutputHandlesForNode(node)
  const base = 92
  if (handles.length <= 1) return base
  return base + (handles.length - 1) * 24 + 8
}

function getHandleOffsetY(node: WorkflowNode, handleId: string): number {
  const handles = getOutputHandlesForNode(node)
  if (handles.length <= 1) return 44
  const idx = Math.max(0, handles.findIndex((h) => h.id === handleId))
  return 74 + idx * 24
}

interface WorkflowCanvasProps {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  selectedNodeId: string | null
  running: boolean
  lastSpansByBlockId: Map<string, ExecutionSpan>
  onSelectNode: (nodeId: string | null) => void
  onChangeGraph: (nodes: WorkflowNode[], edges: WorkflowEdge[]) => void
  onDuplicateNode: (nodeId: string) => void
  onDeleteNode: (nodeId: string) => void
  onDropBlockType: (type: BlockType, position: { x: number; y: number }) => void
}

export function WorkflowCanvas({
  nodes,
  edges,
  selectedNodeId,
  running,
  lastSpansByBlockId,
  onSelectNode,
  onChangeGraph,
  onDuplicateNode,
  onDeleteNode,
  onDropBlockType,
}: WorkflowCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [pan, setPan] = useState({ x: 40, y: 40 })
  const [zoom, setZoom] = useState(0.95)
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null)
  const [dragOverCanvas, setDragOverCanvas] = useState(false)

  // Panning state
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  )

  // Node dragging state
  const nodeDragRef = useRef<{
    nodeId: string
    startMouseX: number
    startMouseY: number
    origX: number
    origY: number
  } | null>(null)

  // Edge connection dragging state
  const [connecting, setConnecting] = useState<{
    sourceId: string
    sourceHandle: string
    startX: number
    startY: number
    currX: number
    currY: number
  } | null>(null)

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return { x: 100, y: 100 }
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      }
    },
    [pan, zoom]
  )

  const handleCanvasMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    onSelectNode(null)
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    }
  }

  const handleNodeMouseDown = (e: ReactMouseEvent, node: WorkflowNode) => {
    e.stopPropagation()
    onSelectNode(node.id)
    if (e.button !== 0) return
    nodeDragRef.current = {
      nodeId: node.id,
      startMouseX: e.clientX,
      startMouseY: e.clientY,
      origX: node.position.x,
      origY: node.position.y,
    }
  }

  const handleOutputPortMouseDown = (
    e: ReactMouseEvent,
    node: WorkflowNode,
    handleId: string
  ) => {
    e.stopPropagation()
    const startX = node.position.x + NODE_WIDTH
    const startY = node.position.y + getHandleOffsetY(node, handleId)
    setConnecting({
      sourceId: node.id,
      sourceHandle: handleId,
      startX,
      startY,
      currX: startX,
      currY: startY,
    })
  }

  const handleInputPortMouseUp = (e: ReactMouseEvent, targetNodeId: string) => {
    e.stopPropagation()
    if (!connecting) return
    if (connecting.sourceId !== targetNodeId) {
      const exists = edges.some(
        (ed) =>
          ed.source === connecting.sourceId &&
          (ed.sourceHandle || 'out') === connecting.sourceHandle &&
          ed.target === targetNodeId
      )
      if (!exists) {
        const nextEdge: WorkflowEdge = {
          id: `edge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          source: connecting.sourceId,
          sourceHandle: connecting.sourceHandle,
          target: targetNodeId,
          targetHandle: 'in',
        }
        onChangeGraph(nodes, [...edges, nextEdge])
      }
    }
    setConnecting(null)
  }

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (panDragRef.current) {
        const dx = e.clientX - panDragRef.current.startX
        const dy = e.clientY - panDragRef.current.startY
        setPan({ x: panDragRef.current.origX + dx, y: panDragRef.current.origY + dy })
      } else if (nodeDragRef.current) {
        const d = nodeDragRef.current
        const dx = (e.clientX - d.startMouseX) / zoom
        const dy = (e.clientY - d.startMouseY) / zoom
        const snapX = Math.round((d.origX + dx) / 10) * 10
        const snapY = Math.round((d.origY + dy) / 10) * 10
        onChangeGraph(
          nodes.map((n) => (n.id === d.nodeId ? { ...n, position: { x: snapX, y: snapY } } : n)),
          edges
        )
      } else if (connecting) {
        const pt = screenToCanvas(e.clientX, e.clientY)
        setConnecting((prev) => (prev ? { ...prev, currX: pt.x, currY: pt.y } : null))
      }
    }
    const onUp = () => {
      panDragRef.current = null
      nodeDragRef.current = null
      if (connecting) setConnecting(null)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [zoom, nodes, edges, onChangeGraph, connecting, screenToCanvas])

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.08 : 0.92
      setZoom((z) => Math.max(0.35, Math.min(1.6, Number((z * factor).toFixed(2)))))
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))
    }
  }

  const handleFitView = useCallback(() => {
    if (nodes.length === 0 || !containerRef.current) {
      setPan({ x: 40, y: 40 })
      setZoom(1)
      return
    }
    const rect = containerRef.current.getBoundingClientRect()
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of nodes) {
      minX = Math.min(minX, n.position.x)
      minY = Math.min(minY, n.position.y)
      maxX = Math.max(maxX, n.position.x + NODE_WIDTH)
      maxY = Math.max(maxY, n.position.y + estimateNodeHeight(n))
    }
    const w = Math.max(200, maxX - minX)
    const h = Math.max(150, maxY - minY)
    const nextZoom = Math.max(0.45, Math.min(1.05, Math.min((rect.width - 120) / w, (rect.height - 120) / h)))
    setZoom(Number(nextZoom.toFixed(2)))
    setPan({
      x: Math.round((rect.width - w * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((rect.height - h * nextZoom) / 2 - minY * nextZoom),
    })
  }, [nodes])

  const handleAutoLayout = useCallback(() => {
    if (nodes.length === 0) return
    const depth = new Map<string, number>()
    for (const n of nodes) depth.set(n.id, 0)
    for (let pass = 0; pass < nodes.length; pass++) {
      for (const e of edges) {
        const sd = depth.get(e.source) ?? 0
        const td = depth.get(e.target) ?? 0
        if (td <= sd) depth.set(e.target, sd + 1)
      }
    }
    const cols = new Map<number, WorkflowNode[]>()
    for (const n of nodes) {
      const d = depth.get(n.id) ?? 0
      if (!cols.has(d)) cols.set(d, [])
      cols.get(d)!.push(n)
    }
    const positioned = nodes.map((n) => {
      const d = depth.get(n.id) ?? 0
      const list = cols.get(d) || [n]
      const idx = list.findIndex((item) => item.id === n.id)
      const totalH = (list.length - 1) * 165
      return {
        ...n,
        position: {
          x: 80 + d * 310,
          y: Math.max(60, 220 - totalH / 2 + idx * 165),
        },
      }
    })
    onChangeGraph(positioned, edges)
  }, [nodes, edges, onChangeGraph])

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragOverCanvas(false)
    const blockType = e.dataTransfer.getData('application/x-sim-block-type') as BlockType
    if (!blockType || !BLOCK_BY_TYPE.has(blockType)) return
    const pt = screenToCanvas(e.clientX, e.clientY)
    onDropBlockType(blockType, {
      x: Math.round((pt.x - NODE_WIDTH / 2) / 10) * 10,
      y: Math.round((pt.y - 40) / 10) * 10,
    })
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={handleCanvasMouseDown}
      onWheel={handleWheel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-sim-block-type')) {
          e.preventDefault()
          setDragOverCanvas(true)
        }
      }}
      onDragLeave={() => setDragOverCanvas(false)}
      onDrop={handleDrop}
      className={cn(
        'relative flex-1 overflow-hidden select-none bg-[var(--bg)]',
        dragOverCanvas && 'ring-2 ring-inset ring-[var(--brand-secondary)]/50'
      )}
      style={{
        backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1px)',
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* Transformed Graph Layer */}
      <div
        className='absolute top-0 left-0 origin-top-left'
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        {/* SVG Bezier Edges */}
        <svg className='pointer-events-none overflow-visible' width='1' height='1'>
          {edges.map((edge) => {
            const src = nodeById.get(edge.source)
            const tgt = nodeById.get(edge.target)
            if (!src || !tgt) return null
            const sx = src.position.x + NODE_WIDTH
            const sy = src.position.y + getHandleOffsetY(src, edge.sourceHandle || 'out')
            const tx = tgt.position.x
            const ty = tgt.position.y + 44
            const dx = Math.max(55, Math.abs(tx - sx) * 0.45)
            const d = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`
            const midX = (sx + tx) / 2
            const midY = (sy + ty) / 2
            const srcSpan = lastSpansByBlockId.get(src.id)
            const tgtSpan = lastSpansByBlockId.get(tgt.id)
            const isActivePath = Boolean(srcSpan && tgtSpan && srcSpan.status === 'success')
            const isHovered = hoveredEdgeId === edge.id

            return (
              <g
                key={edge.id}
                className='pointer-events-auto'
                onMouseEnter={() => setHoveredEdgeId(edge.id)}
                onMouseLeave={() => setHoveredEdgeId(null)}
              >
                <path d={d} fill='none' stroke='transparent' strokeWidth={16} className='cursor-pointer' />
                <path
                  d={d}
                  fill='none'
                  stroke={
                    isHovered
                      ? '#ef4444'
                      : isActivePath
                        ? '#33c482'
                        : 'var(--text-subtle)'
                  }
                  strokeWidth={isHovered || isActivePath ? 2.2 : 1.75}
                  strokeOpacity={isHovered || isActivePath ? 0.95 : 0.65}
                  className='transition-colors duration-150'
                />
                {isHovered && (
                  <g
                    transform={`translate(${midX}, ${midY})`}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      onChangeGraph(
                        nodes,
                        edges.filter((item) => item.id !== edge.id)
                      )
                    }}
                    className='cursor-pointer'
                  >
                    <circle r={10} fill='var(--surface-2)' stroke='#ef4444' strokeWidth={1.5} />
                    <foreignObject x={-6} y={-6} width={12} height={12}>
                      <div className='flex size-3 items-center justify-center text-red-500'>
                        <X className='size-3' />
                      </div>
                    </foreignObject>
                  </g>
                )}
              </g>
            )
          })}

          {connecting && (
            <path
              d={`M ${connecting.startX} ${connecting.startY} C ${connecting.startX + 70} ${connecting.startY}, ${connecting.currX - 70} ${connecting.currY}, ${connecting.currX} ${connecting.currY}`}
              fill='none'
              stroke='var(--brand-secondary)'
              strokeWidth={2}
              strokeDasharray='5 4'
            />
          )}
        </svg>

        {/* Block Nodes */}
        {nodes.map((node) => {
          const def = BLOCK_BY_TYPE.get(node.type)
          if (!def) return null
          const Icon = def.icon
          const isSelected = selectedNodeId === node.id
          const span = lastSpansByBlockId.get(node.id)
          const outputHandles = getOutputHandlesForNode(node)
          const showInputPort = node.type !== 'starter'

          return (
            <div
              key={node.id}
              onMouseDown={(e) => handleNodeMouseDown(e, node)}
              style={{
                left: node.position.x,
                top: node.position.y,
                width: NODE_WIDTH,
              }}
              className={cn(
                'group absolute rounded-xl border bg-[var(--surface-2)] shadow-[var(--shadow-subtle)] transition-shadow',
                !node.enabled && 'opacity-55',
                isSelected
                  ? 'border-[var(--brand-secondary)] ring-2 ring-[var(--brand-secondary)]/25'
                  : span?.status === 'error'
                    ? 'border-red-500/80'
                    : span?.status === 'success'
                      ? 'border-emerald-500/70'
                      : 'border-[var(--border)] hover:border-[var(--text-subtle)]',
                running && 'ring-1 ring-[var(--brand-secondary)]/20'
              )}
            >
              {/* Input Port */}
              {showInputPort && (
                <div
                  title='Connect input'
                  onMouseUp={(e) => handleInputPortMouseUp(e, node.id)}
                  style={{ top: 38 }}
                  className='absolute -left-[7px] z-10 flex size-3.5 cursor-crosshair items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] transition-transform hover:scale-125 hover:border-[var(--brand-secondary)]'
                >
                  <div className='size-1.5 rounded-full bg-[var(--text-subtle)]' />
                </div>
              )}

              {/* Header */}
              <div className='flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2'>
                <div className='flex min-w-0 items-center gap-2'>
                  <span
                    style={{ backgroundColor: def.color }}
                    className='flex size-6 shrink-0 items-center justify-center rounded-md text-white'
                  >
                    <Icon className='size-3.5' />
                  </span>
                  <div className='min-w-0'>
                    <div className='truncate text-[12.5px] font-semibold text-[var(--text-primary)]'>
                      {node.name}
                    </div>
                    <div className='truncate text-[10.5px] text-[var(--text-muted)]'>
                      {def.label}
                    </div>
                  </div>
                </div>

                {/* Node Quick Actions / Status */}
                <div className='flex shrink-0 items-center gap-1'>
                  {span && (
                    <span
                      title={span.error || `Completed in ${span.durationMs}ms`}
                      className={cn(
                        'inline-flex items-center gap-1 text-[10.5px] font-mono tabular-nums',
                        span.status === 'error' ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {span.status === 'error' ? (
                        <AlertCircle className='size-3' />
                      ) : (
                        <Check className='size-3' />
                      )}
                      {span.durationMs}ms
                    </span>
                  )}
                  <div className='hidden items-center gap-0.5 group-hover:flex'>
                    <button
                      type='button'
                      title='Duplicate block'
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        onDuplicateNode(node.id)
                      }}
                      className='flex size-5 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    >
                      <Copy className='size-3' />
                    </button>
                    {node.type !== 'starter' && (
                      <button
                        type='button'
                        title='Delete block'
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation()
                          onDeleteNode(node.id)
                        }}
                        className='flex size-5 items-center justify-center rounded text-[var(--text-icon)] hover:bg-red-500/10 hover:text-red-500'
                      >
                        <Trash2 className='size-3' />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Body Summary */}
              <div className='px-3 py-2 text-[11.5px] text-[var(--text-secondary)]'>
                <div className='truncate font-mono text-[11px] text-[var(--text-muted)]'>
                  {getNodeSummaryText(node)}
                </div>
                {outputHandles.length > 1 && (
                  <div className='mt-2 flex flex-col gap-1 border-t border-[var(--border)]/60 pt-1.5'>
                    {outputHandles.map((h) => (
                      <div key={h.id} className='flex h-[20px] items-center justify-end pr-2 text-[11px] text-[var(--text-secondary)]'>
                        <span className='truncate'>{h.label || h.id}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Output Ports */}
              {outputHandles.map((h) => (
                <div
                  key={h.id}
                  title={h.label ? `Connect ${h.label}` : 'Drag to connect'}
                  onMouseDown={(e) => handleOutputPortMouseDown(e, node, h.id)}
                  style={{ top: getHandleOffsetY(node, h.id) - 7 }}
                  className='absolute -right-[7px] z-10 flex size-3.5 cursor-crosshair items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] transition-transform hover:scale-125 hover:border-[var(--brand-secondary)]'
                >
                  <div className='size-1.5 rounded-full bg-[var(--brand-secondary)]' />
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {/* Floating Zoom & Layout Controls */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className='absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-1 shadow-[var(--shadow-subtle)]'
      >
        <button
          type='button'
          title='Zoom out'
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
          className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
        >
          <Minus className='size-3.5' />
        </button>
        <span className='min-w-[44px] text-center font-mono text-[11px] text-[var(--text-secondary)] tabular-nums'>
          {Math.round(zoom * 100)}%
        </span>
        <button
          type='button'
          title='Zoom in'
          onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
          className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
        >
          <Plus className='size-3.5' />
        </button>
        <div className='mx-0.5 h-4 w-px bg-[var(--border)]' />
        <button
          type='button'
          title='Fit view'
          onClick={handleFitView}
          className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
        >
          <Maximize2 className='size-3.5' />
        </button>
        <button
          type='button'
          title='Auto-layout graph'
          onClick={handleAutoLayout}
          className='flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
        >
          <LayoutGrid className='size-3.5' />
          <span>Layout</span>
        </button>
      </div>
    </div>
  )
}
