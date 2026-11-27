import { useMemo, useState } from 'react'
import { ArrowRight, LayoutTemplate, Search } from 'lucide-react'
import { cloneTemplate } from '@/src/api/sim-client'
import { BLOCK_BY_TYPE } from '@/src/components/workflows/block-catalog'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import type { WorkflowTemplate } from '@/src/types/sim'
import { cn } from '@/src/utils/file-utils'

interface TemplatesWorkspaceProps {
  templates: WorkflowTemplate[]
  onClonedWorkflow: (workflowId: string) => Promise<void>
}

const CATEGORIES: Array<'All' | WorkflowTemplate['category']> = [
  'All',
  'Agents',
  'RAG',
  'Automation',
  'Evaluation',
  'Data',
]

export function TemplatesWorkspace({ templates, onClonedWorkflow }: TemplatesWorkspaceProps) {
  const toast = useToast()
  const [category, setCategory] = useState<'All' | WorkflowTemplate['category']>('All')
  const [search, setSearch] = useState('')
  const [cloningId, setCloningId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return templates.filter((t) => {
      if (category !== 'All' && t.category !== category) return false
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [templates, category, search])

  const handleUseTemplate = async (tpl: WorkflowTemplate) => {
    setCloningId(tpl.id)
    try {
      const { workflow } = await cloneTemplate(tpl.id)
      toast.success(`Created "${workflow.name}" from template`)
      await onClonedWorkflow(workflow.id)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clone template')
    } finally {
      setCloningId(null)
    }
  }

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      <header className='flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-1)] px-5 py-3'>
        <div className='flex items-center gap-2.5'>
          <LayoutTemplate className='size-4 text-[var(--text-icon)]' />
          <h1 className='text-[15px] font-semibold text-[var(--text-primary)]'>Templates</h1>
        </div>
        <div className='flex items-center gap-2'>
          <div className='flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1'>
            <Search className='size-3.5 text-[var(--text-muted)]' />
            <input
              type='text'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search templates...'
              className='w-44 bg-transparent text-[12.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
            />
          </div>
        </div>
      </header>

      <div className='flex-1 overflow-y-auto px-6 py-6'>
        <div className='mx-auto flex max-w-[1120px] flex-col gap-5'>
          {/* Category Filter Tabs */}
          <div className='flex flex-wrap items-center gap-1 rounded-lg bg-[var(--surface-3)] p-1 self-start'>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type='button'
                onClick={() => setCategory(cat)}
                className={cn(
                  'rounded-md px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0',
                  category === cat
                    ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Grid */}
          <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3'>
            {filtered.map((tpl) => (
              <div
                key={tpl.id}
                className='flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4 transition-colors hover:border-[var(--text-subtle)]'
              >
                <div>
                  <div className='flex items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]'>
                    <span>{tpl.category}</span>
                    <span className='font-mono tabular-nums'>{tpl.nodes.length} blocks</span>
                  </div>
                  <h2 className='mt-2 text-[14.5px] font-semibold text-[var(--text-primary)]'>
                    {tpl.name}
                  </h2>
                  <p className='mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]'>
                    {tpl.description}
                  </p>

                  {/* Block Chain Icons */}
                  <div className='mt-4 flex flex-wrap items-center gap-1.5'>
                    {tpl.nodes.slice(0, 6).map((n, idx) => {
                      const def = BLOCK_BY_TYPE.get(n.type)
                      if (!def) return null
                      const Icon = def.icon
                      return (
                        <span
                          key={n.id}
                          title={`${n.name} (${def.label})`}
                          className='inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]'
                        >
                          {idx > 0 && <span aria-hidden='true'>→</span>}
                          <span
                            style={{ backgroundColor: def.color }}
                            className='flex size-5 items-center justify-center rounded text-white'
                          >
                            <Icon className='size-3' />
                          </span>
                        </span>
                      )
                    })}
                  </div>
                </div>

                <button
                  type='button'
                  disabled={cloningId === tpl.id}
                  onClick={() => void handleUseTemplate(tpl)}
                  className='mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50'
                >
                  <span>{cloningId === tpl.id ? 'Cloning...' : 'Use Template'}</span>
                  <ArrowRight className='size-3.5' />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
