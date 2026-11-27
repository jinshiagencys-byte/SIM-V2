import { useState } from 'react'
import { AlertCircle, Check, ChevronDown, ChevronUp, Terminal } from 'lucide-react'
import type { ExecutionLog } from '@/src/types/sim'
import { cn } from '@/src/utils/file-utils'

interface WorkflowExecutionConsoleProps {
  log: ExecutionLog | null
  running: boolean
  open: boolean
  onToggle: () => void
}

export function WorkflowExecutionConsole({
  log,
  running,
  open,
  onToggle,
}: WorkflowExecutionConsoleProps) {
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null)
  const activeSpan =
    log?.spans.find((s) => s.spanId === selectedSpanId) || log?.spans[log.spans.length - 1] || null

  return (
    <div className='border-t border-[var(--border)] bg-[var(--surface-1)]'>
      {/* Console Toggle Header */}
      <div className='flex h-9 items-center justify-between px-3.5'>
        <button
          type='button'
          onClick={onToggle}
          className='flex items-center gap-2 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
        >
          <Terminal className='size-3.5 text-[var(--text-icon)]' />
          <span>Execution Console</span>
          {running && (
            <span className='font-mono text-[11px] text-[var(--brand-secondary)]'>
              Running...
            </span>
          )}
          {!running && log && (
            <span className='flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
              <span aria-hidden='true'>·</span>
              <span className={log.status === 'error' ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}>
                {log.status === 'error' ? 'Error' : 'Success'}
              </span>
              <span aria-hidden='true'>·</span>
              <span>{log.durationMs}ms</span>
              {log.totalTokens > 0 && (
                <>
                  <span aria-hidden='true'>·</span>
                  <span>{log.totalTokens} tokens</span>
                </>
              )}
            </span>
          )}
          {open ? <ChevronDown className='size-3.5' /> : <ChevronUp className='size-3.5' />}
        </button>
      </div>

      {/* Console Body */}
      {open && (
        <div className='grid h-[220px] grid-cols-1 border-t border-[var(--border)] md:grid-cols-[260px_1fr]'>
          {/* Span List */}
          <div className='overflow-y-auto border-r border-[var(--border)] bg-[var(--bg)] p-2'>
            {!log ? (
              <div className='p-3 text-[12px] text-[var(--text-muted)]'>
                No execution trace yet. Click Run to execute the workflow.
              </div>
            ) : (
              <div className='flex flex-col gap-1'>
                {log.spans.map((span) => {
                  const active = activeSpan?.spanId === span.spanId
                  return (
                    <button
                      key={span.spanId}
                      type='button'
                      onClick={() => setSelectedSpanId(span.spanId)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors',
                        active
                          ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      <span className='flex min-w-0 items-center gap-1.5'>
                        {span.status === 'error' ? (
                          <AlertCircle className='size-3.5 shrink-0 text-red-500' />
                        ) : (
                          <Check className='size-3.5 shrink-0 text-emerald-500' />
                        )}
                        <span className='truncate font-medium'>{span.blockName}</span>
                      </span>
                      <span className='shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
                        {span.durationMs}ms
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Span Output JSON */}
          <div className='overflow-y-auto bg-[var(--code-bg)] p-3 font-mono text-[12px] text-[var(--code-foreground)]'>
            {!activeSpan ? (
              <div className='text-[var(--text-muted)]'>Select a step to inspect its output.</div>
            ) : (
              <div className='flex flex-col gap-2'>
                <div className='flex items-center justify-between text-[11px] text-[var(--text-muted)]'>
                  <span>
                    {activeSpan.blockName} ({activeSpan.blockType})
                  </span>
                  <span className='tabular-nums'>
                    +{activeSpan.startOffsetMs}ms · {activeSpan.durationMs}ms
                    {activeSpan.tokens ? ` · ${activeSpan.tokens} tokens` : ''}
                  </span>
                </div>
                {activeSpan.error && (
                  <div className='rounded border border-red-500/40 bg-red-500/10 p-2 text-red-500'>
                    {activeSpan.error}
                  </div>
                )}
                <pre className='whitespace-pre-wrap break-words'>
                  {JSON.stringify(activeSpan.output, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
