import { useMemo, useState } from 'react'
import { Copy, Plus, Trash2, X } from 'lucide-react'
import { BLOCK_BY_TYPE } from '@/src/components/workflows/block-catalog'
import { Switch } from '@/src/components/ui/Switch'
import type {
  ConditionBranch,
  ExecutionSpan,
  RouterRoute,
  WorkflowNode,
  WorkspaceTable,
} from '@/src/types/sim'
import type { KnowledgeBaseData } from '@/src/types/knowledge'
import type { WorkspaceFileRecord } from '@/src/types/files'
import { cn } from '@/src/utils/file-utils'

interface BlockInspectorProps {
  node: WorkflowNode
  allNodes: WorkflowNode[]
  knowledgeBases: KnowledgeBaseData[]
  tables: WorkspaceTable[]
  files: WorkspaceFileRecord[]
  lastSpan?: ExecutionSpan
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void
  onDuplicateNode: (nodeId: string) => void
  onDeleteNode: (nodeId: string) => void
  onClose: () => void
}

export function BlockInspector({
  node,
  allNodes,
  knowledgeBases,
  tables,
  files,
  lastSpan,
  onUpdateNode,
  onDuplicateNode,
  onDeleteNode,
  onClose,
}: BlockInspectorProps) {
  const [tab, setTab] = useState<'config' | 'output'>('config')
  const def = BLOCK_BY_TYPE.get(node.type)
  const cfg = node.config || {}

  const updateConfig = (patch: Record<string, unknown>) => {
    onUpdateNode(node.id, { config: { ...cfg, ...patch } })
  }

  const variableChips = useMemo(() => {
    const chips: string[] = []
    for (const n of allNodes) {
      if (n.id === node.id) continue
      const nDef = BLOCK_BY_TYPE.get(n.type)
      if (!nDef) continue
      for (const out of nDef.outputs.slice(0, 2)) {
        chips.push(`<${n.name}.${out}>`)
      }
    }
    return chips.slice(0, 10)
  }, [allNodes, node.id])

  const appendToken = (field: string, token: string) => {
    const current = String(cfg[field] || '')
    updateConfig({ [field]: current ? `${current} ${token}` : token })
  }

  const Icon = def?.icon

  return (
    <aside className='flex h-full w-[340px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface-1)]'>
      {/* Header */}
      <div className='flex items-center justify-between gap-2 border-b border-[var(--border)] px-3.5 py-2.5'>
        <div className='flex min-w-0 items-center gap-2'>
          {def && Icon && (
            <span
              style={{ backgroundColor: def.color }}
              className='flex size-6 shrink-0 items-center justify-center rounded-md text-white'
            >
              <Icon className='size-3.5' />
            </span>
          )}
          <div className='min-w-0'>
            <div className='truncate text-[13px] font-semibold text-[var(--text-primary)]'>
              {node.name}
            </div>
            <div className='text-[11px] text-[var(--text-muted)]'>{def?.label} Block</div>
          </div>
        </div>
        <div className='flex items-center gap-1'>
          <Switch
            checked={node.enabled !== false}
            onCheckedChange={(v) => onUpdateNode(node.id, { enabled: v })}
            aria-label='Toggle block enabled'
          />
          <button
            type='button'
            title='Duplicate'
            onClick={() => onDuplicateNode(node.id)}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          >
            <Copy className='size-3.5' />
          </button>
          {node.type !== 'starter' && (
            <button
              type='button'
              title='Delete'
              onClick={() => onDeleteNode(node.id)}
              className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-red-500/10 hover:text-red-500'
            >
              <Trash2 className='size-3.5' />
            </button>
          )}
          <button
            type='button'
            title='Close inspector'
            onClick={onClose}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          >
            <X className='size-3.5' />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className='flex items-center gap-1 border-b border-[var(--border)] px-3 py-1.5'>
        <button
          type='button'
          onClick={() => setTab('config')}
          className={cn(
            'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
            tab === 'config'
              ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          Configure
        </button>
        <button
          type='button'
          onClick={() => setTab('output')}
          className={cn(
            'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
            tab === 'output'
              ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          Last Output
        </button>
      </div>

      {/* Content */}
      <div className='flex-1 overflow-y-auto p-3.5'>
        {tab === 'output' ? (
          <div className='flex flex-col gap-3'>
            {!lastSpan ? (
              <div className='rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-[12px] text-[var(--text-muted)]'>
                Run this workflow to inspect this block&apos;s execution input, output, latency, and token metrics.
              </div>
            ) : (
              <>
                <div className='flex items-center justify-between border-b border-[var(--border)] pb-2 text-[12px]'>
                  <span
                    className={cn(
                      'font-medium',
                      lastSpan.status === 'error'
                        ? 'text-red-500'
                        : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {lastSpan.status === 'error' ? 'Failed' : 'Succeeded'}
                  </span>
                  <span className='font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums'>
                    {lastSpan.durationMs}ms
                    {lastSpan.tokens ? ` · ${lastSpan.tokens} tok` : ''}
                  </span>
                </div>
                {lastSpan.error && (
                  <div className='rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 font-mono text-[11.5px] text-red-500'>
                    {lastSpan.error}
                  </div>
                )}
                <div>
                  <div className='mb-1 text-[11px] font-medium text-[var(--text-muted)]'>
                    Output JSON
                  </div>
                  <pre className='max-h-[360px] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2.5 font-mono text-[11.5px] text-[var(--code-foreground)]'>
                    {JSON.stringify(lastSpan.output, null, 2)}
                  </pre>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className='flex flex-col gap-3.5'>
            {/* Variable Name */}
            <div>
              <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                Block Name (variable reference)
              </label>
              <input
                type='text'
                value={node.name}
                onChange={(e) =>
                  onUpdateNode(node.id, {
                    name: e.target.value.replace(/[^a-zA-Z0-9_-]/g, '_'),
                  })
                }
                className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
              />
            </div>

            {node.type === 'starter' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Trigger Mode
                  </label>
                  <select
                    value={String(cfg.triggerType || 'manual')}
                    onChange={(e) => updateConfig({ triggerType: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
                  >
                    <option value='manual'>Manual Run</option>
                    <option value='chat'>Chat Input</option>
                    <option value='api'>REST API</option>
                    <option value='webhook'>Webhook Event</option>
                    <option value='schedule'>Scheduled Cron</option>
                  </select>
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Default Test Input
                  </label>
                  <textarea
                    rows={4}
                    value={String(cfg.sampleInput || '')}
                    onChange={(e) => updateConfig({ sampleInput: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
                  />
                </div>
              </>
            )}

            {node.type === 'agent' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Model
                  </label>
                  <select
                    value={String(cfg.model || 'gemini-4-hydrogen')}
                    onChange={(e) => updateConfig({ model: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
                  >
                    <option value='gemini-4-hydrogen'>gemini-4-hydrogen (Balanced)</option>
                    <option value='gemini-3.1-flash-lite'>gemini-3.1-flash-lite (Fast)</option>
                  </select>
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    System Prompt
                  </label>
                  <textarea
                    rows={3}
                    value={String(cfg.systemPrompt || '')}
                    onChange={(e) => updateConfig({ systemPrompt: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    User Prompt
                  </label>
                  <textarea
                    rows={4}
                    value={String(cfg.userPrompt || '')}
                    onChange={(e) => updateConfig({ userPrompt: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
                  />
                  {variableChips.length > 0 && (
                    <div className='mt-1.5 flex flex-wrap gap-1'>
                      {variableChips.map((chip) => (
                        <button
                          key={chip}
                          type='button'
                          onClick={() => appendToken('userPrompt', chip)}
                          className='rounded border border-[var(--border)] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--brand-secondary)] hover:text-[var(--text-primary)]'
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Workspace Tools
                  </label>
                  <div className='flex flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2'>
                    {[
                      { id: 'knowledge_search', label: 'Knowledge Base Search' },
                      { id: 'table_query', label: 'Workspace Table Query' },
                      { id: 'file_read', label: 'Workspace File Reader' },
                    ].map((tool) => {
                      const activeTools = Array.isArray(cfg.tools) ? (cfg.tools as string[]) : []
                      const checked = activeTools.includes(tool.id)
                      return (
                        <label key={tool.id} className='flex items-center justify-between text-[12px] text-[var(--text-body)]'>
                          <span>{tool.label}</span>
                          <input
                            type='checkbox'
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...activeTools, tool.id]
                                : activeTools.filter((t) => t !== tool.id)
                              updateConfig({ tools: next })
                            }}
                          />
                        </label>
                      )
                    })}
                  </div>
                </div>
                <div className='flex items-center justify-between pt-1'>
                  <span className='text-[12px] font-medium text-[var(--text-secondary)]'>
                    Structured JSON Output
                  </span>
                  <Switch
                    checked={Boolean(cfg.structuredOutput)}
                    onCheckedChange={(v) => updateConfig({ structuredOutput: v })}
                  />
                </div>
                {Boolean(cfg.structuredOutput) && (
                  <div className='flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5'>
                    <div className='flex items-center justify-between'>
                      <span className='text-[11.5px] font-medium text-[var(--text-secondary)]'>
                        Schema Fields
                      </span>
                      <button
                        type='button'
                        onClick={() => {
                          const existing = Array.isArray(cfg.schemaFields)
                            ? (cfg.schemaFields as Array<{ name: string; type: string; description?: string }>)
                            : []
                          updateConfig({
                            schemaFields: [
                              ...existing,
                              { name: `field_${existing.length + 1}`, type: 'string', description: '' },
                            ],
                          })
                        }}
                        className='inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--brand-secondary)] hover:bg-[var(--surface-hover)]'
                      >
                        <Plus className='size-3' /> Add Field
                      </button>
                    </div>
                    {(Array.isArray(cfg.schemaFields)
                      ? (cfg.schemaFields as Array<{ name: string; type: string; description?: string }>)
                      : []
                    ).map((f, idx, arr) => (
                      <div key={idx} className='flex items-center gap-1.5'>
                        <input
                          type='text'
                          value={f.name}
                          placeholder='name'
                          onChange={(e) => {
                            const next = [...arr]
                            next[idx] = { ...f, name: e.target.value }
                            updateConfig({ schemaFields: next })
                          }}
                          className='min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)]'
                        />
                        <select
                          value={f.type}
                          onChange={(e) => {
                            const next = [...arr]
                            next[idx] = { ...f, type: e.target.value }
                            updateConfig({ schemaFields: next })
                          }}
                          className='rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]'
                        >
                          <option value='string'>string</option>
                          <option value='number'>number</option>
                          <option value='boolean'>boolean</option>
                        </select>
                        <button
                          type='button'
                          onClick={() => updateConfig({ schemaFields: arr.filter((_, i) => i !== idx) })}
                          className='text-[var(--text-muted)] hover:text-red-500'
                        >
                          <X className='size-3.5' />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {node.type === 'router' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Classification Prompt
                  </label>
                  <textarea
                    rows={3}
                    value={String(cfg.prompt || '')}
                    onChange={(e) => updateConfig({ prompt: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 font-mono text-[12px] text-[var(--text-primary)] outline-none'
                  />
                </div>
                <div className='flex flex-col gap-2'>
                  <div className='flex items-center justify-between'>
                    <span className='text-[11.5px] font-medium text-[var(--text-secondary)]'>Routes</span>
                    <button
                      type='button'
                      onClick={() => {
                        const routes = Array.isArray(cfg.routes) ? (cfg.routes as RouterRoute[]) : []
                        updateConfig({
                          routes: [
                            ...routes,
                            {
                              id: `route_${routes.length + 1}`,
                              title: `Path ${routes.length + 1}`,
                              description: 'Describe when to take this route',
                            },
                          ],
                        })
                      }}
                      className='inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--brand-secondary)] hover:bg-[var(--surface-hover)]'
                    >
                      <Plus className='size-3' /> Add Route
                    </button>
                  </div>
                  {(Array.isArray(cfg.routes) ? (cfg.routes as RouterRoute[]) : []).map((r, idx, arr) => (
                    <div key={r.id} className='flex flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2'>
                      <div className='flex items-center gap-1.5'>
                        <input
                          type='text'
                          value={r.title}
                          onChange={(e) => {
                            const next = [...arr]
                            next[idx] = { ...r, title: e.target.value }
                            updateConfig({ routes: next })
                          }}
                          className='min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] font-medium text-[var(--text-primary)]'
                        />
                        {arr.length > 1 && (
                          <button
                            type='button'
                            onClick={() => updateConfig({ routes: arr.filter((_, i) => i !== idx) })}
                            className='text-[var(--text-muted)] hover:text-red-500'
                          >
                            <Trash2 className='size-3.5' />
                          </button>
                        )}
                      </div>
                      <input
                        type='text'
                        value={r.description}
                        onChange={(e) => {
                          const next = [...arr]
                          next[idx] = { ...r, description: e.target.value }
                          updateConfig({ routes: next })
                        }}
                        className='w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)]'
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {node.type === 'condition' && (
              <div className='flex flex-col gap-2'>
                <div className='flex items-center justify-between'>
                  <span className='text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Branches (JS expressions)
                  </span>
                  <button
                    type='button'
                    onClick={() => {
                      const branches = Array.isArray(cfg.branches) ? (cfg.branches as ConditionBranch[]) : []
                      updateConfig({
                        branches: [
                          ...branches,
                          { id: `if_${branches.length + 1}`, label: `Branch ${branches.length + 1}`, expression: 'true' },
                        ],
                      })
                    }}
                    className='inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--brand-secondary)] hover:bg-[var(--surface-hover)]'
                  >
                    <Plus className='size-3' /> Add Branch
                  </button>
                </div>
                {(Array.isArray(cfg.branches) ? (cfg.branches as ConditionBranch[]) : []).map((b, idx, arr) => (
                  <div key={b.id} className='flex flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2'>
                    <div className='flex items-center gap-1.5'>
                      <input
                        type='text'
                        value={b.label}
                        onChange={(e) => {
                          const next = [...arr]
                          next[idx] = { ...b, label: e.target.value }
                          updateConfig({ branches: next })
                        }}
                        className='min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[12px] font-medium text-[var(--text-primary)]'
                      />
                      {arr.length > 1 && (
                        <button
                          type='button'
                          onClick={() => updateConfig({ branches: arr.filter((_, i) => i !== idx) })}
                          className='text-[var(--text-muted)] hover:text-red-500'
                        >
                          <Trash2 className='size-3.5' />
                        </button>
                      )}
                    </div>
                    <input
                      type='text'
                      value={b.expression}
                      onChange={(e) => {
                        const next = [...arr]
                        next[idx] = { ...b, expression: e.target.value }
                        updateConfig({ branches: next })
                      }}
                      className='w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)]'
                    />
                  </div>
                ))}
              </div>
            )}

            {node.type === 'function' && (
              <div>
                <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                  JavaScript Transform (`input`, `context`, `vars`)
                </label>
                <textarea
                  rows={10}
                  value={String(cfg.code || '')}
                  onChange={(e) => updateConfig({ code: e.target.value })}
                  className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2.5 font-mono text-[12px] text-[var(--code-foreground)] outline-none focus:border-[var(--brand-secondary)]'
                />
              </div>
            )}

            {node.type === 'loop' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Loop Type
                  </label>
                  <select
                    value={String(cfg.loopType || 'forEach')}
                    onChange={(e) => updateConfig({ loopType: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)]'
                  >
                    <option value='forEach'>For Each (Collection)</option>
                    <option value='for'>For (Fixed Count)</option>
                  </select>
                </div>
                {String(cfg.loopType || 'forEach') === 'for' ? (
                  <div>
                    <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                      Count
                    </label>
                    <input
                      type='number'
                      min={1}
                      max={25}
                      value={Number(cfg.count || 3)}
                      onChange={(e) => updateConfig({ count: Number(e.target.value) })}
                      className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                    />
                  </div>
                ) : (
                  <div>
                    <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                      Collection Expression
                    </label>
                    <input
                      type='text'
                      value={String(cfg.collectionExpr || 'input.items || []')}
                      onChange={(e) => updateConfig({ collectionExpr: e.target.value })}
                      className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                    />
                  </div>
                )}
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Iteration Transform (`item`, `index`)
                  </label>
                  <textarea
                    rows={4}
                    value={String(cfg.itemTransformCode || 'return item;')}
                    onChange={(e) => updateConfig({ itemTransformCode: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[12px] text-[var(--code-foreground)]'
                  />
                </div>
              </>
            )}

            {node.type === 'parallel' && (
              <div>
                <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                  Concurrent Branches (2–6)
                </label>
                <input
                  type='number'
                  min={2}
                  max={6}
                  value={Number(cfg.branches || 2)}
                  onChange={(e) =>
                    updateConfig({ branches: Math.max(2, Math.min(6, Number(e.target.value))) })
                  }
                  className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                />
              </div>
            )}

            {node.type === 'api' && (
              <>
                <div className='flex gap-2'>
                  <select
                    value={String(cfg.method || 'GET')}
                    onChange={(e) => updateConfig({ method: e.target.value })}
                    className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  >
                    <option value='GET'>GET</option>
                    <option value='POST'>POST</option>
                    <option value='PUT'>PUT</option>
                    <option value='PATCH'>PATCH</option>
                    <option value='DELETE'>DELETE</option>
                  </select>
                  <input
                    type='text'
                    placeholder='https://api.example.com/v1/...'
                    value={String(cfg.url || '')}
                    onChange={(e) => updateConfig({ url: e.target.value })}
                    className='min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Headers JSON
                  </label>
                  <textarea
                    rows={2}
                    value={String(cfg.headersJson || '{}')}
                    onChange={(e) => updateConfig({ headersJson: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[11.5px] text-[var(--code-foreground)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Body Template
                  </label>
                  <textarea
                    rows={3}
                    value={String(cfg.bodyTemplate || '')}
                    onChange={(e) => updateConfig({ bodyTemplate: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[11.5px] text-[var(--code-foreground)]'
                  />
                </div>
              </>
            )}

            {node.type === 'knowledge' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Knowledge Base
                  </label>
                  <select
                    value={String(cfg.knowledgeBaseId || '')}
                    onChange={(e) => updateConfig({ knowledgeBaseId: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)]'
                  >
                    <option value=''>Select knowledge base...</option>
                    {knowledgeBases.map((kb) => (
                      <option key={kb.id} value={kb.id}>
                        {kb.name} ({kb.documentCount} docs)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Search Query
                  </label>
                  <input
                    type='text'
                    value={String(cfg.query || '<start.input>')}
                    onChange={(e) => updateConfig({ query: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Top K Chunks
                  </label>
                  <input
                    type='number'
                    min={1}
                    max={20}
                    value={Number(cfg.topK || 4)}
                    onChange={(e) => updateConfig({ topK: Number(e.target.value) })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
              </>
            )}

            {node.type === 'table' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Workspace Table
                  </label>
                  <select
                    value={String(cfg.tableId || '')}
                    onChange={(e) => updateConfig({ tableId: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)]'
                  >
                    <option value=''>Select table...</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.rows.length} rows)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Operation
                  </label>
                  <select
                    value={String(cfg.operation || 'query')}
                    onChange={(e) => updateConfig({ operation: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)]'
                  >
                    <option value='query'>Query Rows</option>
                    <option value='insert'>Insert Row</option>
                    <option value='update'>Update Row</option>
                    <option value='delete'>Delete Row</option>
                  </select>
                </div>
                {String(cfg.operation || 'query') === 'insert' && (
                  <div>
                    <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                      Row JSON Template
                    </label>
                    <textarea
                      rows={4}
                      value={String(cfg.rowDataTemplate || '{}')}
                      onChange={(e) => updateConfig({ rowDataTemplate: e.target.value })}
                      className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[11.5px] text-[var(--code-foreground)]'
                    />
                  </div>
                )}
              </>
            )}

            {node.type === 'file' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Operation
                  </label>
                  <select
                    value={String(cfg.operation || 'read')}
                    onChange={(e) => updateConfig({ operation: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)]'
                  >
                    <option value='list'>List Workspace Files</option>
                    <option value='read'>Read File Content</option>
                    <option value='write'>Write / Save File</option>
                  </select>
                </div>
                {String(cfg.operation || 'read') === 'read' && (
                  <div>
                    <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                      Target File
                    </label>
                    <select
                      value={String(cfg.fileId || '')}
                      onChange={(e) => updateConfig({ fileId: e.target.value })}
                      className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)]'
                    >
                      <option value=''>Select file...</option>
                      {files.filter((f) => !f.isBinary).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {String(cfg.operation || 'read') === 'write' && (
                  <>
                    <div>
                      <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                        Filename
                      </label>
                      <input
                        type='text'
                        value={String(cfg.fileName || 'output.md')}
                        onChange={(e) => updateConfig({ fileName: e.target.value })}
                        className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                      />
                    </div>
                    <div>
                      <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                        Content Template
                      </label>
                      <textarea
                        rows={4}
                        value={String(cfg.contentTemplate || '<start.input>')}
                        onChange={(e) => updateConfig({ contentTemplate: e.target.value })}
                        className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[11.5px] text-[var(--code-foreground)]'
                      />
                    </div>
                  </>
                )}
              </>
            )}

            {node.type === 'evaluator' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Evaluation Rubric
                  </label>
                  <textarea
                    rows={3}
                    value={String(cfg.criteria || '')}
                    onChange={(e) => updateConfig({ criteria: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 text-[12px] text-[var(--text-primary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Minimum Pass Score (0-100)
                  </label>
                  <input
                    type='number'
                    min={0}
                    max={100}
                    value={Number(cfg.minScore ?? 70)}
                    onChange={(e) => updateConfig({ minScore: Number(e.target.value) })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Target Output to Score
                  </label>
                  <textarea
                    rows={3}
                    value={String(cfg.targetText || '')}
                    onChange={(e) => updateConfig({ targetText: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
              </>
            )}

            {node.type === 'wait' && (
              <div>
                <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                  Delay (milliseconds, max 5000)
                </label>
                <input
                  type='number'
                  min={50}
                  max={5000}
                  value={Number(cfg.delayMs || 500)}
                  onChange={(e) => updateConfig({ delayMs: Number(e.target.value) })}
                  className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                />
              </div>
            )}

            {node.type === 'response' && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    HTTP Status Code
                  </label>
                  <input
                    type='number'
                    value={Number(cfg.statusCode || 200)}
                    onChange={(e) => updateConfig({ statusCode: Number(e.target.value) })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Response Body Template
                  </label>
                  <textarea
                    rows={5}
                    value={String(cfg.bodyTemplate || '')}
                    onChange={(e) => updateConfig({ bodyTemplate: e.target.value })}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[11.5px] text-[var(--code-foreground)]'
                  />
                </div>
              </>
            )}

            {['slack', 'github', 'notion', 'gmail', 'webhook'].includes(node.type) && (
              <>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Target Destination
                  </label>
                  <input
                    type='text'
                    value={String(cfg.channel || cfg.repo || cfg.database || cfg.to || cfg.endpoint || '')}
                    onChange={(e) => {
                      const key =
                        node.type === 'slack'
                          ? 'channel'
                          : node.type === 'github'
                            ? 'repo'
                            : node.type === 'notion'
                              ? 'database'
                              : node.type === 'gmail'
                                ? 'to'
                                : 'endpoint'
                      updateConfig({ [key]: e.target.value })
                    }}
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)]'
                  />
                </div>
                <div>
                  <label className='mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]'>
                    Message / Payload Template
                  </label>
                  <textarea
                    rows={4}
                    value={String(cfg.messageTemplate || cfg.payloadTemplate || '')}
                    onChange={(e) =>
                      updateConfig(
                        node.type === 'webhook'
                          ? { payloadTemplate: e.target.value }
                          : { messageTemplate: e.target.value }
                      )
                    }
                    className='w-full rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2 font-mono text-[11.5px] text-[var(--code-foreground)]'
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
