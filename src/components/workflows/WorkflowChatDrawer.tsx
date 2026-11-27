import { useState } from 'react'
import { Bot, Play, Send, Wand2, X } from 'lucide-react'
import { sendCopilotMessage } from '@/src/api/sim-client'
import type { ExecutionLog, WorkflowEdge, WorkflowNode, WorkflowRecord } from '@/src/types/sim'
import { cn } from '@/src/utils/file-utils'

interface ChatItem {
  id: string
  role: 'user' | 'assistant'
  content: string
  meta?: string
  generatedWorkflow?: {
    name: string
    description: string
    nodes: WorkflowNode[]
    edges: WorkflowEdge[]
  } | null
}

interface WorkflowChatDrawerProps {
  workflow: WorkflowRecord
  running: boolean
  onRunWithInput: (input: string) => Promise<ExecutionLog | null>
  onApplyGeneratedGraph: (graph: {
    name: string
    description: string
    nodes: WorkflowNode[]
    edges: WorkflowEdge[]
  }) => void
  onClose: () => void
}

export function WorkflowChatDrawer({
  workflow,
  running,
  onRunWithInput,
  onApplyGeneratedGraph,
  onClose,
}: WorkflowChatDrawerProps) {
  const [mode, setMode] = useState<'chat' | 'copilot'>('chat')
  const [input, setInput] = useState('')
  const [copilotBusy, setCopilotBusy] = useState(false)
  const [chatItems, setChatItems] = useState<ChatItem[]>([
    {
      id: 'init_chat',
      role: 'assistant',
      content: `Send a test message to execute "${workflow.name}" end-to-end and inspect the final response.`,
    },
  ])
  const [copilotItems, setCopilotItems] = useState<ChatItem[]>([
    {
      id: 'init_cop',
      role: 'assistant',
      content:
        'Describe a workflow you want to build or ask how to wire blocks, prompts, conditions, or knowledge bases.',
    },
  ])

  const items = mode === 'chat' ? chatItems : copilotItems
  const busy = mode === 'chat' ? running : copilotBusy

  const handleSubmit = async () => {
    const trimmed = input.trim()
    if (!trimmed || busy) return
    setInput('')
    const userMsg: ChatItem = { id: `u_${Date.now()}`, role: 'user', content: trimmed }

    if (mode === 'chat') {
      setChatItems((prev) => [...prev, userMsg])
      const log = await onRunWithInput(trimmed)
      if (!log) return
      const textOut =
        typeof log.output === 'string'
          ? log.output
          : log.output && typeof log.output === 'object'
            ? (log.output as Record<string, unknown>).reply
              ? String((log.output as Record<string, unknown>).reply)
              : (log.output as Record<string, unknown>).content
                ? String((log.output as Record<string, unknown>).content)
                : JSON.stringify(log.output, null, 2)
            : log.error || 'Completed with empty output.'
      setChatItems((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: log.status === 'error' ? `Error: ${log.error}` : textOut,
          meta: `${log.spans.length} blocks · ${log.durationMs}ms${log.totalTokens ? ` · ${log.totalTokens} tokens` : ''}`,
        },
      ])
    } else {
      setCopilotItems((prev) => [...prev, userMsg])
      setCopilotBusy(true)
      try {
        const res = await sendCopilotMessage({
          message: trimmed,
          mode: 'assist',
          workflow,
        })
        setCopilotItems((prev) => [
          ...prev,
          {
            id: `c_${Date.now()}`,
            role: 'assistant',
            content: res.reply,
            generatedWorkflow: res.generatedWorkflow,
          },
        ])
      } catch (err) {
        setCopilotItems((prev) => [
          ...prev,
          {
            id: `c_err_${Date.now()}`,
            role: 'assistant',
            content: err instanceof Error ? err.message : 'Copilot request failed',
          },
        ])
      } finally {
        setCopilotBusy(false)
      }
    }
  }

  return (
    <aside className='flex h-full w-[350px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface-1)]'>
      <div className='flex items-center justify-between border-b border-[var(--border)] px-3 py-2'>
        <div className='flex items-center gap-1 rounded-lg bg-[var(--surface-3)] p-0.5'>
          <button
            type='button'
            onClick={() => setMode('chat')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
              mode === 'chat'
                ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <Play className='size-3' />
            <span>Test Chat</span>
          </button>
          <button
            type='button'
            onClick={() => setMode('copilot')}
            className={cn(
              'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
              mode === 'copilot'
                ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <Wand2 className='size-3' />
            <span>Copilot</span>
          </button>
        </div>
        <button
          type='button'
          onClick={onClose}
          className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
        >
          <X className='size-3.5' />
        </button>
      </div>

      {/* Messages */}
      <div className='flex flex-1 flex-col gap-3 overflow-y-auto p-3'>
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'flex flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-[12.5px] leading-relaxed',
              item.role === 'user'
                ? 'ml-6 border-[var(--brand-secondary)]/30 bg-[var(--brand-secondary)]/10 text-[var(--text-primary)]'
                : 'mr-2 border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-body)]'
            )}
          >
            <div className='flex items-center justify-between text-[11px] text-[var(--text-muted)]'>
              <span className='flex items-center gap-1 font-medium'>
                {item.role === 'assistant' && <Bot className='size-3' />}
                {item.role === 'user' ? 'You' : mode === 'chat' ? 'Workflow Output' : 'Sim Copilot'}
              </span>
              {item.meta && <span className='font-mono tabular-nums'>{item.meta}</span>}
            </div>
            <div className='whitespace-pre-wrap break-words'>{item.content}</div>
            {item.generatedWorkflow && (
              <button
                type='button'
                onClick={() => onApplyGeneratedGraph(item.generatedWorkflow!)}
                className='mt-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--surface-inverted)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-inverse)] hover:bg-[var(--surface-inverted-hover)]'
              >
                <Wand2 className='size-3.5' />
                <span>Apply {item.generatedWorkflow.nodes.length} Blocks to Canvas</span>
              </button>
            )}
          </div>
        ))}
        {busy && (
          <div className='rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[12px] text-[var(--text-muted)]'>
            {mode === 'chat' ? 'Executing workflow...' : 'Drafting with Copilot...'}
          </div>
        )}
      </div>

      {/* Input */}
      <div className='border-t border-[var(--border)] p-3'>
        <div className='flex items-end gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-2 focus-within:border-[var(--brand-secondary)]'>
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void handleSubmit()
              }
            }}
            placeholder={
              mode === 'chat'
                ? 'Type input to run workflow...'
                : 'Ask Copilot to build or refine blocks...'
            }
            className='max-h-[120px] min-w-0 flex-1 resize-none bg-transparent text-[12.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
          />
          <button
            type='button'
            disabled={busy || !input.trim()}
            onClick={() => void handleSubmit()}
            className='flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-inverted)] text-[var(--text-inverse)] transition-opacity disabled:opacity-40'
          >
            <Send className='size-3.5' />
          </button>
        </div>
      </div>
    </aside>
  )
}
