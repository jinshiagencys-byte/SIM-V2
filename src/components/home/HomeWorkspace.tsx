import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Database,
  File as FileIcon,
  FolderOpen,
  Paperclip,
  Plus,
  Slash,
  Table2,
  Upload,
  Workflow,
  X,
} from 'lucide-react'
import { uploadFileWithProgress } from '@/src/api/files-client'
import {
  createChatThread,
  sendChatThreadMessage,
} from '@/src/api/sim-client'
import { IntegrationIcon } from '@/src/components/integrations/IntegrationIcon'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import type { KnowledgeBaseData } from '@/src/types/knowledge'
import type { WorkspaceFileRecord } from '@/src/types/files'
import type {
  ChatAttachmentRef,
  ChatThread,
  ReasoningLevel,
  SimWorkspaceSection,
  WorkflowRecord,
  WorkspaceTable,
} from '@/src/types/sim'
import { cn } from '@/src/utils/file-utils'

interface HomeWorkspaceProps {
  ownerDisplayName: string
  activeChat: ChatThread | null
  initialDraft?: string
  workflows: WorkflowRecord[]
  tables: WorkspaceTable[]
  knowledgeBases: KnowledgeBaseData[]
  files: WorkspaceFileRecord[]
  onChatUpdated: (chat: ChatThread) => void
  onSelectChat: (chatId: string | null) => void
  onOpenWorkflow: (workflowId: string) => void
  onOpenTable: (tableId: string) => void
  onOpenIntegration: (integrationId: string) => void
  onNavigateSection: (section: SimWorkspaceSection) => void
  onWorkspaceDataChanged: () => Promise<void>
}

const SLASH_COMMANDS = [
  { cmd: '/workflow', desc: 'Generate a multi-block workflow graph on canvas', fill: '/workflow Build an automated agent that ' },
  { cmd: '/crm', desc: 'Create a CRM table with sample contacts and deals', fill: 'Create a CRM with sample data' },
  { cmd: '/table', desc: 'Query or design a Workspace Table schema', fill: 'Design a Workspace Table for ' },
  { cmd: '/knowledge', desc: 'Search or index documents in Knowledge bases', fill: 'How can I structure a Knowledge Base for ' },
  { cmd: '/slack', desc: 'Create a Slack bot or notification workflow', fill: '/workflow When a critical alert arrives, summarize it with AI and post to Slack ' },
  { cmd: '/gmail', desc: 'Triage incoming Gmail threads with Gemini', fill: '/workflow Read new Gmail messages, classify urgency, and draft a reply ' },
]

function renderFormattedText(text: string) {
  const paragraphs = text.split(/\n{2,}/)
  return (
    <div className='flex flex-col gap-2.5 text-[14px] leading-6 text-[var(--text-primary)]'>
      {paragraphs.map((para, pIdx) => {
        const lines = para.split('\n')
        const isList = lines.every((l) => /^[-*•]\s+/.test(l.trim()) || /^\d+\.\s+/.test(l.trim()))
        if (isList) {
          return (
            <ul key={pIdx} className='flex flex-col gap-1 pl-4'>
              {lines.map((line, lIdx) => (
                <li key={lIdx} className='list-disc text-[var(--text-body)]'>
                  {renderInlineFormatting(line.replace(/^[-*•]\s+|\d+\.\s+/, ''))}
                </li>
              ))}
            </ul>
          )
        }
        return (
          <p key={pIdx} className='whitespace-pre-wrap'>
            {renderInlineFormatting(para)}
          </p>
        )
      })}
    </div>
  )
}

function renderInlineFormatting(segment: string) {
  const tokens = segment.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={idx} className='font-semibold text-[var(--text-primary)]'>
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={idx}
          className='rounded bg-[var(--surface-4)] px-1.5 py-0.5 font-mono text-[12.5px] text-[var(--text-primary)]'
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    return <span key={idx}>{tok}</span>
  })
}

export function HomeWorkspace({
  ownerDisplayName,
  activeChat,
  initialDraft,
  workflows,
  tables,
  knowledgeBases,
  files,
  onChatUpdated,
  onSelectChat,
  onOpenWorkflow,
  onOpenTable,
  onOpenIntegration,
  onWorkspaceDataChanged,
}: HomeWorkspaceProps) {
  const toast = useToast()
  const [prompt, setPrompt] = useState(initialDraft || '')
  const [reasoning, setReasoning] = useState<ReasoningLevel>(activeChat?.reasoningLevel || 'High')
  const [sending, setSending] = useState(false)
  const [attachments, setAttachments] = useState<ChatAttachmentRef[]>([])

  // Popovers
  const [openMenu, setOpenMenu] = useState<'context' | 'files' | 'slash' | 'reasoning' | null>(null)
  const fileUploadRef = useRef<HTMLInputElement>(null)
  const threadEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (initialDraft) setPrompt(initialDraft)
  }, [initialDraft])

  useEffect(() => {
    if (activeChat?.reasoningLevel) setReasoning(activeChat.reasoningLevel)
  }, [activeChat?.id, activeChat?.reasoningLevel])

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeChat?.messages.length, sending])

  const firstName = useMemo(() => {
    const clean = ownerDisplayName.trim()
    if (!clean) return 'there'
    return clean.split(/\s+/)[0]
  }, [ownerDisplayName])

  const toggleAttachment = (att: ChatAttachmentRef) => {
    setAttachments((prev) => {
      const exists = prev.some((x) => x.kind === att.kind && x.id === att.id)
      if (exists) return prev.filter((x) => !(x.kind === att.kind && x.id === att.id))
      return [...prev, att]
    })
  }

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? prompt).trim()
    if (!text || sending) return
    setSending(true)
    setOpenMenu(null)
    if (!overrideText) setPrompt('')

    try {
      let targetChatId = activeChat?.id || null
      if (!targetChatId) {
        const { chat } = await createChatThread({
          title: text.length > 44 ? `${text.slice(0, 44).trim()}...` : text,
          reasoningLevel: reasoning,
        })
        targetChatId = chat.id
        onChatUpdated(chat)
        onSelectChat(chat.id)
      }

      const res = await sendChatThreadMessage(targetChatId, {
        content: text,
        reasoningLevel: reasoning,
        attachments,
      })
      setAttachments([])
      onChatUpdated(res.chat)

      if (res.createdTable || res.createdWorkflow) {
        await onWorkspaceDataChanged()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chat request failed')
    } finally {
      setSending(false)
    }
  }

  const handleUploadAttachment = async (file: File) => {
    try {
      const uploaded = await uploadFileWithProgress(file, null)
      await onWorkspaceDataChanged()
      setAttachments((prev) => [
        ...prev,
        { kind: 'file', id: uploaded.file.id, label: uploaded.file.name },
      ])
      toast.success(`Attached "${uploaded.file.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload attachment')
    }
  }

  const hasMessages = Boolean(activeChat && activeChat.messages.length > 0)

  const composerBlock = (
    <div className='relative w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 pt-3.5 pb-3 shadow-[var(--shadow-subtle)] focus-within:border-[var(--text-subtle)]'>
      {attachments.length > 0 && (
        <div className='mb-2 flex flex-wrap gap-1.5'>
          {attachments.map((att) => (
            <span
              key={`${att.kind}-${att.id}`}
              className='inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-3)] px-2 py-0.5 text-[11.5px] text-[var(--text-primary)]'
            >
              <span className='uppercase text-[10px] text-[var(--text-muted)]'>{att.kind}</span>
              <span className='max-w-[160px] truncate'>{att.label}</span>
              <button
                type='button'
                onClick={() => toggleAttachment(att)}
                className='text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              >
                <X className='size-3' />
              </button>
            </span>
          ))}
        </div>
      )}

      <textarea
        ref={textareaRef}
        rows={hasMessages ? 2 : 3}
        value={prompt}
        onChange={(e) => {
          const val = e.target.value
          setPrompt(val)
          if (val === '/') setOpenMenu('slash')
          else if (openMenu === 'slash' && !val.startsWith('/')) setOpenMenu(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void handleSend()
          }
        }}
        placeholder='Ask Sim to'
        className='w-full resize-none bg-transparent text-[14.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
      />

      <div className='mt-2 flex items-center justify-between'>
        <div className='relative flex items-center gap-1'>
          <button
            type='button'
            title='Attach workspace context'
            onClick={() => setOpenMenu((m) => (m === 'context' ? null : 'context'))}
            className={cn(
              'flex size-7 items-center justify-center rounded-lg text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
              openMenu === 'context' && 'bg-[var(--surface-active)] text-[var(--text-primary)]'
            )}
          >
            <Plus className='size-4' />
          </button>
          <button
            type='button'
            title='Attach file'
            onClick={() => setOpenMenu((m) => (m === 'files' ? null : 'files'))}
            className={cn(
              'flex size-7 items-center justify-center rounded-lg text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
              openMenu === 'files' && 'bg-[var(--surface-active)] text-[var(--text-primary)]'
            )}
          >
            <Paperclip className='size-3.5' />
          </button>
          <button
            type='button'
            title='Slash commands'
            onClick={() => setOpenMenu((m) => (m === 'slash' ? null : 'slash'))}
            className={cn(
              'flex size-7 items-center justify-center rounded-lg text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
              openMenu === 'slash' && 'bg-[var(--surface-active)] text-[var(--text-primary)]'
            )}
          >
            <Slash className='size-3.5' />
          </button>

          {/* Context Picker Popover */}
          {openMenu === 'context' && (
            <div className='absolute bottom-9 left-0 z-30 w-72 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-2 shadow-[var(--shadow-overlay)]'>
              <div className='px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]'>
                Attach Workspace Context
              </div>
              <div className='max-h-56 overflow-y-auto'>
                {workflows.slice(0, 5).map((wf) => (
                  <button
                    key={wf.id}
                    type='button'
                    onClick={() => {
                      toggleAttachment({ kind: 'workflow', id: wf.id, label: wf.name })
                      setOpenMenu(null)
                    }}
                    className='flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                  >
                    <Workflow className='size-3.5 shrink-0 text-[var(--text-icon)]' />
                    <span className='truncate'>{wf.name}</span>
                  </button>
                ))}
                {tables.slice(0, 5).map((tbl) => (
                  <button
                    key={tbl.id}
                    type='button'
                    onClick={() => {
                      toggleAttachment({ kind: 'table', id: tbl.id, label: tbl.name })
                      setOpenMenu(null)
                    }}
                    className='flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                  >
                    <Table2 className='size-3.5 shrink-0 text-[var(--text-icon)]' />
                    <span className='truncate'>{tbl.name}</span>
                  </button>
                ))}
                {knowledgeBases.slice(0, 4).map((kb) => (
                  <button
                    key={kb.id}
                    type='button'
                    onClick={() => {
                      toggleAttachment({ kind: 'kb', id: kb.id, label: kb.name })
                      setOpenMenu(null)
                    }}
                    className='flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                  >
                    <Database className='size-3.5 shrink-0 text-[var(--text-icon)]' />
                    <span className='truncate'>{kb.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* File Attachment Popover */}
          {openMenu === 'files' && (
            <div className='absolute bottom-9 left-8 z-30 w-64 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-2 shadow-[var(--shadow-overlay)]'>
              <button
                type='button'
                onClick={() => {
                  setOpenMenu(null)
                  fileUploadRef.current?.click()
                }}
                className='mb-1 flex w-full items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
              >
                <Upload className='size-3.5' />
                <span>Upload from device...</span>
              </button>
              <div className='px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]'>
                Workspace Files
              </div>
              <div className='max-h-44 overflow-y-auto'>
                {files.slice(0, 8).map((fl) => (
                  <button
                    key={fl.id}
                    type='button'
                    onClick={() => {
                      toggleAttachment({ kind: 'file', id: fl.id, label: fl.name })
                      setOpenMenu(null)
                    }}
                    className='flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                  >
                    <FileIcon className='size-3.5 shrink-0 text-[var(--text-icon)]' />
                    <span className='truncate'>{fl.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Slash Command Popover */}
          {openMenu === 'slash' && (
            <div className='absolute bottom-9 left-14 z-30 w-80 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-1.5 shadow-[var(--shadow-overlay)]'>
              {SLASH_COMMANDS.map((item) => (
                <button
                  key={item.cmd}
                  type='button'
                  onClick={() => {
                    setPrompt(item.fill)
                    setOpenMenu(null)
                    textareaRef.current?.focus()
                  }}
                  className='flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--surface-hover)]'
                >
                  <span className='font-mono text-[12.5px] font-semibold text-[var(--text-primary)]'>
                    {item.cmd}
                  </span>
                  <span className='truncate text-[11.5px] text-[var(--text-muted)]'>{item.desc}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className='relative flex items-center gap-2'>
          <button
            type='button'
            onClick={() => setOpenMenu((m) => (m === 'reasoning' ? null : 'reasoning'))}
            className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          >
            <span>{reasoning}</span>
            <ChevronDown className='size-3 text-[var(--text-icon)]' />
          </button>

          {openMenu === 'reasoning' && (
            <div className='absolute right-10 bottom-9 z-30 w-36 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-1 shadow-[var(--shadow-overlay)]'>
              {(['High', 'Medium', 'Low'] as ReasoningLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type='button'
                  onClick={() => {
                    setReasoning(lvl)
                    setOpenMenu(null)
                  }}
                  className='flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                >
                  <span>{lvl}</span>
                  {reasoning === lvl && <Check className='size-3.5 text-[var(--brand-secondary)]' />}
                </button>
              ))}
            </div>
          )}

          <button
            type='button'
            aria-label='Send message'
            disabled={sending || !prompt.trim()}
            onClick={() => void handleSend()}
            className={cn(
              'flex size-7 items-center justify-center rounded-full transition-colors',
              prompt.trim()
                ? 'bg-[var(--text-primary)] text-[var(--text-inverse)] dark:bg-white dark:text-[var(--bg)]'
                : 'bg-[var(--surface-5)] text-[var(--text-muted)]'
            )}
          >
            <ArrowUp className='size-4' />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      <input
        ref={fileUploadRef}
        type='file'
        className='hidden'
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void handleUploadAttachment(f)
          e.target.value = ''
        }}
      />

      {!hasMessages ? (
        /* Empty New Chat Landing matching Screenshot 1 */
        <div className='flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10'>
          <div className='flex w-full max-w-[660px] flex-col items-center'>
            <h1 className='text-center text-[28px] font-semibold tracking-tight text-[var(--text-primary)]'>
              What should we get done, {firstName}?
            </h1>
            <p className='mt-2 mb-6 text-center text-[13px] text-[var(--text-muted)]'>
              Chat with Sim across your workflows, tables, knowledge bases, and integrations.
            </p>

            {composerBlock}

            {/* Suggested actions list matching Screenshot 1 */}
            <div className='mt-6 w-full'>
              <div className='mb-1.5 px-1 text-[12px] font-medium text-[var(--text-muted)]'>
                Suggested actions
              </div>
              <div className='divide-y divide-[var(--border)]/70 border-t border-b border-[var(--border)]/70'>
                <button
                  type='button'
                  onClick={() => onOpenIntegration('slack')}
                  className='group flex w-full items-center justify-between px-1.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                >
                  <span className='flex items-center gap-3 text-[13.5px] text-[var(--text-primary)]'>
                    <IntegrationIcon id='slack' size='sm' />
                    <span>Integrate with Slack</span>
                  </span>
                  <ArrowRight className='size-3.5 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                </button>

                <button
                  type='button'
                  onClick={() => onOpenIntegration('gmail')}
                  className='group flex w-full items-center justify-between px-1.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                >
                  <span className='flex items-center gap-3 text-[13.5px] text-[var(--text-primary)]'>
                    <IntegrationIcon id='gmail' size='sm' />
                    <span>Integrate with Gmail</span>
                  </span>
                  <ArrowRight className='size-3.5 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                </button>

                <button
                  type='button'
                  disabled={sending}
                  onClick={() => void handleSend('Create a CRM with sample data')}
                  className='group flex w-full items-center justify-between px-1.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                >
                  <span className='flex items-center gap-3 text-[13.5px] text-[var(--text-primary)]'>
                    <Table2 className='size-4 shrink-0 text-[var(--text-icon)]' />
                    <span>Create a CRM with sample data</span>
                  </span>
                  <ArrowRight className='size-3.5 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                </button>

                <button
                  type='button'
                  disabled={sending}
                  onClick={() => void handleSend('Link GitHub pull requests to Jira tickets')}
                  className='group flex w-full items-center justify-between px-1.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]'
                >
                  <span className='flex items-center gap-3 text-[13.5px] text-[var(--text-primary)]'>
                    <IntegrationIcon id='github' size='sm' />
                    <span>Link GitHub pull requests to Jira tickets</span>
                  </span>
                  <ArrowRight className='size-3.5 text-[var(--text-icon)] transition-transform group-hover:translate-x-0.5' />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Persistent Chat Thread */
        <>
          <header className='flex min-h-[48px] items-center justify-between border-b border-[var(--border)] px-5'>
            <div className='truncate text-[13.5px] font-medium text-[var(--text-primary)]'>
              {activeChat?.title}
            </div>
            <button
              type='button'
              onClick={() => onSelectChat(null)}
              className='rounded-lg border border-[var(--border)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
            >
              New chat
            </button>
          </header>

          <div className='flex-1 overflow-y-auto px-6 py-6'>
            <div className='mx-auto flex max-w-[700px] flex-col gap-6'>
              {activeChat?.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col gap-1.5',
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  )}
                >
                  {msg.role === 'user' ? (
                    <div className='max-w-[85%] rounded-2xl border border-[var(--border)] bg-[var(--surface-3)] px-4 py-2.5 text-[14px] text-[var(--text-primary)]'>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className='mb-1.5 flex flex-wrap gap-1'>
                          {msg.attachments.map((att) => (
                            <span
                              key={`${att.kind}-${att.id}`}
                              className='inline-flex items-center gap-1 rounded bg-[var(--surface-4)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]'
                            >
                              <FolderOpen className='size-3' />
                              {att.label}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className='whitespace-pre-wrap'>{msg.content}</div>
                    </div>
                  ) : (
                    <div className='w-full rounded-xl border border-[var(--border)]/60 bg-[var(--surface-1)] p-4'>
                      {renderFormattedText(msg.content)}
                      {msg.action && (
                        <div className='mt-3 pt-2.5 border-t border-[var(--border)]/60'>
                          <button
                            type='button'
                            onClick={() => {
                              if (msg.action?.type === 'open_workflow') onOpenWorkflow(msg.action.id)
                              else if (msg.action?.type === 'open_table') onOpenTable(msg.action.id)
                              else if (msg.action?.type === 'open_integration')
                                onOpenIntegration(msg.action.id)
                            }}
                            className='inline-flex items-center gap-1.5 rounded-lg bg-[var(--text-primary)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] dark:bg-white dark:text-[var(--bg)]'
                          >
                            <span>{msg.action.label}</span>
                            <ArrowRight className='size-3.5' />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {sending && (
                <div className='rounded-xl border border-[var(--border)]/60 bg-[var(--surface-1)] px-4 py-3 text-[13px] text-[var(--text-muted)]'>
                  Thinking ({reasoning})...
                </div>
              )}
              <div ref={threadEndRef} />
            </div>
          </div>

          <div className='border-t border-[var(--border)] px-6 py-3'>
            <div className='mx-auto max-w-[700px]'>{composerBlock}</div>
          </div>
        </>
      )}
    </div>
  )
}
