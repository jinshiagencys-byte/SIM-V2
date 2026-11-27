import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react'
import {
  connectIntegration,
  createSkill,
  createWorkflow,
  deleteSkill,
  disconnectIntegration,
  patchSkill,
  testIntegration,
} from '@/src/api/sim-client'
import { IntegrationIcon } from '@/src/components/integrations/IntegrationIcon'
import { Modal, useToast } from '@/src/components/ui/OverlayPrimitives'
import type {
  AgentSkill,
  BlockType,
  IntegrationCategory,
  IntegrationItem,
} from '@/src/types/sim'
import { cn } from '@/src/utils/file-utils'

interface IntegrationsWorkspaceProps {
  integrations: IntegrationItem[]
  skills: AgentSkill[]
  onIntegrationsChanged: () => Promise<void>
  onSkillsChanged: () => Promise<void>
  onExploreInChat: (prompt?: string) => void
  onOpenWorkflow: (workflowId: string) => void
  onWorkflowsChanged: () => Promise<void>
  initialFocusId?: string | null
  onClearFocusId?: () => void
}

const CATEGORIES: Array<'All' | IntegrationCategory> = [
  'All',
  'Communication',
  'Productivity',
  'Engineering',
  'CRM',
  'Data',
]

// 3 rows x 16 cols grid matching the Sim Studio Integrations banner mosaic
const MOSAIC_SLOTS: Array<{ row: number; col: number; id: string }> = [
  { row: 0, col: 1, id: 'slack' },
  { row: 0, col: 4, id: 'outlook' },
  { row: 0, col: 7, id: 'notion' },
  { row: 0, col: 9, id: 'linear' },
  { row: 0, col: 12, id: 'jira' },
  { row: 0, col: 14, id: 'google_calendar' },
  { row: 1, col: 2, id: 'airtable' },
  { row: 1, col: 6, id: 'hubspot' },
  { row: 1, col: 10, id: 'salesforce' },
  { row: 1, col: 13, id: 'microsoft_teams' },
  { row: 2, col: 3, id: 'google_sheets' },
  { row: 2, col: 5, id: 'asana' },
  { row: 2, col: 7, id: 'zendesk' },
  { row: 2, col: 11, id: 'dropbox' },
]

export function IntegrationsWorkspace({
  integrations,
  skills,
  onIntegrationsChanged,
  onSkillsChanged,
  onExploreInChat,
  onOpenWorkflow,
  onWorkflowsChanged,
  initialFocusId,
  onClearFocusId,
}: IntegrationsWorkspaceProps) {
  const toast = useToast()
  const [activeTab, setActiveTab] = useState<'integrations' | 'skills'>('integrations')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'All' | IntegrationCategory>('All')

  // Integration connect/config modal
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedIntegration = useMemo(
    () => integrations.find((i) => i.id === selectedId) || null,
    [integrations, selectedId]
  )
  const [connLabel, setConnLabel] = useState('')
  const [connConfig, setConnConfig] = useState<Record<string, string>>({})
  const [savingConn, setSavingConn] = useState(false)
  const [testingConn, setTestingConn] = useState(false)

  // Skills modal
  const [skillModalOpen, setSkillModalOpen] = useState(false)
  const [editingSkill, setEditingSkill] = useState<AgentSkill | null>(null)
  const [skillName, setSkillName] = useState('')
  const [skillDesc, setSkillDesc] = useState('')
  const [skillInstructions, setSkillInstructions] = useState('')
  const [skillTools, setSkillTools] = useState('')
  const [skillSearch, setSkillSearch] = useState('')

  const openIntegrationModal = useCallback((item: IntegrationItem) => {
    setSelectedId(item.id)
    setConnLabel(item.connectionLabel || `${item.name} Workspace`)
    setConnConfig({ ...item.config })
  }, [])

  useEffect(() => {
    if (!initialFocusId) return
    const match = integrations.find((i) => i.id === initialFocusId)
    if (match) {
      openIntegrationModal(match)
      onClearFocusId?.()
    }
  }, [initialFocusId, integrations, openIntegrationModal, onClearFocusId])

  const filteredIntegrations = useMemo(() => {
    const q = search.trim().toLowerCase()
    return integrations.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [integrations, search, categoryFilter])

  const connectedList = useMemo(
    () => filteredIntegrations.filter((i) => i.connected),
    [filteredIntegrations]
  )

  const featuredList = useMemo(
    () => filteredIntegrations.filter((i) => i.featured),
    [filteredIntegrations]
  )

  const otherList = useMemo(
    () => filteredIntegrations.filter((i) => !i.featured),
    [filteredIntegrations]
  )

  const filteredSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase()
    if (!q) return skills
    return skills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.instructions.toLowerCase().includes(q)
    )
  }, [skills, skillSearch])

  const handleSaveConnection = async () => {
    if (!selectedIntegration || savingConn) return
    setSavingConn(true)
    try {
      await connectIntegration(selectedIntegration.id, {
        connectionLabel: connLabel.trim() || `${selectedIntegration.name} Connection`,
        config: connConfig,
      })
      await onIntegrationsChanged()
      toast.success(`Connected ${selectedIntegration.name}`)
      setSelectedId(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Connection failed')
    } finally {
      setSavingConn(false)
    }
  }

  const handleDisconnect = async () => {
    if (!selectedIntegration || savingConn) return
    setSavingConn(true)
    try {
      await disconnectIntegration(selectedIntegration.id)
      await onIntegrationsChanged()
      toast.success(`Disconnected ${selectedIntegration.name}`)
      setSelectedId(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Disconnect failed')
    } finally {
      setSavingConn(false)
    }
  }

  const handleTest = async () => {
    if (!selectedIntegration || testingConn) return
    setTestingConn(true)
    try {
      const res = await testIntegration(selectedIntegration.id)
      toast.success(`${res.message} (${res.latencyMs}ms)`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Connection test failed')
    } finally {
      setTestingConn(false)
    }
  }

  const handleCreateWorkflowForIntegration = async (item: IntegrationItem) => {
    const blockType: BlockType =
      item.id === 'slack'
        ? 'slack'
        : item.id === 'gmail'
          ? 'gmail'
          : item.id === 'github'
            ? 'github'
            : item.id === 'notion'
              ? 'notion'
              : 'api'
    const startId = `node_${Date.now().toString(36)}_1`
    const agentId = `node_${Date.now().toString(36)}_2`
    const targetId = `node_${Date.now().toString(36)}_3`
    const { workflow } = await createWorkflow({
      name: `${item.name} Automation`,
      description: `Automated agent pipeline integrated with ${item.name}.`,
      color: '#33b4ff',
      nodes: [
        {
          id: startId,
          type: 'starter',
          name: 'start',
          position: { x: 80, y: 180 },
          enabled: true,
          config: {
            triggerType: 'manual',
            sampleInput: `Run ${item.name} sync task for priority workspace updates.`,
          },
        },
        {
          id: agentId,
          type: 'agent',
          name: 'orchestrator_agent',
          position: { x: 400, y: 180 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt: `You are an automation assistant preparing a structured payload for ${item.name}.`,
            userPrompt: '<start.input>',
            structuredOutput: false,
          },
        },
        {
          id: targetId,
          type: blockType,
          name: `${item.id}_action`,
          position: { x: 740, y: 180 },
          enabled: true,
          config:
            blockType === 'api'
              ? {
                  method: 'POST',
                  url: `https://api.${item.id}.example.com/v1/events`,
                  body: '{"summary": "<orchestrator_agent.content>"}',
                }
              : {
                  channel: '#agents-alerts',
                  message: '<orchestrator_agent.content>',
                },
        },
      ],
      edges: [
        { id: `edge_${Date.now()}_1`, source: startId, sourceHandle: 'out', target: agentId, targetHandle: 'in' },
        { id: `edge_${Date.now()}_2`, source: agentId, sourceHandle: 'out', target: targetId, targetHandle: 'in' },
      ],
    })
    await onWorkflowsChanged()
    setSelectedId(null)
    toast.success(`Created "${workflow.name}"`)
    onOpenWorkflow(workflow.id)
  }

  const openSkillEditor = (skill?: AgentSkill) => {
    if (skill) {
      setEditingSkill(skill)
      setSkillName(skill.name)
      setSkillDesc(skill.description)
      setSkillInstructions(skill.instructions)
      setSkillTools(skill.tools.join(', '))
    } else {
      setEditingSkill(null)
      setSkillName('')
      setSkillDesc('')
      setSkillInstructions('')
      setSkillTools('knowledge_search, table_query')
    }
    setSkillModalOpen(true)
  }

  const handleSaveSkill = async () => {
    if (!skillName.trim()) return
    const tools = skillTools
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    try {
      if (editingSkill) {
        await patchSkill(editingSkill.id, {
          name: skillName.trim(),
          description: skillDesc.trim(),
          instructions: skillInstructions.trim(),
          tools,
        })
        toast.success(`Updated skill "${skillName.trim()}"`)
      } else {
        await createSkill({
          name: skillName.trim(),
          description: skillDesc.trim(),
          instructions: skillInstructions.trim(),
          tools,
        })
        toast.success(`Created skill "${skillName.trim()}"`)
      }
      setSkillModalOpen(false)
      await onSkillsChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save skill')
    }
  }

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-[var(--bg)]'>
      <div className='mx-auto w-full max-w-[920px] px-6 py-5'>
        {/* Top Tabs matching Sim Studio screenshot */}
        <div className='mb-5 flex items-center gap-1.5'>
          <button
            type='button'
            onClick={() => setActiveTab('integrations')}
            className={cn(
              'rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors',
              activeTab === 'integrations'
                ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-body)]'
            )}
          >
            Integrations
          </button>
          <button
            type='button'
            onClick={() => setActiveTab('skills')}
            className={cn(
              'rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors',
              activeTab === 'skills'
                ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-body)]'
            )}
          >
            Skills
          </button>
        </div>

        {activeTab === 'integrations' ? (
          <div className='flex flex-col gap-6'>
            {/* Mosaic Tile Banner */}
            <div className='relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]'>
              <div className='grid grid-cols-[repeat(16,minmax(0,1fr))] border-collapse'>
                {Array.from({ length: 3 }).map((_, rIdx) =>
                  Array.from({ length: 16 }).map((__, cIdx) => {
                    const slot = MOSAIC_SLOTS.find((s) => s.row === rIdx && s.col === cIdx)
                    const isCornerActionArea = rIdx === 2 && cIdx >= 13
                    return (
                      <div
                        key={`${rIdx}-${cIdx}`}
                        className={cn(
                          'flex h-[54px] items-center justify-center border-r border-b border-[var(--border)]/50',
                          cIdx === 15 && 'border-r-0',
                          rIdx === 2 && 'border-b-0',
                          isCornerActionArea && 'bg-[var(--bg)]/45'
                        )}
                      >
                        {slot ? (
                          <button
                            type='button'
                            title={integrations.find((i) => i.id === slot.id)?.name}
                            onClick={() => {
                              const found = integrations.find((i) => i.id === slot.id)
                              if (found) openIntegrationModal(found)
                            }}
                            className='transition-transform duration-150 hover:scale-110'
                          >
                            <IntegrationIcon id={slot.id} size='md' />
                          </button>
                        ) : null}
                      </div>
                    )
                  })
                )}
              </div>

              <button
                type='button'
                onClick={() =>
                  onExploreInChat('Which integrations should I connect to automate support triage and CRM sync?')
                }
                className='absolute right-3 bottom-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] shadow-xs transition-colors hover:bg-[var(--surface-hover)]'
              >
                <span>Explore in chat</span>
                <ArrowRight className='size-3.5 text-[var(--text-icon)]' />
              </button>
            </div>

            {/* Search & Category Filter */}
            <div className='flex items-center gap-2'>
              <div className='flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 focus-within:border-[var(--text-subtle)]'>
                <Search className='size-3.5 shrink-0 text-[var(--text-muted)]' />
                <input
                  type='text'
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder='Search integrations...'
                  className='min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
                />
              </div>
              <div className='relative shrink-0'>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'All' | IntegrationCategory)}
                  className='appearance-none rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-2 pr-7 pl-3 text-[13px] font-medium text-[var(--text-primary)] outline-none hover:bg-[var(--surface-hover)]'
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <ChevronDown className='pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-[var(--text-icon)]' />
              </div>
            </div>

            {/* Connected Section */}
            {connectedList.length > 0 && (
              <section className='flex flex-col gap-2.5'>
                <h2 className='border-b border-[var(--border)] pb-2 text-[12px] font-medium text-[var(--text-muted)]'>
                  Connected
                </h2>
                <div className='flex flex-col gap-1'>
                  {connectedList.map((item) => (
                    <button
                      key={`conn-${item.id}`}
                      type='button'
                      onClick={() => openIntegrationModal(item)}
                      className='group flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                    >
                      <div className='flex min-w-0 items-center gap-3.5'>
                        <IntegrationIcon id={item.id} size='md' />
                        <div className='min-w-0'>
                          <div className='truncate text-[13.5px] font-medium text-[var(--text-primary)]'>
                            {item.connectionLabel || item.name}
                          </div>
                          <div className='truncate text-[12px] text-[var(--text-muted)]'>
                            {item.name} integration
                          </div>
                        </div>
                      </div>
                      <ArrowRight className='size-4 shrink-0 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Featured Section */}
            {featuredList.length > 0 && (
              <section className='flex flex-col gap-2.5'>
                <h2 className='border-b border-[var(--border)] pb-2 text-[12px] font-medium text-[var(--text-muted)]'>
                  Featured
                </h2>
                <div className='grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2'>
                  {featuredList.map((item) => (
                    <button
                      key={item.id}
                      type='button'
                      onClick={() => openIntegrationModal(item)}
                      className='group flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                    >
                      <div className='flex min-w-0 items-center gap-3.5'>
                        <IntegrationIcon id={item.id} size='md' />
                        <div className='min-w-0'>
                          <div className='flex items-center gap-2'>
                            <span className='truncate text-[13.5px] font-medium text-[var(--text-primary)]'>
                              {item.name}
                            </span>
                            {item.connected && (
                              <Check className='size-3.5 shrink-0 text-[var(--brand-accent)]' />
                            )}
                          </div>
                          <div className='truncate text-[12px] text-[var(--text-muted)]'>
                            {item.description}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className='size-4 shrink-0 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* All Integrations */}
            {otherList.length > 0 && (
              <section className='flex flex-col gap-2.5 pb-6'>
                <h2 className='border-b border-[var(--border)] pb-2 text-[12px] font-medium text-[var(--text-muted)]'>
                  All
                </h2>
                <div className='grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2'>
                  {otherList.map((item) => (
                    <button
                      key={item.id}
                      type='button'
                      onClick={() => openIntegrationModal(item)}
                      className='group flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                    >
                      <div className='flex min-w-0 items-center gap-3.5'>
                        <IntegrationIcon id={item.id} size='md' />
                        <div className='min-w-0'>
                          <div className='flex items-center gap-2'>
                            <span className='truncate text-[13.5px] font-medium text-[var(--text-primary)]'>
                              {item.name}
                            </span>
                            {item.connected && (
                              <Check className='size-3.5 shrink-0 text-[var(--brand-accent)]' />
                            )}
                          </div>
                          <div className='truncate text-[12px] text-[var(--text-muted)]'>
                            {item.description}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className='size-4 shrink-0 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* Skills Tab */
          <div className='flex flex-col gap-5'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <div className='flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2'>
                <Search className='size-3.5 text-[var(--text-muted)]' />
                <input
                  type='text'
                  value={skillSearch}
                  onChange={(e) => setSkillSearch(e.target.value)}
                  placeholder='Search agent skills...'
                  className='min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
                />
              </div>
              <button
                type='button'
                onClick={() => openSkillEditor()}
                className='inline-flex items-center gap-1.5 rounded-lg bg-[var(--text-primary)] px-3 py-2 text-[12.5px] font-medium text-[var(--text-inverse)] dark:bg-white dark:text-[var(--bg)]'
              >
                <Plus className='size-3.5' />
                <span>New skill</span>
              </button>
            </div>

            <div className='flex flex-col gap-2.5'>
              {filteredSkills.map((skill) => (
                <div
                  key={skill.id}
                  className='flex items-start justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4'
                >
                  <div className='min-w-0 flex-1'>
                    <div className='flex items-center gap-2'>
                      <Sparkles className='size-3.5 shrink-0 text-[var(--brand-secondary)]' />
                      <button
                        type='button'
                        onClick={() => openSkillEditor(skill)}
                        className='truncate text-left text-[13.5px] font-semibold text-[var(--text-primary)] hover:underline'
                      >
                        {skill.name}
                      </button>
                    </div>
                    <p className='mt-1 text-[12.5px] text-[var(--text-secondary)]'>
                      {skill.description}
                    </p>
                    <p className='mt-2 rounded-lg border border-[var(--border)]/70 bg-[var(--bg)] px-2.5 py-2 font-mono text-[11.5px] text-[var(--text-muted)]'>
                      {skill.instructions}
                    </p>
                  </div>
                  <div className='flex shrink-0 items-center gap-2'>
                    <button
                      type='button'
                      onClick={async () => {
                        await patchSkill(skill.id, { enabled: !skill.enabled })
                        await onSkillsChanged()
                      }}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                        skill.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                          : 'border-[var(--border)] text-[var(--text-muted)]'
                      )}
                    >
                      {skill.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      type='button'
                      title='Delete skill'
                      onClick={async () => {
                        await deleteSkill(skill.id)
                        await onSkillsChanged()
                        toast.success(`Deleted "${skill.name}"`)
                      }}
                      className='rounded-lg p-1.5 text-[var(--text-icon)] hover:bg-red-500/10 hover:text-red-500'
                    >
                      <Trash2 className='size-3.5' />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Integration Connect / Configure Modal */}
      <Modal
        open={Boolean(selectedIntegration)}
        onOpenChange={(open) => !open && setSelectedId(null)}
        title={selectedIntegration ? `${selectedIntegration.name} Integration` : 'Integration'}
        description={selectedIntegration?.description}
        footer={
          selectedIntegration ? (
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                {selectedIntegration.connected && (
                  <button
                    type='button'
                    disabled={savingConn}
                    onClick={() => void handleDisconnect()}
                    className='rounded-lg border border-red-500/40 px-3 py-1.5 text-[12px] font-medium text-red-500 hover:bg-red-500/10'
                  >
                    Disconnect
                  </button>
                )}
                <button
                  type='button'
                  disabled={testingConn}
                  onClick={() => void handleTest()}
                  className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                >
                  {testingConn ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type='button'
                  onClick={() => void handleCreateWorkflowForIntegration(selectedIntegration)}
                  className='inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                >
                  <Workflow className='size-3.5' />
                  <span>New Workflow</span>
                </button>
              </div>

              <button
                type='button'
                disabled={savingConn}
                onClick={() => void handleSaveConnection()}
                className='rounded-lg bg-[var(--text-primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] dark:bg-white dark:text-[var(--bg)]'
              >
                {savingConn ? 'Saving...' : selectedIntegration.connected ? 'Save Changes' : 'Connect'}
              </button>
            </div>
          ) : null
        }
      >
        {selectedIntegration && (
          <div className='flex flex-col gap-3'>
            <div className='flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3'>
              <IntegrationIcon id={selectedIntegration.id} size='lg' />
              <div>
                <div className='text-[13.5px] font-semibold text-[var(--text-primary)]'>
                  {selectedIntegration.name}
                </div>
                <div className='text-[12px] text-[var(--text-muted)]'>
                  {selectedIntegration.connected
                    ? `Connected · ${selectedIntegration.connectionLabel}`
                    : `Category: ${selectedIntegration.category}`}
                </div>
              </div>
            </div>

            <div>
              <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
                Connection Label
              </label>
              <input
                type='text'
                value={connLabel}
                onChange={(e) => setConnLabel(e.target.value)}
                placeholder={`${selectedIntegration.name} Workspace`}
                className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none'
              />
            </div>

            {selectedIntegration.fields.map((field) => (
              <div key={field.key}>
                <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
                  {field.label}
                </label>
                <input
                  type={field.isSecret ? 'password' : 'text'}
                  value={connConfig[field.key] ?? ''}
                  onChange={(e) =>
                    setConnConfig((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  placeholder={field.placeholder}
                  className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[12.5px] text-[var(--text-primary)] outline-none'
                />
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Create / Edit Skill Modal */}
      <Modal
        open={skillModalOpen}
        onOpenChange={setSkillModalOpen}
        title={editingSkill ? 'Edit Skill' : 'New Agent Skill'}
        description='Reusable instructions and tool presets attached to Sim agents.'
        footer={
          <div className='flex justify-end gap-2'>
            <button
              type='button'
              onClick={() => setSkillModalOpen(false)}
              className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)]'
            >
              Cancel
            </button>
            <button
              type='button'
              disabled={!skillName.trim()}
              onClick={() => void handleSaveSkill()}
              className='rounded-lg bg-[var(--text-primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] disabled:opacity-45 dark:bg-white dark:text-[var(--bg)]'
            >
              Save Skill
            </button>
          </div>
        }
      >
        <div className='flex flex-col gap-3'>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Skill Name
            </label>
            <input
              type='text'
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              placeholder='e.g. Support SLA Auditor'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none'
            />
          </div>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Description
            </label>
            <input
              type='text'
              value={skillDesc}
              onChange={(e) => setSkillDesc(e.target.value)}
              placeholder='Short summary of when agents use this skill'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none'
            />
          </div>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              System Instructions
            </label>
            <textarea
              rows={4}
              value={skillInstructions}
              onChange={(e) => setSkillInstructions(e.target.value)}
              placeholder='Step-by-step reasoning and output rules...'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[12px] text-[var(--text-primary)] outline-none'
            />
          </div>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Allowed Tools (comma-separated)
            </label>
            <input
              type='text'
              value={skillTools}
              onChange={(e) => setSkillTools(e.target.value)}
              placeholder='knowledge_search, table_query, slack_post'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[12.5px] text-[var(--text-primary)] outline-none'
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
