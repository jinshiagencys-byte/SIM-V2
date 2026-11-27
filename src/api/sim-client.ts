import type {
  AgentSkill,
  ApiKeyItem,
  ChatAttachmentRef,
  ChatMessage,
  ChatThread,
  EnvVarItem,
  ExecutionLog,
  IntegrationItem,
  ReasoningLevel,
  TableColumnDef,
  TableFolder,
  WorkflowEdge,
  WorkflowFolder,
  WorkflowNode,
  WorkflowRecord,
  WorkflowTemplate,
  WorkspaceSettings,
  WorkspaceTable,
} from '@/src/types/sim'

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`)
  }
  return data
}

// Workflows
export async function fetchWorkflowsList(): Promise<{
  folders: WorkflowFolder[]
  workflows: WorkflowRecord[]
}> {
  return reqJson('/api/workflows')
}

export async function createWorkflowFolder(name: string, parentId?: string | null): Promise<{ folder: WorkflowFolder }> {
  return reqJson('/api/workflows/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentId: parentId || null }),
  })
}

export async function deleteWorkflowFolder(id: string): Promise<void> {
  await reqJson(`/api/workflows/folders/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function createWorkflow(payload: {
  name?: string
  description?: string
  color?: string
  folderId?: string | null
  nodes?: WorkflowNode[]
  edges?: WorkflowEdge[]
}): Promise<{ workflow: WorkflowRecord }> {
  return reqJson('/api/workflows', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function patchWorkflow(
  id: string,
  payload: Partial<
    Pick<WorkflowRecord, 'name' | 'description' | 'color' | 'folderId' | 'triggerMode' | 'nodes' | 'edges' | 'variables' | 'deployment'>
  >
): Promise<{ workflow: WorkflowRecord }> {
  return reqJson(`/api/workflows/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function duplicateWorkflow(id: string): Promise<{ workflow: WorkflowRecord }> {
  return reqJson(`/api/workflows/${encodeURIComponent(id)}/duplicate`, { method: 'POST' })
}

export async function deleteWorkflow(id: string): Promise<void> {
  await reqJson(`/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function deployWorkflow(
  id: string,
  payload: {
    isDeployed?: boolean
    webhookEnabled?: boolean
    scheduleEnabled?: boolean
    cronExpression?: string
    requireApiKey?: boolean
  }
): Promise<{ workflow: WorkflowRecord }> {
  return reqJson(`/api/workflows/${encodeURIComponent(id)}/deploy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function executeWorkflow(
  id: string,
  input: unknown,
  trigger: ExecutionLog['trigger'] = 'manual'
): Promise<{ log: ExecutionLog }> {
  return reqJson(`/api/workflows/${encodeURIComponent(id)}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input, trigger }),
  })
}

// Copilot
export async function sendCopilotMessage(payload: {
  message: string
  mode?: 'assist' | 'build_workflow'
  workflow?: WorkflowRecord | null
}): Promise<{
  reply: string
  generatedWorkflow: {
    name: string
    description: string
    nodes: WorkflowNode[]
    edges: WorkflowEdge[]
  } | null
}> {
  return reqJson('/api/copilot/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

// Logs
export async function fetchExecutionLogs(filters?: {
  workflowId?: string
  status?: string
  trigger?: string
}): Promise<{ logs: ExecutionLog[] }> {
  const params = new URLSearchParams()
  if (filters?.workflowId) params.set('workflowId', filters.workflowId)
  if (filters?.status) params.set('status', filters.status)
  if (filters?.trigger) params.set('trigger', filters.trigger)
  const qs = params.toString()
  return reqJson(qs ? `/api/logs?${qs}` : '/api/logs')
}

export async function clearExecutionLogs(): Promise<void> {
  await reqJson('/api/logs', { method: 'DELETE' })
}

// Tables
export async function fetchTablesList(): Promise<{
  tables: WorkspaceTable[]
  folders: TableFolder[]
}> {
  return reqJson('/api/tables')
}

export async function createTableFolder(
  name: string,
  parentId?: string | null
): Promise<{ folder: TableFolder }> {
  return reqJson('/api/tables/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parentId: parentId || null }),
  })
}

export async function renameTableFolder(id: string, name: string): Promise<{ folder: TableFolder }> {
  return reqJson(`/api/tables/folders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function deleteTableFolder(id: string): Promise<void> {
  await reqJson(`/api/tables/folders/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function createTable(payload: {
  name: string
  description?: string
  folderId?: string | null
  columns?: Array<Partial<TableColumnDef>>
  rows?: Array<Record<string, unknown>>
}): Promise<{ table: WorkspaceTable }> {
  return reqJson('/api/tables', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function patchTable(
  id: string,
  payload: Partial<Pick<WorkspaceTable, 'name' | 'description' | 'folderId' | 'columns'>>
): Promise<{ table: WorkspaceTable }> {
  return reqJson(`/api/tables/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function deleteTable(id: string): Promise<void> {
  await reqJson(`/api/tables/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function insertTableRows(
  tableId: string,
  rows: Array<Record<string, unknown>>
): Promise<{ table: WorkspaceTable }> {
  return reqJson(`/api/tables/${encodeURIComponent(tableId)}/rows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows }),
  })
}

export async function updateTableRow(
  tableId: string,
  rowId: string,
  data: Record<string, unknown>
): Promise<{ table: WorkspaceTable }> {
  return reqJson(`/api/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  })
}

export async function deleteTableRow(tableId: string, rowId: string): Promise<{ table: WorkspaceTable }> {
  return reqJson(`/api/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowId)}`, {
    method: 'DELETE',
  })
}

// Templates
export async function fetchTemplates(): Promise<{ templates: WorkflowTemplate[] }> {
  return reqJson('/api/templates')
}

export async function cloneTemplate(templateId: string): Promise<{ workflow: WorkflowRecord }> {
  return reqJson(`/api/templates/${encodeURIComponent(templateId)}/clone`, { method: 'POST' })
}

// Settings, Env Vars & API Keys
export async function fetchWorkspaceSettings(): Promise<{
  settings: WorkspaceSettings
  envVars: EnvVarItem[]
  apiKeys: ApiKeyItem[]
}> {
  return reqJson('/api/workspace/settings')
}

export async function patchWorkspaceSettings(payload: Partial<WorkspaceSettings>): Promise<{ settings: WorkspaceSettings }> {
  return reqJson('/api/workspace/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function upsertEnvVar(payload: {
  key: string
  value: string
  isSecret: boolean
}): Promise<{ envVars: EnvVarItem[] }> {
  return reqJson('/api/workspace/env-vars', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function deleteEnvVar(key: string): Promise<void> {
  await reqJson(`/api/workspace/env-vars/${encodeURIComponent(key)}`, { method: 'DELETE' })
}

export async function createApiKey(name: string): Promise<{ rawKey: string; apiKey: ApiKeyItem }> {
  return reqJson('/api/workspace/api-keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function deleteApiKey(id: string): Promise<void> {
  await reqJson(`/api/workspace/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

// Integrations & Skills
export async function fetchIntegrations(): Promise<{ integrations: IntegrationItem[] }> {
  return reqJson('/api/integrations')
}

export async function connectIntegration(
  id: string,
  payload: { connectionLabel?: string; config?: Record<string, string> }
): Promise<{ integration: IntegrationItem }> {
  return reqJson(`/api/integrations/${encodeURIComponent(id)}/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function disconnectIntegration(id: string): Promise<{ integration: IntegrationItem }> {
  return reqJson(`/api/integrations/${encodeURIComponent(id)}/disconnect`, { method: 'POST' })
}

export async function testIntegration(
  id: string
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  return reqJson(`/api/integrations/${encodeURIComponent(id)}/test`, { method: 'POST' })
}

export async function fetchSkills(): Promise<{ skills: AgentSkill[] }> {
  return reqJson('/api/skills')
}

export async function createSkill(payload: {
  name: string
  description: string
  instructions: string
  tools?: string[]
}): Promise<{ skill: AgentSkill }> {
  return reqJson('/api/skills', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function patchSkill(
  id: string,
  payload: Partial<Pick<AgentSkill, 'name' | 'description' | 'instructions' | 'tools' | 'enabled'>>
): Promise<{ skill: AgentSkill }> {
  return reqJson(`/api/skills/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function deleteSkill(id: string): Promise<void> {
  await reqJson(`/api/skills/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

// Persistent Chats
export async function fetchChats(): Promise<{ chats: ChatThread[] }> {
  return reqJson('/api/chats')
}

export async function createChatThread(payload?: {
  title?: string
  reasoningLevel?: ReasoningLevel
}): Promise<{ chat: ChatThread }> {
  return reqJson('/api/chats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  })
}

export async function deleteChatThread(id: string): Promise<void> {
  await reqJson(`/api/chats/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function sendChatThreadMessage(
  chatId: string,
  payload: {
    content: string
    reasoningLevel?: ReasoningLevel
    attachments?: ChatAttachmentRef[]
  }
): Promise<{
  chat: ChatThread
  assistantMessage: ChatMessage
  createdTable?: WorkspaceTable
  createdWorkflow?: WorkflowRecord
}> {
  return reqJson(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}
