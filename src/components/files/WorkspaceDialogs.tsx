import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Blocks,
  BookOpen,
  Database,
  File as FileIcon,
  Folder,
  Home,
  Keyboard,
  Search,
  Table2,
  Workflow,
} from 'lucide-react'
import { Modal } from '@/src/components/ui/OverlayPrimitives'
import type { KnowledgeBaseData } from '@/src/types/knowledge'
import type { WorkspaceFileRecord } from '@/src/types/files'
import type {
  ChatThread,
  IntegrationItem,
  SimWorkspaceSection,
  WorkflowRecord,
  WorkspaceTable,
} from '@/src/types/sim'

interface CommandPaletteModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  workflows: WorkflowRecord[]
  tables: WorkspaceTable[]
  files: WorkspaceFileRecord[]
  knowledgeBases: KnowledgeBaseData[]
  integrations: IntegrationItem[]
  chats: ChatThread[]
  onNavigateSection: (section: SimWorkspaceSection, workflowId?: string | null) => void
  onSelectChat: (chatId: string) => void
  onSelectTable: (tableId: string) => void
  onSelectFile: (file: WorkspaceFileRecord) => void
  onSelectKb: (kb: KnowledgeBaseData) => void
  onSelectIntegration: (integrationId: string) => void
}

export function CommandPaletteModal({
  open,
  onOpenChange,
  workflows,
  tables,
  files,
  knowledgeBases,
  integrations,
  chats,
  onNavigateSection,
  onSelectChat,
  onSelectTable,
  onSelectFile,
  onSelectKb,
  onSelectIntegration,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (open) setQuery('')
  }, [open])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const items: Array<{
      key: string
      group: string
      label: string
      sub?: string
      icon: typeof Workflow
      onSelect: () => void
    }> = []

    const navItems: Array<{ label: string; sec: SimWorkspaceSection; icon: typeof Workflow }> = [
      { label: 'New chat', sec: 'chat', icon: Home },
      { label: 'Integrations & Skills', sec: 'integrations', icon: Blocks },
      { label: 'Tables', sec: 'tables', icon: Table2 },
      { label: 'Files', sec: 'files', icon: Folder },
      { label: 'Knowledge bases', sec: 'knowledge', icon: Database },
      { label: 'Logs', sec: 'logs', icon: Activity },
    ]
    for (const nav of navItems) {
      if (!q || nav.label.toLowerCase().includes(q)) {
        items.push({
          key: `nav-${nav.sec}`,
          group: 'Navigation',
          label: nav.label,
          icon: nav.icon,
          onSelect: () => onNavigateSection(nav.sec),
        })
      }
    }

    for (const wf of workflows) {
      if (!q || wf.name.toLowerCase().includes(q)) {
        items.push({
          key: `wf-${wf.id}`,
          group: 'Workflows',
          label: wf.name,
          sub: `${wf.nodes.length} blocks`,
          icon: Workflow,
          onSelect: () => onNavigateSection('workflows', wf.id),
        })
      }
    }

    for (const tbl of tables) {
      if (!q || tbl.name.toLowerCase().includes(q)) {
        items.push({
          key: `tbl-${tbl.id}`,
          group: 'Tables',
          label: tbl.name,
          sub: `${tbl.rows.length} rows`,
          icon: Table2,
          onSelect: () => onSelectTable(tbl.id),
        })
      }
    }

    for (const kb of knowledgeBases) {
      if (!q || kb.name.toLowerCase().includes(q)) {
        items.push({
          key: `kb-${kb.id}`,
          group: 'Knowledge bases',
          label: kb.name,
          sub: `${kb.documentCount} docs`,
          icon: Database,
          onSelect: () => onSelectKb(kb),
        })
      }
    }

    for (const fl of files.slice(0, 12)) {
      if (!q || fl.name.toLowerCase().includes(q)) {
        items.push({
          key: `fl-${fl.id}`,
          group: 'Files',
          label: fl.name,
          icon: FileIcon,
          onSelect: () => onSelectFile(fl),
        })
      }
    }

    for (const c of chats) {
      if (!q || c.title.toLowerCase().includes(q)) {
        items.push({
          key: `chat-${c.id}`,
          group: 'Chats',
          label: c.title,
          icon: Home,
          onSelect: () => onSelectChat(c.id),
        })
      }
    }

    for (const intg of integrations) {
      if (q && intg.name.toLowerCase().includes(q)) {
        items.push({
          key: `int-${intg.id}`,
          group: 'Integrations',
          label: intg.name,
          sub: intg.connected ? 'Connected' : intg.category,
          icon: Blocks,
          onSelect: () => onSelectIntegration(intg.id),
        })
      }
    }

    return items.slice(0, 24)
  }, [
    query,
    workflows,
    tables,
    files,
    knowledgeBases,
    integrations,
    chats,
    onNavigateSection,
    onSelectChat,
    onSelectTable,
    onSelectFile,
    onSelectKb,
    onSelectIntegration,
  ])

  return (
    <Modal open={open} onOpenChange={onOpenChange} title='Quick Search'>
      <div className='flex flex-col gap-3'>
        <div className='flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2'>
          <Search className='size-4 text-[var(--text-muted)]' />
          <input
            autoFocus
            type='text'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Search workflows, tables, files, knowledge bases, integrations...'
            className='min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
          />
        </div>
        <div className='flex max-h-72 flex-col gap-0.5 overflow-y-auto'>
          {results.length === 0 ? (
            <div className='py-6 text-center text-[13px] text-[var(--text-muted)]'>
              No matching workspace resources.
            </div>
          ) : (
            results.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.key}
                  type='button'
                  onClick={() => {
                    onOpenChange(false)
                    item.onSelect()
                  }}
                  className='flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]'
                >
                  <span className='flex min-w-0 items-center gap-2.5'>
                    <Icon className='size-4 shrink-0 text-[var(--text-icon)]' />
                    <span className='truncate text-[13px] font-medium text-[var(--text-primary)]'>
                      {item.label}
                    </span>
                  </span>
                  <span className='shrink-0 text-[11.5px] text-[var(--text-muted)]'>
                    {item.sub ? `${item.group} · ${item.sub}` : item.group}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>
    </Modal>
  )
}

export function WorkspaceHelpModal({
  open,
  onOpenChange,
  onOpenTemplates,
  onOpenSettings,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenTemplates: () => void
  onOpenSettings: () => void
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title='Sim Studio Help & Shortcuts'
      description='Keyboard shortcuts and workspace documentation.'
    >
      <div className='flex flex-col gap-4'>
        <div className='flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3'>
          <div className='flex items-center gap-2 text-[12px] font-medium text-[var(--text-muted)]'>
            <Keyboard className='size-3.5' />
            <span>Shortcuts</span>
          </div>
          {[
            { label: 'Quick search command palette', keys: '⌘ K' },
            { label: 'Toggle workspace sidebar', keys: '⌘ B' },
            { label: 'Save active file or workflow', keys: '⌘ S' },
            { label: 'Find in Files / Editor', keys: '⌘ F' },
          ].map((row) => (
            <div key={row.label} className='flex items-center justify-between text-[13px]'>
              <span className='text-[var(--text-body)]'>{row.label}</span>
              <kbd className='rounded border border-[var(--border)] bg-[var(--surface-3)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]'>
                {row.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            onClick={() => {
              onOpenChange(false)
              onOpenTemplates()
            }}
            className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
          >
            Browse Workflow Templates
          </button>
          <button
            type='button'
            onClick={() => {
              onOpenChange(false)
              onOpenSettings()
            }}
            className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
          >
            Workspace Settings & API Keys
          </button>
          <a
            href='https://docs.sim.ai'
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
          >
            <BookOpen className='size-3.5' />
            <span>Sim Docs</span>
          </a>
        </div>
      </div>
    </Modal>
  )
}
