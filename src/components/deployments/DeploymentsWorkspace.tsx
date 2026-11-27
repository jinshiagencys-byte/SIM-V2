import { useState } from 'react'
import { Check, Clock, Copy, Globe, Play, Rocket, Webhook } from 'lucide-react'
import { deployWorkflow, executeWorkflow } from '@/src/api/sim-client'
import { Switch } from '@/src/components/ui/Switch'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import type { ExecutionLog, WorkflowRecord } from '@/src/types/sim'
import { formatRelativeTime } from '@/src/utils/file-utils'

interface DeploymentsWorkspaceProps {
  workflows: WorkflowRecord[]
  onOpenWorkflow: (workflowId: string) => void
  onWorkflowsChanged: () => Promise<void>
  onLogCreated?: (log: ExecutionLog) => void
}

export function DeploymentsWorkspace({
  workflows,
  onOpenWorkflow,
  onWorkflowsChanged,
  onLogCreated,
}: DeploymentsWorkspaceProps) {
  const toast = useToast()
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [triggeringId, setTriggeringId] = useState<string | null>(null)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  const copy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id)
      toast.success('Copied endpoint URL')
      setTimeout(() => setCopiedId(null), 1500)
    })
  }

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      <header className='flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-1)] px-5 py-3'>
        <div className='flex items-center gap-2.5'>
          <Rocket className='size-4 text-[var(--text-icon)]' />
          <h1 className='text-[15px] font-semibold text-[var(--text-primary)]'>
            Deployments &amp; Schedules
          </h1>
        </div>
        <span className='text-[12px] text-[var(--text-muted)] tabular-nums'>
          {workflows.filter((w) => w.deployment.isDeployed).length} live endpoints
        </span>
      </header>

      <div className='flex-1 overflow-y-auto p-6'>
        <div className='mx-auto flex max-w-[1080px] flex-col gap-3'>
          {workflows.map((wf) => {
            const apiUrl = `${origin}/api/v1/workflows/${wf.id}/execute`
            const whUrl = `${origin}/api/webhooks/${wf.deployment.webhookToken}`
            return (
              <div
                key={wf.id}
                className='flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-4'
              >
                <div className='flex flex-wrap items-center justify-between gap-3'>
                  <div className='flex items-center gap-2.5'>
                    <span
                      style={{ backgroundColor: wf.color }}
                      className='size-2.5 shrink-0 rounded-sm'
                    />
                    <button
                      type='button'
                      onClick={() => onOpenWorkflow(wf.id)}
                      className='text-[14px] font-semibold text-[var(--text-primary)] hover:underline'
                    >
                      {wf.name}
                    </button>
                    <span className='text-[12px] text-[var(--text-muted)] tabular-nums'>
                      v{wf.deployment.version}
                      {wf.lastRunAt ? ` · Last run ${formatRelativeTime(wf.lastRunAt)}` : ''}
                    </span>
                  </div>

                  <div className='flex items-center gap-3'>
                    <button
                      type='button'
                      disabled={triggeringId === wf.id}
                      onClick={async () => {
                        setTriggeringId(wf.id)
                        try {
                          const { log } = await executeWorkflow(
                            wf.id,
                            { input: wf.nodes.find((n) => n.type === 'starter')?.config?.sampleInput || 'Scheduled trigger' },
                            wf.deployment.scheduleEnabled ? 'schedule' : 'api'
                          )
                          onLogCreated?.(log)
                          await onWorkflowsChanged()
                          toast.success(`Triggered "${wf.name}" (${log.durationMs}ms)`)
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'Trigger failed')
                        } finally {
                          setTriggeringId(null)
                        }
                      }}
                      className='inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50'
                    >
                      <Play className='size-3' />
                      <span>{triggeringId === wf.id ? 'Running...' : 'Trigger Now'}</span>
                    </button>

                    <label className='flex items-center gap-2 text-[12px] font-medium text-[var(--text-secondary)]'>
                      <span>{wf.deployment.isDeployed ? 'Deployed' : 'Offline'}</span>
                      <Switch
                        checked={wf.deployment.isDeployed}
                        onCheckedChange={async (v) => {
                          await deployWorkflow(wf.id, { isDeployed: v })
                          await onWorkflowsChanged()
                          toast.success(v ? `Deployed "${wf.name}"` : `Took "${wf.name}" offline`)
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className='grid grid-cols-1 gap-2.5 md:grid-cols-3'>
                  <div className='flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2'>
                    <div className='flex min-w-0 items-center gap-2'>
                      <Globe className='size-3.5 shrink-0 text-[var(--brand-secondary)]' />
                      <span className='truncate font-mono text-[11.5px] text-[var(--text-secondary)]'>
                        {apiUrl}
                      </span>
                    </div>
                    <button
                      type='button'
                      onClick={() => copy(`api-${wf.id}`, apiUrl)}
                      className='shrink-0 text-[var(--text-icon)] hover:text-[var(--text-primary)]'
                    >
                      {copiedId === `api-${wf.id}` ? <Check className='size-3.5 text-emerald-500' /> : <Copy className='size-3.5' />}
                    </button>
                  </div>

                  <div className='flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2'>
                    <div className='flex min-w-0 items-center gap-2'>
                      <Webhook className='size-3.5 shrink-0 text-amber-500' />
                      <span className='truncate font-mono text-[11.5px] text-[var(--text-secondary)]'>
                        {wf.deployment.webhookEnabled ? whUrl : 'Webhook disabled'}
                      </span>
                    </div>
                    <Switch
                      checked={wf.deployment.webhookEnabled}
                      onCheckedChange={async (v) => {
                        await deployWorkflow(wf.id, { webhookEnabled: v })
                        await onWorkflowsChanged()
                      }}
                    />
                  </div>

                  <div className='flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2'>
                    <div className='flex min-w-0 items-center gap-2'>
                      <Clock className='size-3.5 shrink-0 text-emerald-500' />
                      <span className='truncate font-mono text-[11.5px] text-[var(--text-secondary)]'>
                        {wf.deployment.cronExpression}
                      </span>
                    </div>
                    <Switch
                      checked={wf.deployment.scheduleEnabled}
                      onCheckedChange={async (v) => {
                        await deployWorkflow(wf.id, { scheduleEnabled: v })
                        await onWorkflowsChanged()
                      }}
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
