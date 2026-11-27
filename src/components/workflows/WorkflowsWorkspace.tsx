import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Rocket,
  Search,
  Trash2,
  Undo2,
  Workflow,
} from 'lucide-react'
import {
  BLOCK_BY_TYPE,
  BLOCK_CATALOG,
  type BlockDefinition,
} from '@/src/components/workflows/block-catalog'
import { BlockInspector } from '@/src/components/workflows/BlockInspector'
import { WorkflowCanvas } from '@/src/components/workflows/WorkflowCanvas'
import { WorkflowChatDrawer } from '@/src/components/workflows/WorkflowChatDrawer'
import { WorkflowDeployModal } from '@/src/components/workflows/WorkflowDeployModal'
import { WorkflowExecutionConsole } from '@/src/components/workflows/WorkflowExecutionConsole'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import {
  deleteWorkflow,
  deployWorkflow,
  duplicateWorkflow,
  executeWorkflow,
  patchWorkflow,
} from '@/src/api/sim-client'
import type {
  BlockType,
  ExecutionLog,
  ExecutionSpan,
  WorkflowEdge,
  WorkflowNode,
  WorkflowRecord,
  WorkspaceTable,
} from '@/src/types/sim'
import type { KnowledgeBaseData } from '@/src/types/knowledge'
import type { WorkspaceFileRecord } from '@/src/types/files'
import { cn } from '@/src/utils/file-utils'

interface WorkflowsWorkspaceProps {
  workflows: WorkflowRecord[]
  activeWorkflowId: string | null
  knowledgeBases: KnowledgeBaseData[]
  tables: WorkspaceTable[]
  files: WorkspaceFileRecord[]
  onSelectWorkflow: (id: string) => void
  onCreateWorkflow: () => Promise<void>
  onWorkflowsChanged: () => Promise<void>
  onLogCreated?: (log: ExecutionLog) => void
}

const CATEGORIES: Array<BlockDefinition['category']> = [
  'Triggers',
  'AI',
  'Control Flow',
  'Data & Code',
  'Workspace',
  'Integrations',
]

export function WorkflowsWorkspace({
  workflows,
  activeWorkflowId,
  knowledgeBases,
  tables,
  files,
  onSelectWorkflow,
  onCreateWorkflow,
  onWorkflowsChanged,
  onLogCreated,
}: WorkflowsWorkspaceProps) {
  const toast = useToast()
  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === activeWorkflowId) || workflows[0] || null,
    [workflows, activeWorkflowId]
  )

  const [paletteOpen, setPaletteOpen] = useState(true)
  const [paletteSearch, setPaletteSearch] = useState('')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [deployOpen, setDeployOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [lastLog, setLastLog] = useState<ExecutionLog | null>(null)
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [savingGraph, setSavingGraph] = useState(false)
  const [undoStack, setUndoStack] = useState<Array<{ nodes: WorkflowNode[]; edges: WorkflowEdge[] }>>([])

  // Local optimistic graph synced with activeWorkflow
  const [nodes, setNodes] = useState<WorkflowNode[]>([])
  const [edges, setEdges] = useState<WorkflowEdge[]>([])
  const saveTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (activeWorkflow) {
      setNodes(activeWorkflow.nodes)
      setEdges(activeWorkflow.edges)
      setNameDraft(activeWorkflow.name)
      setSelectedNodeId(null)
      setUndoStack([])
    } else {
      setNodes([])
      setEdges([])
    }
  }, [activeWorkflow?.id])

  const persistGraph = useCallback(
    (wfId: string, nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[]) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(async () => {
        setSavingGraph(true)
        try {
          await patchWorkflow(wfId, { nodes: nextNodes, edges: nextEdges })
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Failed to save workflow')
        } finally {
          setSavingGraph(false)
        }
      }, 320)
    },
    [toast]
  )

  const handleChangeGraph = useCallback(
    (nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[], recordUndo = false) => {
      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-15), { nodes, edges }])
      }
      setNodes(nextNodes)
      setEdges(nextEdges)
      if (activeWorkflow) {
        persistGraph(activeWorkflow.id, nextNodes, nextEdges)
      }
    },
    [activeWorkflow, edges, nodes, persistGraph]
  )

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return
    const prev = undoStack[undoStack.length - 1]
    setUndoStack((s) => s.slice(0, -1))
    setNodes(prev.nodes)
    setEdges(prev.edges)
    if (activeWorkflow) persistGraph(activeWorkflow.id, prev.nodes, prev.edges)
  }, [undoStack, activeWorkflow, persistGraph])

  const addBlock = useCallback(
    (type: BlockType, position?: { x: number; y: number }) => {
      if (!activeWorkflow) return
      const def = BLOCK_BY_TYPE.get(type)
      if (!def) return
      const existingNames = new Set(nodes.map((n) => n.name))
      let idx = 1
      let candidate = type === 'starter' ? 'start' : `${def.defaultNamePrefix}_${idx}`
      while (existingNames.has(candidate)) {
        idx++
        candidate = `${def.defaultNamePrefix}_${idx}`
      }
      const lastNode = nodes[nodes.length - 1]
      const pos = position || {
        x: lastNode ? lastNode.position.x + 300 : 120,
        y: lastNode ? lastNode.position.y : 180,
      }
      const newNode: WorkflowNode = {
        id: `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        type,
        name: candidate,
        position: pos,
        enabled: true,
        config: structuredClone(def.defaultConfig),
      }
      handleChangeGraph([...nodes, newNode], edges, true)
      setSelectedNodeId(newNode.id)
      setChatOpen(false)
    },
    [activeWorkflow, nodes, edges, handleChangeGraph]
  )

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<WorkflowNode>) => {
      const next = nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n))
      handleChangeGraph(next, edges, false)
    },
    [nodes, edges, handleChangeGraph]
  )

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      const target = nodes.find((n) => n.id === nodeId)
      if (!target) return
      const existingNames = new Set(nodes.map((n) => n.name))
      let idx = 2
      let candidate = `${target.name}_${idx}`
      while (existingNames.has(candidate)) {
        idx++
        candidate = `${target.name}_${idx}`
      }
      const clone: WorkflowNode = {
        ...structuredClone(target),
        id: `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: candidate,
        position: { x: target.position.x + 40, y: target.position.y + 40 },
      }
      handleChangeGraph([...nodes, clone], edges, true)
      setSelectedNodeId(clone.id)
    },
    [nodes, edges, handleChangeGraph]
  )

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      const target = nodes.find((n) => n.id === nodeId)
      if (!target || target.type === 'starter') return
      const nextNodes = nodes.filter((n) => n.id !== nodeId)
      const nextEdges = edges.filter((e) => e.source !== nodeId && e.target !== nodeId)
      handleChangeGraph(nextNodes, nextEdges, true)
      if (selectedNodeId === nodeId) setSelectedNodeId(null)
    },
    [nodes, edges, selectedNodeId, handleChangeGraph]
  )

  const runWorkflow = useCallback(
    async (customInput?: string): Promise<ExecutionLog | null> => {
      if (!activeWorkflow || running) return null
      setRunning(true)
      setConsoleOpen(true)
      try {
        // Ensure latest graph is saved before run
        await patchWorkflow(activeWorkflow.id, { nodes, edges })
        const starter = nodes.find((n) => n.type === 'starter')
        const rawInput =
          customInput !== undefined
            ? customInput
            : starter?.config?.sampleInput ?? 'Run workflow'
        const { log } = await executeWorkflow(
          activeWorkflow.id,
          { input: rawInput },
          customInput !== undefined ? 'chat' : 'manual'
        )
        setLastLog(log)
        onLogCreated?.(log)
        if (log.status === 'error') {
          toast.error(log.error || 'Workflow execution failed')
        } else {
          toast.success(`Completed in ${log.durationMs}ms`)
        }
        await onWorkflowsChanged()
        return log
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Execution failed')
        return null
      } finally {
        setRunning(false)
      }
    },
    [activeWorkflow, running, nodes, edges, toast, onLogCreated, onWorkflowsChanged]
  )

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      const isEditingText = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        void runWorkflow()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditingText) {
        e.preventDefault()
        handleUndo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !isEditingText && selectedNodeId) {
        e.preventDefault()
        handleDeleteNode(selectedNodeId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [runWorkflow, handleUndo, selectedNodeId, handleDeleteNode])

  const lastSpansByBlockId = useMemo(() => {
    const map = new Map<string, ExecutionSpan>()
    if (lastLog) {
      for (const s of lastLog.spans) {
        map.set(s.blockId, s)
      }
    }
    return map
  }, [lastLog])

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  )

  const filteredCatalog = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase()
    if (!q) return BLOCK_CATALOG
    return BLOCK_CATALOG.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
    )
  }, [paletteSearch])

  const handleExportJson = () => {
    if (!activeWorkflow) return
    const payload = JSON.stringify({ ...activeWorkflow, nodes, edges }, null, 2)
    const blob = new Blob([payload], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeWorkflow.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.sim.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!activeWorkflow) {
    return (
      <div className='flex flex-1 flex-col items-center justify-center gap-4 bg-[var(--bg)] p-8 text-center'>
        <div className='flex size-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-icon)]'>
          <Workflow className='size-6' />
        </div>
        <div>
          <h2 className='text-[16px] font-semibold text-[var(--text-primary)]'>
            No workflows yet
          </h2>
          <p className='mt-1 max-w-sm text-[13px] text-[var(--text-muted)]'>
            Create your first AI agent workflow to connect Gemini agents, knowledge bases, tables, and APIs.
          </p>
        </div>
        <button
          type='button'
          onClick={() => void onCreateWorkflow()}
          className='inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-inverted)] px-4 py-2 text-[13px] font-medium text-[var(--text-inverse)] hover:bg-[var(--surface-inverted-hover)]'
        >
          <Plus className='size-4' />
          <span>New Workflow</span>
        </button>
      </div>
    )
  }

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      {/* Top Workflow Bar */}
      <header className='flex h-12 shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-1)] px-4'>
        <div className='flex min-w-0 items-center gap-3'>
          <button
            type='button'
            title={paletteOpen ? 'Hide block palette' : 'Show block palette'}
            onClick={() => setPaletteOpen((p) => !p)}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          >
            {paletteOpen ? <PanelLeftClose className='size-4' /> : <PanelLeftOpen className='size-4' />}
          </button>

          <span
            style={{ backgroundColor: activeWorkflow.color }}
            className='size-2.5 shrink-0 rounded-sm'
          />

          {editingName ? (
            <input
              autoFocus
              type='text'
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={async () => {
                setEditingName(false)
                const trimmed = nameDraft.trim()
                if (trimmed && trimmed !== activeWorkflow.name) {
                  await patchWorkflow(activeWorkflow.id, { name: trimmed })
                  await onWorkflowsChanged()
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                if (e.key === 'Escape') {
                  setNameDraft(activeWorkflow.name)
                  setEditingName(false)
                }
              }}
              className='rounded border border-[var(--brand-secondary)] bg-[var(--surface-2)] px-2 py-0.5 text-[14px] font-semibold text-[var(--text-primary)] outline-none'
            />
          ) : (
            <button
              type='button'
              onClick={() => {
                setNameDraft(activeWorkflow.name)
                setEditingName(true)
              }}
              className='truncate text-[14px] font-semibold text-[var(--text-primary)] hover:underline'
            >
              {activeWorkflow.name}
            </button>
          )}

          <span className='hidden text-[12px] text-[var(--text-muted)] sm:inline'>
            {savingGraph ? 'Saving...' : activeWorkflow.deployment.isDeployed ? `Deployed v${activeWorkflow.deployment.version}` : 'Draft'}
          </span>
        </div>

        <div className='flex shrink-0 items-center gap-1.5'>
          <button
            type='button'
            title='Undo (⌘Z)'
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className='flex size-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <Undo2 className='size-3.5' />
          </button>
          <button
            type='button'
            title='Duplicate workflow'
            onClick={async () => {
              const { workflow } = await duplicateWorkflow(activeWorkflow.id)
              await onWorkflowsChanged()
              onSelectWorkflow(workflow.id)
              toast.success('Workflow duplicated')
            }}
            className='flex size-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
          >
            <Copy className='size-3.5' />
          </button>
          <button
            type='button'
            title='Export JSON'
            onClick={handleExportJson}
            className='flex size-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
          >
            <Download className='size-3.5' />
          </button>
          {workflows.length > 1 && (
            <button
              type='button'
              title='Delete workflow'
              onClick={async () => {
                await deleteWorkflow(activeWorkflow.id)
                await onWorkflowsChanged()
                toast.success('Workflow deleted')
              }}
              className='flex size-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-500'
            >
              <Trash2 className='size-3.5' />
            </button>
          )}

          <div className='mx-1 h-5 w-px bg-[var(--border)]' />

          <button
            type='button'
            onClick={() => {
              setChatOpen((v) => !v)
              if (!chatOpen) setSelectedNodeId(null)
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors',
              chatOpen
                ? 'border-[var(--brand-secondary)] bg-[var(--brand-secondary)]/10 text-[var(--text-primary)]'
                : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            )}
          >
            <MessageSquare className='size-3.5' />
            <span>Chat &amp; Copilot</span>
          </button>

          <button
            type='button'
            onClick={() => setDeployOpen(true)}
            className='inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 hover:bg-[var(--surface-hover)]'
          >
            {activeWorkflow.deployment.isDeployed ? (
              <Check className='size-3.5 text-emerald-500' />
            ) : (
              <Rocket className='size-3.5' />
            )}
            <span>{activeWorkflow.deployment.isDeployed ? 'Deployed' : 'Deploy'}</span>
          </button>

          <button
            type='button'
            disabled={running}
            onClick={() => void runWorkflow()}
            className='inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-inverted)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] whitespace-nowrap shrink-0 hover:bg-[var(--surface-inverted-hover)] disabled:opacity-50'
          >
            <Play className='size-3.5' />
            <span>{running ? 'Running...' : 'Run'}</span>
          </button>
        </div>
      </header>

      {/* Main Editor Body */}
      <div className='flex min-h-0 flex-1 overflow-hidden'>
        {/* Left Block Palette */}
        {paletteOpen && (
          <aside className='flex h-full w-[228px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-1)]'>
            <div className='border-b border-[var(--border)] p-2.5'>
              <div className='flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5'>
                <Search className='size-3.5 text-[var(--text-muted)]' />
                <input
                  type='text'
                  value={paletteSearch}
                  onChange={(e) => setPaletteSearch(e.target.value)}
                  placeholder='Search blocks...'
                  className='min-w-0 flex-1 bg-transparent text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
                />
              </div>
            </div>
            <div className='flex-1 overflow-y-auto p-2.5'>
              {CATEGORIES.map((category) => {
                const items = filteredCatalog.filter((b) => b.category === category)
                if (items.length === 0) return null
                return (
                  <div key={category} className='mb-3.5'>
                    <div className='mb-1.5 px-1 text-[11px] font-medium text-[var(--text-muted)]'>
                      {category}
                    </div>
                    <div className='flex flex-col gap-1'>
                      {items.map((block) => {
                        const Icon = block.icon
                        return (
                          <button
                            key={block.type}
                            type='button'
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/x-sim-block-type', block.type)
                              e.dataTransfer.effectAllowed = 'copy'
                            }}
                            onClick={() => addBlock(block.type)}
                            title={`${block.description} (Click or drag to canvas)`}
                            className='flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-2)]'
                          >
                            <span
                              style={{ backgroundColor: block.color }}
                              className='flex size-5 shrink-0 items-center justify-center rounded text-white'
                            >
                              <Icon className='size-3' />
                            </span>
                            <span className='truncate text-[12.5px] font-medium text-[var(--text-body)]'>
                              {block.label}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </aside>
        )}

        {/* Center Canvas + Bottom Console */}
        <div className='flex min-w-0 flex-1 flex-col overflow-hidden'>
          <WorkflowCanvas
            nodes={nodes}
            edges={edges}
            selectedNodeId={selectedNodeId}
            running={running}
            lastSpansByBlockId={lastSpansByBlockId}
            onSelectNode={(id) => {
              setSelectedNodeId(id)
              if (id) setChatOpen(false)
            }}
            onChangeGraph={(n, e) => handleChangeGraph(n, e, false)}
            onDuplicateNode={handleDuplicateNode}
            onDeleteNode={handleDeleteNode}
            onDropBlockType={(type, pos) => addBlock(type, pos)}
          />
          <WorkflowExecutionConsole
            log={lastLog}
            running={running}
            open={consoleOpen}
            onToggle={() => setConsoleOpen((o) => !o)}
          />
        </div>

        {/* Right Panel: Inspector or Chat/Copilot */}
        {selectedNode && !chatOpen && (
          <BlockInspector
            node={selectedNode}
            allNodes={nodes}
            knowledgeBases={knowledgeBases}
            tables={tables}
            files={files}
            lastSpan={lastSpansByBlockId.get(selectedNode.id)}
            onUpdateNode={handleUpdateNode}
            onDuplicateNode={handleDuplicateNode}
            onDeleteNode={handleDeleteNode}
            onClose={() => setSelectedNodeId(null)}
          />
        )}

        {chatOpen && (
          <WorkflowChatDrawer
            workflow={{ ...activeWorkflow, nodes, edges }}
            running={running}
            onRunWithInput={(msg) => runWorkflow(msg)}
            onApplyGeneratedGraph={(graph) => {
              handleChangeGraph(graph.nodes, graph.edges, true)
              toast.success(`Applied ${graph.nodes.length} blocks from Copilot`)
            }}
            onClose={() => setChatOpen(false)}
          />
        )}
      </div>

      {/* Deploy Modal */}
      <WorkflowDeployModal
        open={deployOpen}
        onOpenChange={setDeployOpen}
        workflow={activeWorkflow}
        onDeploy={async (payload) => {
          await deployWorkflow(activeWorkflow.id, payload)
          await onWorkflowsChanged()
          toast.success(payload.isDeployed ? 'Workflow deployed live' : 'Workflow taken offline')
        }}
      />
    </div>
  )
}
