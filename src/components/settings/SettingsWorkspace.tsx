import { useEffect, useState } from 'react'
import { Check, Copy, Key, Moon, Plus, Settings, Sun, Trash2, Users } from 'lucide-react'
import {
  createApiKey,
  deleteApiKey,
  deleteEnvVar,
  fetchWorkspaceSettings,
  patchWorkspaceSettings,
  upsertEnvVar,
} from '@/src/api/sim-client'
import { Switch } from '@/src/components/ui/Switch'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import type { WorkspaceMember } from '@/src/types/files'
import type { ApiKeyItem, EnvVarItem, WorkspaceSettings } from '@/src/types/sim'
import { formatRelativeTime } from '@/src/utils/file-utils'

interface SettingsWorkspaceProps {
  theme: 'light' | 'dark'
  onSetTheme: (theme: 'light' | 'dark') => void
  members: WorkspaceMember[]
  onWorkspaceNameUpdated: (name: string) => void
}

export function SettingsWorkspace({
  theme,
  onSetTheme,
  members,
  onWorkspaceNameUpdated,
}: SettingsWorkspaceProps) {
  const toast = useToast()
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null)
  const [envVars, setEnvVars] = useState<EnvVarItem[]>([])
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([])
  const [wsNameDraft, setWsNameDraft] = useState('')
  const [envKey, setEnvKey] = useState('')
  const [envVal, setEnvVal] = useState('')
  const [envSecret, setEnvSecret] = useState(false)
  const [newKeyName, setNewKeyName] = useState('')
  const [revealedKey, setRevealedKey] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState(false)

  const loadAll = async () => {
    const res = await fetchWorkspaceSettings()
    setSettings(res.settings)
    setWsNameDraft(res.settings.workspaceName)
    setEnvVars(res.envVars)
    setApiKeys(res.apiKeys)
  }

  useEffect(() => {
    void loadAll()
  }, [])

  const handleSaveGeneral = async () => {
    if (!settings) return
    const next = await patchWorkspaceSettings({
      workspaceName: wsNameDraft.trim() || settings.workspaceName,
      defaultModel: settings.defaultModel,
      mcpEnabled: settings.mcpEnabled,
    })
    setSettings(next.settings)
    onWorkspaceNameUpdated(next.settings.workspaceName)
    toast.success('Workspace settings saved')
  }

  const handleAddEnv = async () => {
    if (!envKey.trim()) return
    const res = await upsertEnvVar({
      key: envKey.trim(),
      value: envVal,
      isSecret: envSecret,
    })
    setEnvVars(res.envVars)
    setEnvKey('')
    setEnvVal('')
    setEnvSecret(false)
    toast.success('Environment variable saved')
  }

  const handleCreateApiKey = async () => {
    const res = await createApiKey(newKeyName.trim() || 'Production Key')
    setApiKeys((prev) => [res.apiKey, ...prev])
    setRevealedKey(res.rawKey)
    setNewKeyName('')
    toast.success('Created workspace API key')
  }

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      <header className='flex items-center gap-2.5 border-b border-[var(--border)] bg-[var(--surface-1)] px-5 py-3'>
        <Settings className='size-4 text-[var(--text-icon)]' />
        <h1 className='text-[15px] font-semibold text-[var(--text-primary)]'>Settings</h1>
      </header>

      <div className='flex-1 overflow-y-auto p-6'>
        <div className='mx-auto flex max-w-[820px] flex-col gap-6'>
          {/* General & Appearance */}
          <section className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5'>
            <h2 className='text-[14px] font-semibold text-[var(--text-primary)]'>
              Workspace &amp; Appearance
            </h2>
            <div className='mt-4 flex flex-col gap-4'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div>
                  <div className='text-[13px] font-medium text-[var(--text-primary)]'>
                    Workspace Name
                  </div>
                  <div className='text-[12px] text-[var(--text-muted)]'>
                    Displayed in the sidebar and shared resource views
                  </div>
                </div>
                <div className='flex items-center gap-2'>
                  <input
                    type='text'
                    value={wsNameDraft}
                    onChange={(e) => setWsNameDraft(e.target.value)}
                    className='rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[13px] text-[var(--text-primary)] outline-none'
                  />
                  <button
                    type='button'
                    onClick={() => void handleSaveGeneral()}
                    className='rounded-lg bg-[var(--surface-inverted)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)]'
                  >
                    Save
                  </button>
                </div>
              </div>

              <div className='flex items-center justify-between border-t border-[var(--border)] pt-4'>
                <div>
                  <div className='text-[13px] font-medium text-[var(--text-primary)]'>Theme</div>
                  <div className='text-[12px] text-[var(--text-muted)]'>
                    Switch between Light and Dark studio surfaces
                  </div>
                </div>
                <div className='flex items-center gap-1 rounded-lg bg-[var(--surface-3)] p-1'>
                  <button
                    type='button'
                    onClick={() => onSetTheme('light')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium ${
                      theme === 'light'
                        ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <Sun className='size-3.5' />
                    <span>Light</span>
                  </button>
                  <button
                    type='button'
                    onClick={() => onSetTheme('dark')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium ${
                      theme === 'dark'
                        ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <Moon className='size-3.5' />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              {settings && (
                <div className='flex items-center justify-between border-t border-[var(--border)] pt-4'>
                  <div>
                    <div className='text-[13px] font-medium text-[var(--text-primary)]'>
                      Workspace MCP Server
                    </div>
                    <div className='text-[12px] text-[var(--text-muted)]'>
                      Expose workflows, tables, and knowledge bases over Model Context Protocol
                    </div>
                  </div>
                  <Switch
                    checked={settings.mcpEnabled}
                    onCheckedChange={async (v) => {
                      const next = await patchWorkspaceSettings({ mcpEnabled: v })
                      setSettings(next.settings)
                    }}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Environment Variables */}
          <section className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5'>
            <h2 className='text-[14px] font-semibold text-[var(--text-primary)]'>
              Environment Variables
            </h2>
            <p className='mt-1 text-[12px] text-[var(--text-muted)]'>
              Reference variables inside workflow prompts, headers, and templates using{' '}
              <code className='font-mono'>{'{{VARIABLE_NAME}}'}</code>.
            </p>

            <div className='mt-4 flex flex-wrap items-center gap-2'>
              <input
                type='text'
                value={envKey}
                onChange={(e) => setEnvKey(e.target.value)}
                placeholder='KEY_NAME'
                className='w-44 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)] outline-none'
              />
              <input
                type={envSecret ? 'password' : 'text'}
                value={envVal}
                onChange={(e) => setEnvVal(e.target.value)}
                placeholder='Value'
                className='min-w-[180px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)] outline-none'
              />
              <label className='flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]'>
                <input
                  type='checkbox'
                  checked={envSecret}
                  onChange={(e) => setEnvSecret(e.target.checked)}
                />
                <span>Secret</span>
              </label>
              <button
                type='button'
                disabled={!envKey.trim()}
                onClick={() => void handleAddEnv()}
                className='inline-flex items-center gap-1 rounded-lg bg-[var(--surface-inverted)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-inverse)] disabled:opacity-45'
              >
                <Plus className='size-3.5' />
                <span>Add</span>
              </button>
            </div>

            <div className='mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface-2)]'>
              {envVars.length === 0 ? (
                <div className='p-3 text-[12px] text-[var(--text-muted)]'>
                  No environment variables configured.
                </div>
              ) : (
                envVars.map((item) => (
                  <div key={item.key} className='flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]'>
                    <span className='font-mono font-medium text-[var(--text-primary)]'>
                      {item.key}
                    </span>
                    <div className='flex items-center gap-3'>
                      <span className='font-mono text-[12px] text-[var(--text-muted)]'>
                        {item.value}
                      </span>
                      <button
                        type='button'
                        onClick={async () => {
                          await deleteEnvVar(item.key)
                          setEnvVars((prev) => prev.filter((e) => e.key !== item.key))
                        }}
                        className='text-[var(--text-muted)] hover:text-red-500'
                      >
                        <Trash2 className='size-3.5' />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Workspace API Keys */}
          <section className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5'>
            <div className='flex items-center gap-2'>
              <Key className='size-4 text-[var(--text-icon)]' />
              <h2 className='text-[14px] font-semibold text-[var(--text-primary)]'>
                Workspace API Keys
              </h2>
            </div>
            <p className='mt-1 text-[12px] text-[var(--text-muted)]'>
              Authenticate external callers hitting deployed workflow REST endpoints.
            </p>

            <div className='mt-3 flex items-center gap-2'>
              <input
                type='text'
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder='Key label (e.g. Production Backend)'
                className='flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none'
              />
              <button
                type='button'
                onClick={() => void handleCreateApiKey()}
                className='inline-flex items-center gap-1 rounded-lg bg-[var(--surface-inverted)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-inverse)]'
              >
                <Plus className='size-3.5' />
                <span>Create Key</span>
              </button>
            </div>

            {revealedKey && (
              <div className='mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[12px]'>
                <span className='truncate font-mono text-[var(--text-primary)]'>
                  {revealedKey}
                </span>
                <button
                  type='button'
                  onClick={() => {
                    void navigator.clipboard.writeText(revealedKey)
                    setCopiedKey(true)
                    setTimeout(() => setCopiedKey(false), 1500)
                  }}
                  className='inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11.5px] font-medium text-emerald-700 dark:text-emerald-300'
                >
                  {copiedKey ? <Check className='size-3.5' /> : <Copy className='size-3.5' />}
                  <span>Copy Once</span>
                </button>
              </div>
            )}

            {apiKeys.length > 0 && (
              <div className='mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface-2)]'>
                {apiKeys.map((k) => (
                  <div key={k.id} className='flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]'>
                    <div>
                      <span className='font-medium text-[var(--text-primary)]'>{k.name}</span>
                      <span className='ml-2 font-mono text-[11.5px] text-[var(--text-muted)]'>
                        {k.prefix}
                      </span>
                    </div>
                    <div className='flex items-center gap-3'>
                      <span className='text-[11.5px] text-[var(--text-muted)]'>
                        Created {formatRelativeTime(k.createdAt)}
                      </span>
                      <button
                        type='button'
                        onClick={async () => {
                          await deleteApiKey(k.id)
                          setApiKeys((prev) => prev.filter((item) => item.id !== k.id))
                        }}
                        className='text-[var(--text-muted)] hover:text-red-500'
                      >
                        <Trash2 className='size-3.5' />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Team Members */}
          <section className='rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5'>
            <div className='flex items-center gap-2'>
              <Users className='size-4 text-[var(--text-icon)]' />
              <h2 className='text-[14px] font-semibold text-[var(--text-primary)]'>
                Workspace Members
              </h2>
            </div>
            <div className='mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface-2)]'>
              {members.map((m) => (
                <div key={m.id} className='flex items-center justify-between px-3 py-2 text-[12.5px]'>
                  <div className='flex items-center gap-2.5'>
                    <span
                      style={{ backgroundColor: m.color }}
                      className='flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-white'
                    >
                      {m.initials}
                    </span>
                    <span className='font-medium text-[var(--text-primary)]'>{m.name}</span>
                  </div>
                  <span className='text-[12px] text-[var(--text-muted)]'>{m.email}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
