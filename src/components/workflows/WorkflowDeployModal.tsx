import { useState } from 'react'
import { Check, Copy, Globe, Rocket, Webhook, Clock } from 'lucide-react'
import { Modal } from '@/src/components/ui/OverlayPrimitives'
import { Switch } from '@/src/components/ui/Switch'
import type { WorkflowRecord } from '@/src/types/sim'

interface WorkflowDeployModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  workflow: WorkflowRecord
  onDeploy: (payload: {
    isDeployed?: boolean
    webhookEnabled?: boolean
    scheduleEnabled?: boolean
    cronExpression?: string
    requireApiKey?: boolean
  }) => Promise<void>
}

export function WorkflowDeployModal({
  open,
  onOpenChange,
  workflow,
  onDeploy,
}: WorkflowDeployModalProps) {
  const [webhookEnabled, setWebhookEnabled] = useState(workflow.deployment.webhookEnabled)
  const [scheduleEnabled, setScheduleEnabled] = useState(workflow.deployment.scheduleEnabled)
  const [cronExpression, setCronExpression] = useState(workflow.deployment.cronExpression)
  const [requireApiKey, setRequireApiKey] = useState(workflow.deployment.requireApiKey)
  const [saving, setSaving] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const apiUrl = `${origin}/api/v1/workflows/${workflow.id}/execute`
  const webhookUrl = `${origin}/api/webhooks/${workflow.deployment.webhookToken}`

  const copyText = (id: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 1600)
    })
  }

  const handleSave = async (deployNow: boolean) => {
    setSaving(true)
    try {
      await onDeploy({
        isDeployed: deployNow,
        webhookEnabled,
        scheduleEnabled,
        cronExpression,
        requireApiKey,
      })
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title='Deploy Workflow'
      description={`Publish "${workflow.name}" as a REST API endpoint, Webhook listener, or Cron schedule.`}
      maxWidth='max-w-lg'
      footer={
        <div className='flex w-full items-center justify-between gap-2'>
          {workflow.deployment.isDeployed ? (
            <button
              type='button'
              disabled={saving}
              onClick={() => void handleSave(false)}
              className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-medium text-red-500 hover:bg-red-500/10'
            >
              Take Offline
            </button>
          ) : (
            <span className='text-[12px] text-[var(--text-muted)]'>
              Version {workflow.deployment.version}
            </span>
          )}
          <div className='flex items-center gap-2'>
            <button
              type='button'
              onClick={() => onOpenChange(false)}
              className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            >
              Cancel
            </button>
            <button
              type='button'
              disabled={saving}
              onClick={() => void handleSave(true)}
              className='inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-inverted)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] hover:bg-[var(--surface-inverted-hover)] disabled:opacity-50'
            >
              <Rocket className='size-3.5' />
              <span>{workflow.deployment.isDeployed ? 'Update Deployment' : 'Deploy Live'}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className='flex flex-col gap-4'>
        {/* REST API */}
        <div className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3'>
          <div className='mb-2 flex items-center justify-between'>
            <div className='flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]'>
              <Globe className='size-4 text-[var(--brand-secondary)]' />
              <span>REST API Endpoint</span>
            </div>
            <label className='flex items-center gap-2 text-[12px] text-[var(--text-secondary)]'>
              <span>Require API Key</span>
              <Switch checked={requireApiKey} onCheckedChange={setRequireApiKey} />
            </label>
          </div>
          <div className='flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--code-foreground)]'>
            <span className='min-w-0 flex-1 truncate'>POST {apiUrl}</span>
            <button
              type='button'
              onClick={() =>
                copyText(
                  'curl',
                  `curl -X POST "${apiUrl}" -H "Content-Type: application/json" -d '{"input":"Hello"}'`
                )
              }
              className='inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            >
              {copiedId === 'curl' ? <Check className='size-3 text-emerald-500' /> : <Copy className='size-3' />}
              <span>cURL</span>
            </button>
          </div>
        </div>

        {/* Webhook */}
        <div className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3'>
          <div className='mb-2 flex items-center justify-between'>
            <div className='flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]'>
              <Webhook className='size-4 text-amber-500' />
              <span>Webhook Trigger</span>
            </div>
            <Switch checked={webhookEnabled} onCheckedChange={setWebhookEnabled} />
          </div>
          <div className='flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--code-bg)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--code-foreground)]'>
            <span className='min-w-0 flex-1 truncate'>{webhookUrl}</span>
            <button
              type='button'
              onClick={() => copyText('wh', webhookUrl)}
              className='inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            >
              {copiedId === 'wh' ? <Check className='size-3 text-emerald-500' /> : <Copy className='size-3' />}
              <span>Copy</span>
            </button>
          </div>
        </div>

        {/* Schedule */}
        <div className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3'>
          <div className='mb-2 flex items-center justify-between'>
            <div className='flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]'>
              <Clock className='size-4 text-emerald-500' />
              <span>Cron Schedule</span>
            </div>
            <Switch checked={scheduleEnabled} onCheckedChange={setScheduleEnabled} />
          </div>
          <input
            type='text'
            value={cronExpression}
            onChange={(e) => setCronExpression(e.target.value)}
            placeholder='0 */6 * * *'
            className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--brand-secondary)]'
          />
        </div>
      </div>
    </Modal>
  )
}
