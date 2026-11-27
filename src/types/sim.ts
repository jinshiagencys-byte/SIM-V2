export type BlockType =
  | 'starter'
  | 'agent'
  | 'router'
  | 'condition'
  | 'loop'
  | 'parallel'
  | 'function'
  | 'api'
  | 'knowledge'
  | 'table'
  | 'file'
  | 'evaluator'
  | 'wait'
  | 'response'
  | 'slack'
  | 'github'
  | 'notion'
  | 'gmail'
  | 'webhook'

export interface ConditionBranch {
  id: string
  label: string
  expression: string
}

export interface RouterRoute {
  id: string
  title: string
  description: string
}

export interface WorkflowNode {
  id: string
  type: BlockType
  name: string
  position: { x: number; y: number }
  enabled: boolean
  config: Record<string, unknown>
}

export interface WorkflowEdge {
  id: string
  source: string
  sourceHandle?: string
  target: string
  targetHandle?: string
}

export interface WorkflowDeployment {
  isDeployed: boolean
  deployedAt: string | null
  version: number
  webhookEnabled: boolean
  webhookToken: string
  scheduleEnabled: boolean
  cronExpression: string
  lastScheduledAt: string | null
  requireApiKey: boolean
}

export interface WorkflowRecord {
  id: string
  name: string
  description: string
  color: string
  folderId: string | null
  triggerMode: 'manual' | 'chat' | 'api' | 'webhook' | 'schedule'
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  variables: Record<string, string>
  deployment: WorkflowDeployment
  createdAt: string
  updatedAt: string
  lastRunAt: string | null
}

export interface WorkflowFolder {
  id: string
  name: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface ExecutionSpan {
  spanId: string
  blockId: string
  blockName: string
  blockType: BlockType
  status: 'success' | 'error' | 'skipped'
  startedAt: string
  endedAt: string
  startOffsetMs: number
  durationMs: number
  tokens?: number
  input: unknown
  output: unknown
  error?: string
}

export interface ExecutionLog {
  id: string
  workflowId: string
  workflowName: string
  trigger: 'manual' | 'chat' | 'api' | 'webhook' | 'schedule'
  status: 'success' | 'error'
  startedAt: string
  endedAt: string
  durationMs: number
  totalTokens: number
  estimatedCostUsd: number
  input: unknown
  output: unknown
  error?: string
  spans: ExecutionSpan[]
}

export type TableColumnType = 'text' | 'number' | 'boolean' | 'date' | 'json' | 'select'

export interface TableColumnDef {
  id: string
  name: string
  type: TableColumnType
  required?: boolean
  options?: string[]
}

export interface WorkspaceTableRow {
  id: string
  data: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface TableFolder {
  id: string
  name: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface WorkspaceTable {
  id: string
  name: string
  description: string
  folderId?: string | null
  ownerId?: string
  columns: TableColumnDef[]
  rows: WorkspaceTableRow[]
  createdAt: string
  updatedAt: string
}

export interface WorkflowTemplate {
  id: string
  name: string
  description: string
  category: 'Agents' | 'RAG' | 'Automation' | 'Evaluation' | 'Data'
  color: string
  triggerMode: WorkflowRecord['triggerMode']
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

export interface EnvVarItem {
  key: string
  value: string
  isSecret: boolean
  updatedAt: string
}

export interface ApiKeyItem {
  id: string
  name: string
  prefix: string
  createdAt: string
  lastUsedAt: string | null
}

export interface WorkspaceSettings {
  workspaceName: string
  defaultModel: string
  mcpEnabled: boolean
}

export type IntegrationCategory = 'Communication' | 'Productivity' | 'Engineering' | 'CRM' | 'Data'

export interface IntegrationConfigField {
  key: string
  label: string
  placeholder: string
  isSecret?: boolean
}

export interface IntegrationItem {
  id: string
  name: string
  description: string
  category: IntegrationCategory
  featured: boolean
  connected: boolean
  connectionLabel: string
  connectedAt: string | null
  config: Record<string, string>
  fields: IntegrationConfigField[]
}

export interface AgentSkill {
  id: string
  name: string
  description: string
  instructions: string
  tools: string[]
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export type ReasoningLevel = 'High' | 'Medium' | 'Low'

export interface ChatAttachmentRef {
  kind: 'workflow' | 'table' | 'kb' | 'file'
  id: string
  label: string
}

export interface ChatActionRef {
  type: 'open_workflow' | 'open_table' | 'open_integration'
  id: string
  label: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  reasoningLevel?: ReasoningLevel
  attachments?: ChatAttachmentRef[]
  action?: ChatActionRef | null
  createdAt: string
}

export interface ChatThread {
  id: string
  title: string
  reasoningLevel: ReasoningLevel
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
}

export type SimWorkspaceSection =
  | 'chat'
  | 'integrations'
  | 'home'
  | 'workflows'
  | 'tables'
  | 'knowledge'
  | 'files'
  | 'logs'
  | 'templates'
  | 'deployments'
  | 'settings'
