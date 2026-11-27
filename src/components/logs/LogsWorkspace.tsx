import { useMemo, useState } from 'react'
import { Activity, AlertCircle, Check, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { clearExecutionLogs } from '@/src/api/sim-client'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import type { ExecutionLog } from '@/src/types/sim'
import { cn, formatExactTime, formatRelativeTime } from '@/src/utils/file-utils'

interface LogsWorkspaceProps {
  logs: ExecutionLog[]
  onRefreshLogs: () => Promise<void>
}

export function LogsWorkspace({ logs, onRefreshLogs }: LogsWorkspaceProps) {
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'error'>('all')
  const [triggerFilter, setTriggerFilter] = useState<string>('all')
  const [selectedLogId, setSelectedLogId] = useState<string | null>(logs[0]?.id ?? null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return logs.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false
      if (triggerFilter !== 'all' && l.trigger !== triggerFilter) return false
      if (
        q &&
        !l.workflowName.toLowerCase().includes(q) &&
        !l.id.toLowerCase().includes(q) &&
        !JSON.stringify(l.output ?? '').toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [logs, search, statusFilter, triggerFilter])

  const selectedLog = useMemo(
    () => filtered.find((l) => l.id === selectedLogId) || filtered[0] || null,
    [filtered, selectedLogId]
  )

  const metrics = useMemo(() => {
    const total = logs.length
    const ok = logs.filter((l) => l.status === 'success').length
    const avgMs = total > 0 ? Math.round(logs.reduce((acc, l) => acc + l.durationMs, 0) / total) : 0
    const tokens = logs.reduce((acc, l) => acc + (l.totalTokens || 0), 0)
    return {
      total,
      successRate: total > 0 ? Math.round((ok / total) * 100) : 0,
      avgMs,
      tokens,
    }
  }, [logs])

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      {/* Header */}
      <header className='flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-1)] px-5 py-3'>
        <div className='flex items-center gap-2.5'>
          <Activity className='size-4 text-[var(--text-icon)]' />
          <h1 className='text-[15px] font-semibold text-[var(--text-primary)]'>Logs</h1>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <div className='flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1'>
            <Search className='size-3.5 text-[var(--text-muted)]' />
            <input
              type='text'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search runs...'
              className='w-36 bg-transparent text-[12.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'success' | 'error')}
            className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] outline-none'
          >
            <option value='all'>All statuses</option>
            <option value='success'>Success</option>
            <option value='error'>Error</option>
          </select>
          <select
            value={triggerFilter}
            onChange={(e) => setTriggerFilter(e.target.value)}
            className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] outline-none'
          >
            <option value='all'>All triggers</option>
            <option value='manual'>Manual</option>
            <option value='chat'>Chat</option>
            <option value='api'>API</option>
            <option value='webhook'>Webhook</option>
            <option value='schedule'>Schedule</option>
          </select>
          <button
            type='button'
            onClick={() => void onRefreshLogs()}
            className='inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
          >
            <RefreshCw className='size-3.5' />
            <span>Refresh</span>
          </button>
          {logs.length > 0 && (
            <button
              type='button'
              onClick={async () => {
                await clearExecutionLogs()
                await onRefreshLogs()
                toast.success('Execution logs cleared')
              }}
              className='inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-500'
            >
              <Trash2 className='size-3.5' />
              <span>Clear</span>
            </button>
          )}
        </div>
      </header>

      {/* KPI Summary Strip */}
      <div className='grid grid-cols-2 border-b border-[var(--border)] bg-[var(--surface-1)] sm:grid-cols-4'>
        <div className='border-r border-[var(--border)] px-5 py-2.5'>
          <div className='text-[11px] text-[var(--text-muted)]'>Total Runs</div>
          <div className='font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums'>
            {metrics.total}
          </div>
        </div>
        <div className='border-r border-[var(--border)] px-5 py-2.5'>
          <div className='text-[11px] text-[var(--text-muted)]'>Success Rate</div>
          <div className='font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums'>
            {metrics.successRate}%
          </div>
        </div>
        <div className='border-r border-[var(--border)] px-5 py-2.5'>
          <div className='text-[11px] text-[var(--text-muted)]'>Avg Duration</div>
          <div className='font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums'>
            {metrics.avgMs}ms
          </div>
        </div>
        <div className='px-5 py-2.5'>
          <div className='text-[11px] text-[var(--text-muted)]'>Total Tokens</div>
          <div className='font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums'>
            {metrics.tokens.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Main Split: Log Table + Trace Waterfall */}
      <div className='flex min-h-0 flex-1 overflow-hidden'>
        <div className='min-w-0 flex-1 overflow-y-auto'>
          {filtered.length === 0 ? (
            <div className='p-10 text-center text-[13px] text-[var(--text-muted)]'>
              No execution logs found matching the current filters.
            </div>
          ) : (
            <table className='w-full border-collapse text-left text-[12.5px]'>
              <thead className='sticky top-0 bg-[var(--surface-3)]'>
                <tr>
                  <th className='border-b border-[var(--border)] px-4 py-2 font-medium text-[var(--text-muted)]'>
                    Status
                  </th>
                  <th className='border-b border-[var(--border)] px-4 py-2 font-medium text-[var(--text-muted)]'>
                    Workflow
                  </th>
                  <th className='border-b border-[var(--border)] px-4 py-2 font-medium text-[var(--text-muted)]'>
                    Trigger
                  </th>
                  <th className='border-b border-[var(--border)] px-4 py-2 text-right font-medium text-[var(--text-muted)]'>
                    Duration
                  </th>
                  <th className='border-b border-[var(--border)] px-4 py-2 text-right font-medium text-[var(--text-muted)]'>
                    Tokens
                  </th>
                  <th className='border-b border-[var(--border)] px-4 py-2 text-right font-medium text-[var(--text-muted)]'>
                    Started
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((log) => {
                  const active = selectedLog?.id === log.id
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLogId(log.id)}
                      className={cn(
                        'cursor-pointer transition-colors',
                        active ? 'bg-[var(--surface-active)]' : 'hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      <td className='border-b border-[var(--border)] px-4 py-2.5'>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 text-[12px] font-medium',
                            log.status === 'error'
                              ? 'text-red-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {log.status === 'error' ? (
                            <AlertCircle className='size-3.5' />
                          ) : (
                            <Check className='size-3.5' />
                          )}
                          <span>{log.status === 'error' ? 'Error' : 'Success'}</span>
                        </span>
                      </td>
                      <td className='border-b border-[var(--border)] px-4 py-2.5 font-medium text-[var(--text-primary)]'>
                        {log.workflowName}
                      </td>
                      <td className='border-b border-[var(--border)] px-4 py-2.5 text-[var(--text-secondary)]'>
                        {log.trigger}
                      </td>
                      <td className='border-b border-[var(--border)] px-4 py-2.5 text-right font-mono text-[var(--text-secondary)] tabular-nums'>
                        {log.durationMs}ms
                      </td>
                      <td className='border-b border-[var(--border)] px-4 py-2.5 text-right font-mono text-[var(--text-secondary)] tabular-nums'>
                        {log.totalTokens || '—'}
                      </td>
                      <td
                        title={formatExactTime(log.startedAt)}
                        className='border-b border-[var(--border)] px-4 py-2.5 text-right text-[var(--text-muted)] tabular-nums'
                      >
                        {formatRelativeTime(log.startedAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Trace Waterfall Inspector */}
        {selectedLog && (
          <aside className='flex w-[440px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface-1)]'>
            <div className='flex items-center justify-between border-b border-[var(--border)] px-4 py-3'>
              <div>
                <div className='text-[13px] font-semibold text-[var(--text-primary)]'>
                  Trace Waterfall
                </div>
                <div className='font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
                  {selectedLog.id} · {selectedLog.durationMs}ms
                </div>
              </div>
              <button
                type='button'
                onClick={() => setSelectedLogId(null)}
                className='rounded p-1 text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
              >
                <X className='size-4' />
              </button>
            </div>

            <div className='flex-1 overflow-y-auto p-4'>
              {selectedLog.error && (
                <div className='mb-3 rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 font-mono text-[11.5px] text-red-500'>
                  {selectedLog.error}
                </div>
              )}

              {/* Waterfall Spans */}
              <div className='mb-4 flex flex-col gap-2'>
                <div className='text-[11.5px] font-medium text-[var(--text-muted)]'>
                  Block Spans ({selectedLog.spans.length})
                </div>
                {selectedLog.spans.map((span) => {
                  const total = Math.max(1, selectedLog.durationMs)
                  const leftPct = Math.min(95, Math.round((span.startOffsetMs / total) * 100))
                  const widthPct = Math.max(4, Math.round((span.durationMs / total) * 100))
                  return (
                    <div
                      key={span.spanId}
                      className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5'
                    >
                      <div className='mb-1.5 flex items-center justify-between text-[12px]'>
                        <span className='font-medium text-[var(--text-primary)]'>
                          {span.blockName}{' '}
                          <span className='font-normal text-[var(--text-muted)]'>
                            ({span.blockType})
                          </span>
                        </span>
                        <span className='font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
                          {span.durationMs}ms{span.tokens ? ` · ${span.tokens} tok` : ''}
                        </span>
                      </div>
                      <div className='h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-4)]'>
                        <div
                          style={{ marginLeft: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                          className={cn(
                            'h-full rounded-full',
                            span.status === 'error' ? 'bg-red-500' : 'bg-[var(--brand-secondary)]'
                          )}
                        />
                      </div>
                      <pre className='mt-2 max-h-28 overflow-auto rounded bg-[var(--code-bg)] p-2 font-mono text-[11px] text-[var(--code-foreground)]'>
                        {JSON.stringify(span.output, null, 2)}
                      </pre>
                    </div>
                  )
                })}
              </div>

              <div>
                <div className='mb-1 text-[11.5px] font-medium text-[var(--text-muted)]'>
                  Final Output
                </div>
                <pre className='max-h-56 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-2.5 font-mono text-[11.5px] text-[var(--code-foreground)]'>
                  {JSON.stringify(selectedLog.output, null, 2)}
                </pre>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
