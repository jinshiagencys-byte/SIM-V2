import type { Express, Request, Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai'
import { listKnowledgeBasesSummary } from './server-knowledge.ts'
import { createCrmSampleTableIfNeeded, listTablesSummary } from './server-tables.ts'
import {
  type BlockType,
  type FilesBridgeForWorkflows,
  loadWorkflowsDb,
  saveWorkflowsDb,
  type WorkflowEdgeRecord,
  type WorkflowNodeRecord,
  type WorkflowRecord,
} from './server-workflows.ts'

const DATA_DIR = path.resolve(process.cwd(), '.sim-files-data')
const INTEGRATIONS_DB_PATH = path.join(DATA_DIR, 'integrations.json')

export type IntegrationCategory = 'Communication' | 'Productivity' | 'Engineering' | 'CRM' | 'Data'

export interface IntegrationConfigField {
  key: string
  label: string
  placeholder: string
  isSecret?: boolean
}

export interface IntegrationRecord {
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

export interface AgentSkillRecord {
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

export interface ChatMessageRecord {
  id: string
  role: 'user' | 'assistant'
  content: string
  reasoningLevel?: ReasoningLevel
  attachments?: ChatAttachmentRef[]
  action?: ChatActionRef | null
  createdAt: string
}

export interface ChatThreadRecord {
  id: string
  title: string
  reasoningLevel: ReasoningLevel
  messages: ChatMessageRecord[]
  createdAt: string
  updatedAt: string
}

interface IntegrationsAndChatsDb {
  integrations: IntegrationRecord[]
  skills: AgentSkillRecord[]
  chats: ChatThreadRecord[]
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

function getGenAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  })
}

function seedIntegrationsAndChatsDb(): IntegrationsAndChatsDb {
  const now = Date.now()
  const ago = (m: number) => new Date(now - m * 60_000).toISOString()

  const integrations: IntegrationRecord[] = [
    {
      id: 'slack',
      name: 'Slack',
      description: 'Manage Slack messages, channels, users, files, Lists, canvases, and slash triggers.',
      category: 'Communication',
      featured: true,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'workspace', label: 'Workspace Domain', placeholder: 'acme-corp.slack.com' },
        { key: 'defaultChannel', label: 'Default Channel', placeholder: '#agents-alerts' },
        { key: 'botToken', label: 'Bot Token', placeholder: 'xoxb-...', isSecret: true },
      ],
    },
    {
      id: 'gmail',
      name: 'Gmail',
      description: 'Send, read, search, and move Gmail messages or trigger workflows on new threads.',
      category: 'Communication',
      featured: true,
      connected: true,
      connectionLabel: "Agency's Jinshi's Gmail",
      connectedAt: ago(240),
      config: { accountEmail: 'agency@jinshi.sim.ai', labelFilter: 'INBOX' },
      fields: [
        { key: 'accountEmail', label: 'Account Email', placeholder: 'team@company.com' },
        { key: 'labelFilter', label: 'Trigger Label', placeholder: 'INBOX' },
      ],
    },
    {
      id: 'jira',
      name: 'Jira',
      description: 'Manage Jira issues, comments, attachments, and workflow transitions.',
      category: 'Engineering',
      featured: true,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'siteUrl', label: 'Atlassian Site URL', placeholder: 'https://acme.atlassian.net' },
        { key: 'projectKey', label: 'Project Key', placeholder: 'SIM' },
        { key: 'apiToken', label: 'API Token', placeholder: 'ATATT3x...', isSecret: true },
      ],
    },
    {
      id: 'github',
      name: 'GitHub',
      description: 'Interact with GitHub pull requests, issues, commits, or trigger workflows from webhooks.',
      category: 'Engineering',
      featured: true,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'repository', label: 'Default Repository', placeholder: 'org/repo' },
        { key: 'apiToken', label: 'Personal Access Token', placeholder: 'ghp_...', isSecret: true },
      ],
    },
    {
      id: 'google_sheets',
      name: 'Google Sheets',
      description: 'Read, write, append, and update structured data with spreadsheet range selection.',
      category: 'Data',
      featured: true,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'spreadsheetId', label: 'Spreadsheet ID', placeholder: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms' },
        { key: 'sheetName', label: 'Sheet Tab', placeholder: 'Sheet1' },
      ],
    },
    {
      id: 'hubspot',
      name: 'HubSpot',
      description: 'Interact with HubSpot CRM contacts, deals, or trigger workflows from lifecycle changes.',
      category: 'CRM',
      featured: true,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'portalId', label: 'HubSpot Portal ID', placeholder: '24019284' },
        { key: 'apiToken', label: 'Private App Token', placeholder: 'pat-na1-...', isSecret: true },
      ],
    },
    {
      id: 'outlook',
      name: 'Outlook',
      description: 'Read, draft, send, and categorize Microsoft Outlook emails and calendar invites.',
      category: 'Communication',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'accountEmail', label: 'Microsoft 365 Email', placeholder: 'ops@company.com' },
      ],
    },
    {
      id: 'notion',
      name: 'Notion',
      description: 'Query databases, create pages, append blocks, and sync documentation with agents.',
      category: 'Productivity',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'databaseId', label: 'Default Database ID', placeholder: '8a1f...' },
        { key: 'apiToken', label: 'Integration Secret', placeholder: 'ntn_...', isSecret: true },
      ],
    },
    {
      id: 'linear',
      name: 'Linear',
      description: 'Create and triage Linear issues, update cycle states, and sync engineering comments.',
      category: 'Engineering',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'teamKey', label: 'Team Key', placeholder: 'ENG' },
        { key: 'apiToken', label: 'API Key', placeholder: 'lin_api_...', isSecret: true },
      ],
    },
    {
      id: 'google_calendar',
      name: 'Google Calendar',
      description: 'List events, check availability, book meetings, and notify attendees automatically.',
      category: 'Productivity',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'calendarId', label: 'Calendar ID', placeholder: 'primary' },
      ],
    },
    {
      id: 'airtable',
      name: 'Airtable',
      description: 'Read, filter, create, and update Airtable base records across views.',
      category: 'Data',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'baseId', label: 'Base ID', placeholder: 'appXXXXXXXXXXXXXX' },
        { key: 'apiToken', label: 'Personal Access Token', placeholder: 'pat...', isSecret: true },
      ],
    },
    {
      id: 'salesforce',
      name: 'Salesforce',
      description: 'Query SOQL objects, update opportunities, and log agent call summaries in Salesforce.',
      category: 'CRM',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'instanceUrl', label: 'Instance URL', placeholder: 'https://acme.my.salesforce.com' },
        { key: 'apiToken', label: 'Access Token', placeholder: '00D...', isSecret: true },
      ],
    },
    {
      id: 'microsoft_teams',
      name: 'Microsoft Teams',
      description: 'Post adaptive cards, reply to channel threads, and summarize Teams meetings.',
      category: 'Communication',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'teamName', label: 'Team / Channel', placeholder: 'AI Operations' },
        { key: 'webhookUrl', label: 'Incoming Webhook URL', placeholder: 'https://outlook.office.com/webhook/...' },
      ],
    },
    {
      id: 'asana',
      name: 'Asana',
      description: 'Create tasks, assign project owners, and track sprint milestones from workflows.',
      category: 'Productivity',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'projectId', label: 'Project GID', placeholder: '120491...' },
        { key: 'apiToken', label: 'Personal Access Token', placeholder: '1/...', isSecret: true },
      ],
    },
    {
      id: 'zendesk',
      name: 'Zendesk',
      description: 'Fetch support tickets, draft agent replies, and tag escalation priority in Zendesk.',
      category: 'CRM',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'subdomain', label: 'Zendesk Subdomain', placeholder: 'acmesupport' },
        { key: 'apiToken', label: 'API Token', placeholder: 'zd_...', isSecret: true },
      ],
    },
    {
      id: 'dropbox',
      name: 'Dropbox',
      description: 'Sync shared folders, index PDFs into Knowledge Bases, and archive workflow outputs.',
      category: 'Data',
      featured: false,
      connected: false,
      connectionLabel: '',
      connectedAt: null,
      config: {},
      fields: [
        { key: 'folderPath', label: 'Sync Folder Path', placeholder: '/SimExports' },
        { key: 'apiToken', label: 'Access Token', placeholder: 'sl.B...', isSecret: true },
      ],
    },
  ]

  const skills: AgentSkillRecord[] = [
    {
      id: 'skl_triage',
      name: 'Customer Ticket Triage',
      description: 'Classify severity, detect SLA risks, and cite exact policy rules from Knowledge Bases.',
      instructions:
        'Always verify account tier before assigning urgency. Check kb_product_docs for rate-limit or webhook guidance and return structured JSON with priority and owner.',
      tools: ['knowledge_search', 'table_query', 'slack_post'],
      enabled: true,
      createdAt: ago(1800),
      updatedAt: ago(90),
    },
    {
      id: 'skl_crm',
      name: 'CRM Lead Qualification',
      description: 'Enrich inbound leads against ICP criteria and persist normalized rows to Workspace Tables.',
      instructions:
        'Normalize domains to lowercase, compute an ICP fit score between 0 and 100, and insert qualified leads into crm_pipeline or leads_enrichment.',
      tools: ['table_insert', 'http_request'],
      enabled: true,
      createdAt: ago(1200),
      updatedAt: ago(45),
    },
    {
      id: 'skl_pr_jira',
      name: 'PR-to-Jira Synchronization',
      description: 'Extract Jira issue keys from GitHub PR titles and post concise status summaries.',
      instructions:
        'Match issue keys with pattern [A-Z]+-[0-9]+. If missing, notify the author; otherwise post a concise diff summary and transition the Jira issue to In Review.',
      tools: ['github_pr', 'jira_update', 'slack_post'],
      enabled: true,
      createdAt: ago(600),
      updatedAt: ago(20),
    },
  ]

  return {
    integrations,
    skills,
    chats: [],
  }
}

function loadDb(): IntegrationsAndChatsDb {
  ensureDataDir()
  if (!fs.existsSync(INTEGRATIONS_DB_PATH)) {
    const seeded = seedIntegrationsAndChatsDb()
    fs.writeFileSync(INTEGRATIONS_DB_PATH, JSON.stringify(seeded, null, 2), 'utf8')
    return seeded
  }
  try {
    const raw = fs.readFileSync(INTEGRATIONS_DB_PATH, 'utf8')
    const parsed = JSON.parse(raw) as IntegrationsAndChatsDb
    if (!Array.isArray(parsed.integrations)) throw new Error('Invalid integrations db')
    if (!Array.isArray(parsed.skills)) parsed.skills = []
    if (!Array.isArray(parsed.chats)) parsed.chats = []
    return parsed
  } catch {
    const seeded = seedIntegrationsAndChatsDb()
    fs.writeFileSync(INTEGRATIONS_DB_PATH, JSON.stringify(seeded, null, 2), 'utf8')
    return seeded
  }
}

function saveDb(db: IntegrationsAndChatsDb): void {
  ensureDataDir()
  fs.writeFileSync(INTEGRATIONS_DB_PATH, JSON.stringify(db, null, 2), 'utf8')
}

function maskIntegration(item: IntegrationRecord): IntegrationRecord {
  const maskedConfig: Record<string, string> = {}
  const secretKeys = new Set(item.fields.filter((f) => f.isSecret).map((f) => f.key))
  for (const [k, v] of Object.entries(item.config || {})) {
    maskedConfig[k] = secretKeys.has(k) && v ? '••••••••' : v
  }
  return {
    ...item,
    config: maskedConfig,
  }
}

function mapReasoningLevel(level?: unknown): ThinkingLevel {
  if (level === 'Low') return ThinkingLevel.LOW
  if (level === 'Medium') return ThinkingLevel.MEDIUM
  return ThinkingLevel.HIGH
}

function createGithubJiraWorkflowRecord(workspaceName: string): WorkflowRecord {
  const db = loadWorkflowsDb(workspaceName)
  const existing = db.workflows.find((w) => w.name === 'GitHub PR to Jira Sync')
  if (existing) return existing
  const now = new Date().toISOString()
  const n1 = makeId('node')
  const n2 = makeId('node')
  const n3 = makeId('node')
  const n4 = makeId('node')
  const workflow: WorkflowRecord = {
    id: makeId('wf'),
    name: 'GitHub PR to Jira Sync',
    description: 'Triggers on GitHub PR webhooks, summarizes code changes with Gemini, and updates linked Jira tickets.',
    color: '#6f3dfa',
    folderId: null,
    triggerMode: 'webhook',
    nodes: [
      {
        id: n1,
        type: 'github',
        name: 'github_pr_trigger',
        position: { x: 80, y: 180 },
        enabled: true,
        config: {
          repository: 'agency/sim-core',
          event: 'pull_request.opened',
          sampleInput: '{"prNumber": 418, "title": "[SIM-204] Add streaming workflow spans", "author": "maya"}',
        },
      },
      {
        id: n2,
        type: 'agent',
        name: 'pr_summarizer',
        position: { x: 400, y: 180 },
        enabled: true,
        config: {
          model: 'gemini-4-hydrogen',
          systemPrompt: 'Extract the Jira issue key (e.g. SIM-204) and write a crisp 2-bullet changelog comment.',
          userPrompt: 'Pull request payload: <github_pr_trigger.input>',
          structuredOutput: false,
        },
      },
      {
        id: n3,
        type: 'api',
        name: 'jira_issue_update',
        position: { x: 730, y: 180 },
        enabled: true,
        config: {
          method: 'POST',
          url: 'https://api.atlassian.com/ex/jira/issue/comment',
          body: '{"comment": "<pr_summarizer.content>"}',
        },
      },
      {
        id: n4,
        type: 'response',
        name: 'sync_response',
        position: { x: 1050, y: 180 },
        enabled: true,
        config: {
          statusCode: 200,
          bodyTemplate: '{"synced": true, "summary": "<pr_summarizer.content>"}',
        },
      },
    ],
    edges: [
      { id: makeId('edge'), source: n1, sourceHandle: 'out', target: n2, targetHandle: 'in' },
      { id: makeId('edge'), source: n2, sourceHandle: 'out', target: n3, targetHandle: 'in' },
      { id: makeId('edge'), source: n3, sourceHandle: 'out', target: n4, targetHandle: 'in' },
    ],
    variables: {},
    deployment: {
      isDeployed: false,
      deployedAt: null,
      version: 1,
      webhookEnabled: true,
      webhookToken: `wh_${crypto.randomBytes(6).toString('hex')}`,
      scheduleEnabled: false,
      cronExpression: '0 * * * *',
      lastScheduledAt: null,
      requireApiKey: false,
    },
    createdAt: now,
    updatedAt: now,
    lastRunAt: null,
  }
  db.workflows.unshift(workflow)
  saveWorkflowsDb(db)
  return workflow
}

export function registerIntegrationAndChatRoutes(
  app: Express,
  filesBridge: FilesBridgeForWorkflows
): void {
  // Integrations
  app.get('/api/integrations', (_req: Request, res: Response) => {
    const db = loadDb()
    res.json({ integrations: db.integrations.map(maskIntegration) })
  })

  app.post('/api/integrations/:id/connect', (req: Request, res: Response) => {
    const db = loadDb()
    const integration = db.integrations.find((i) => i.id === req.params.id)
    if (!integration) {
      res.status(404).json({ error: 'Integration not found' })
      return
    }
    const now = new Date().toISOString()
    const incomingConfig =
      req.body?.config && typeof req.body.config === 'object'
        ? (req.body.config as Record<string, unknown>)
        : {}
    const nextConfig: Record<string, string> = { ...integration.config }
    for (const field of integration.fields) {
      if (field.key in incomingConfig) {
        const val = String(incomingConfig[field.key] ?? '').trim()
        if (val && val !== '••••••••') {
          nextConfig[field.key] = val
        }
      }
    }
    const label = String(req.body?.connectionLabel || '').trim()
    integration.connected = true
    integration.connectionLabel = label || `${integration.name} Workspace Connection`
    integration.connectedAt = now
    integration.config = nextConfig
    saveDb(db)
    res.json({ integration: maskIntegration(integration) })
  })

  app.post('/api/integrations/:id/disconnect', (req: Request, res: Response) => {
    const db = loadDb()
    const integration = db.integrations.find((i) => i.id === req.params.id)
    if (!integration) {
      res.status(404).json({ error: 'Integration not found' })
      return
    }
    integration.connected = false
    integration.connectionLabel = ''
    integration.connectedAt = null
    integration.config = {}
    saveDb(db)
    res.json({ integration: maskIntegration(integration) })
  })

  app.post('/api/integrations/:id/test', (req: Request, res: Response) => {
    const db = loadDb()
    const integration = db.integrations.find((i) => i.id === req.params.id)
    if (!integration) {
      res.status(404).json({ error: 'Integration not found' })
      return
    }
    const hasFields = Object.values(integration.config || {}).some((v) => String(v).trim().length > 0)
    if (!integration.connected && !hasFields) {
      res.status(400).json({ error: `Configure ${integration.name} connection details before testing.` })
      return
    }
    res.json({
      ok: true,
      latencyMs: 64,
      message: `${integration.name} connection verified (${integration.connectionLabel || 'Ready'}).`,
    })
  })

  // Agent Skills
  app.get('/api/skills', (_req: Request, res: Response) => {
    const db = loadDb()
    res.json({ skills: db.skills })
  })

  app.post('/api/skills', (req: Request, res: Response) => {
    const name = String(req.body?.name || '').trim()
    if (!name) {
      res.status(400).json({ error: 'Skill name is required' })
      return
    }
    const db = loadDb()
    const now = new Date().toISOString()
    const skill: AgentSkillRecord = {
      id: makeId('skl'),
      name,
      description: String(req.body?.description || '').trim(),
      instructions: String(req.body?.instructions || '').trim(),
      tools: Array.isArray(req.body?.tools) ? req.body.tools.map(String) : [],
      enabled: req.body?.enabled !== false,
      createdAt: now,
      updatedAt: now,
    }
    db.skills.unshift(skill)
    saveDb(db)
    res.status(201).json({ skill })
  })

  app.patch('/api/skills/:id', (req: Request, res: Response) => {
    const db = loadDb()
    const skill = db.skills.find((s) => s.id === req.params.id)
    if (!skill) {
      res.status(404).json({ error: 'Skill not found' })
      return
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) skill.name = req.body.name.trim()
    if (typeof req.body?.description === 'string') skill.description = req.body.description.trim()
    if (typeof req.body?.instructions === 'string') skill.instructions = req.body.instructions.trim()
    if (Array.isArray(req.body?.tools)) skill.tools = req.body.tools.map(String)
    if (typeof req.body?.enabled === 'boolean') skill.enabled = req.body.enabled
    skill.updatedAt = new Date().toISOString()
    saveDb(db)
    res.json({ skill })
  })

  app.delete('/api/skills/:id', (req: Request, res: Response) => {
    const db = loadDb()
    const before = db.skills.length
    db.skills = db.skills.filter((s) => s.id !== req.params.id)
    if (db.skills.length === before) {
      res.status(404).json({ error: 'Skill not found' })
      return
    }
    saveDb(db)
    res.json({ ok: true })
  })

  // Persistent Workspace Chats
  app.get('/api/chats', (_req: Request, res: Response) => {
    const db = loadDb()
    res.json({ chats: db.chats })
  })

  app.post('/api/chats', (req: Request, res: Response) => {
    const db = loadDb()
    const now = new Date().toISOString()
    const reasoningLevel: ReasoningLevel =
      req.body?.reasoningLevel === 'Low' || req.body?.reasoningLevel === 'Medium'
        ? req.body.reasoningLevel
        : 'High'
    const chat: ChatThreadRecord = {
      id: makeId('chat'),
      title: String(req.body?.title || 'New chat').trim() || 'New chat',
      reasoningLevel,
      messages: [],
      createdAt: now,
      updatedAt: now,
    }
    db.chats.unshift(chat)
    saveDb(db)
    res.status(201).json({ chat })
  })

  app.delete('/api/chats/:id', (req: Request, res: Response) => {
    const db = loadDb()
    db.chats = db.chats.filter((c) => c.id !== req.params.id)
    saveDb(db)
    res.json({ ok: true })
  })

  app.post('/api/chats/:id/messages', async (req: Request, res: Response) => {
    const db = loadDb()
    const chat = db.chats.find((c) => c.id === req.params.id)
    if (!chat) {
      res.status(404).json({ error: 'Chat not found' })
      return
    }
    const content = String(req.body?.content || '').trim()
    if (!content) {
      res.status(400).json({ error: 'Message content is required' })
      return
    }
    const reasoningLevel: ReasoningLevel =
      req.body?.reasoningLevel === 'Low' || req.body?.reasoningLevel === 'Medium'
        ? req.body.reasoningLevel
        : chat.reasoningLevel || 'High'
    chat.reasoningLevel = reasoningLevel

    const attachments: ChatAttachmentRef[] = Array.isArray(req.body?.attachments)
      ? req.body.attachments
      : []

    const now = new Date().toISOString()
    const userMsg: ChatMessageRecord = {
      id: makeId('msg'),
      role: 'user',
      content,
      reasoningLevel,
      attachments,
      createdAt: now,
    }
    chat.messages.push(userMsg)
    if (chat.messages.length === 1) {
      chat.title = content.length > 44 ? `${content.slice(0, 44).trim()}...` : content
    }

    // Handle explicit workspace action intents cleanly before or alongside Gemini
    const lower = content.toLowerCase()
    if (
      (lower.includes('crm') && (lower.includes('sample') || lower.includes('create') || lower.includes('table'))) ||
      lower.startsWith('/crm')
    ) {
      const table = createCrmSampleTableIfNeeded()
      const assistantMsg: ChatMessageRecord = {
        id: makeId('msg'),
        role: 'assistant',
        content: `Created the **${table.name}** table with ${table.columns.length} columns (\`contact_name\`, \`company\`, \`email\`, \`stage\`, \`deal_value_usd\`, \`priority\`) and ${table.rows.length} sample CRM deals ready for your agents to query or enrich.`,
        reasoningLevel,
        action: { type: 'open_table', id: table.id, label: `Open ${table.name} table` },
        createdAt: new Date().toISOString(),
      }
      chat.messages.push(assistantMsg)
      chat.updatedAt = assistantMsg.createdAt
      saveDb(db)
      res.json({ chat, assistantMessage: assistantMsg, createdTable: table })
      return
    }

    if (
      (lower.includes('github') && lower.includes('jira')) ||
      lower.includes('pull requests to jira')
    ) {
      const wf = createGithubJiraWorkflowRecord(filesBridge.getWorkspaceName())
      const assistantMsg: ChatMessageRecord = {
        id: makeId('msg'),
        role: 'assistant',
        content: `Built the **${wf.name}** workflow with a GitHub PR webhook trigger, Gemini changelog summarizer agent, Jira comment API step, and response output. Connect your GitHub & Jira tokens in Integrations or open the workflow directly on the canvas.`,
        reasoningLevel,
        action: { type: 'open_workflow', id: wf.id, label: `Open ${wf.name}` },
        createdAt: new Date().toISOString(),
      }
      chat.messages.push(assistantMsg)
      chat.updatedAt = assistantMsg.createdAt
      saveDb(db)
      res.json({ chat, assistantMessage: assistantMsg, createdWorkflow: wf })
      return
    }

    const ai = getGenAiClient()
    if (!ai) {
      saveDb(db)
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment.',
        chat,
      })
      return
    }

    const workflowsDb = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const kbs = listKnowledgeBasesSummary()
    const tables = listTablesSummary()
    const files = filesBridge.listFiles().slice(0, 10)
    const connectedIntegrations = db.integrations.filter((i) => i.connected).map((i) => i.name)
    const enabledSkills = db.skills.filter((s) => s.enabled).map((s) => s.name)

    let attachedTextContext = ''
    for (const att of attachments) {
      if (att.kind === 'file') {
        const f = filesBridge.readFileText(att.id)
        if (f) {
          attachedTextContext += `\n[Attached File: ${f.name}]\n${f.content.slice(0, 2500)}\n`
        }
      }
    }

    const workspaceContext = `Workspace: ${filesBridge.getWorkspaceName()}
Workflows: ${workflowsDb.workflows.map((w) => `${w.name} (${w.id})`).join(', ') || 'None'}
Tables: ${tables.map((t) => `${t.name} (${t.rowCount} rows)`).join(', ') || 'None'}
Knowledge Bases: ${kbs.map((k) => `${k.name}${k.description ? ` (${k.description})` : ''}`).join(', ') || 'None'}
Files: ${files.map((f) => f.name).join(', ') || 'None'}
Connected Integrations: ${connectedIntegrations.join(', ') || 'None'}
Active Skills: ${enabledSkills.join(', ') || 'None'}${attachedTextContext}`

    const wantsWorkflow =
      lower.startsWith('/workflow') ||
      /\b(build|create|generate|design|construi|cr[eé]e|g[eé]n[eè]re)\b.*\b(workflow|agent|pipeline|automation|flux)\b/i.test(
        content
      )

    try {
      if (wantsWorkflow) {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${workspaceContext}\n\nRequest:\n${content}`,
          config: {
            thinkingConfig: { thinkingLevel: mapReasoningLevel(reasoningLevel) },
            systemInstruction:
              'You are Sim, an expert AI workflow architect. Design a clean connected workflow in JSON using valid block types (starter, agent, router, condition, function, api, knowledge, table, file, evaluator, response, slack, gmail, github, notion).',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                workflowName: { type: Type.STRING },
                workflowDescription: { type: Type.STRING },
                nodes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      type: { type: Type.STRING },
                      name: { type: Type.STRING },
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      systemPrompt: { type: Type.STRING },
                      userPrompt: { type: Type.STRING },
                    },
                  },
                },
                edges: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      source: { type: Type.STRING },
                      target: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        })

        const parsed = JSON.parse((response.text || '{}').trim()) as {
          reply?: string
          workflowName?: string
          workflowDescription?: string
          nodes?: Array<{
            id: string
            type: BlockType
            name: string
            x: number
            y: number
            systemPrompt?: string
            userPrompt?: string
          }>
          edges?: Array<{ source: string; target: string }>
        }

        let createdWorkflow: WorkflowRecord | null = null
        if (parsed.nodes && parsed.nodes.length > 0) {
          const wfNow = new Date().toISOString()
          const nodes: WorkflowNodeRecord[] = parsed.nodes.map((n, idx) => ({
            id: n.id || makeId('node'),
            type: n.type || (idx === 0 ? 'starter' : 'agent'),
            name: (n.name || `block_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_'),
            position: { x: Number(n.x ?? 80 + idx * 300), y: Number(n.y ?? 180) },
            enabled: true,
            config:
              n.type === 'starter'
                ? { triggerType: 'chat', sampleInput: content }
                : n.type === 'agent'
                  ? {
                      model: 'gemini-4-hydrogen',
                      systemPrompt: n.systemPrompt || 'You are a helpful Sim AI agent.',
                      userPrompt: n.userPrompt || '<start.input>',
                    }
                  : {},
          }))
          const edges: WorkflowEdgeRecord[] = (parsed.edges || []).map((e) => ({
            id: makeId('edge'),
            source: e.source,
            sourceHandle: 'out',
            target: e.target,
            targetHandle: 'in',
          }))
          createdWorkflow = {
            id: makeId('wf'),
            name: parsed.workflowName || 'Generated Workflow',
            description: parsed.workflowDescription || '',
            color: '#33b4ff',
            folderId: null,
            triggerMode: 'chat',
            nodes,
            edges,
            variables: {},
            deployment: {
              isDeployed: false,
              deployedAt: null,
              version: 1,
              webhookEnabled: false,
              webhookToken: `wh_${crypto.randomBytes(6).toString('hex')}`,
              scheduleEnabled: false,
              cronExpression: '0 * * * *',
              lastScheduledAt: null,
              requireApiKey: false,
            },
            createdAt: wfNow,
            updatedAt: wfNow,
            lastRunAt: null,
          }
          workflowsDb.workflows.unshift(createdWorkflow)
          saveWorkflowsDb(workflowsDb)
        }

        const assistantMsg: ChatMessageRecord = {
          id: makeId('msg'),
          role: 'assistant',
          content: parsed.reply || 'Workflow generated and added to your workspace.',
          reasoningLevel,
          action: createdWorkflow
            ? { type: 'open_workflow', id: createdWorkflow.id, label: `Open ${createdWorkflow.name}` }
            : null,
          createdAt: new Date().toISOString(),
        }
        chat.messages.push(assistantMsg)
        chat.updatedAt = assistantMsg.createdAt
        saveDb(db)
        res.json({ chat, assistantMessage: assistantMsg, createdWorkflow })
        return
      }

      const historyText = chat.messages
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'User' : 'Sim'}: ${m.content}`)
        .join('\n')

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `${workspaceContext}\n\nConversation:\n${historyText}`,
        config: {
          thinkingConfig: { thinkingLevel: mapReasoningLevel(reasoningLevel) },
          systemInstruction:
            'You are Sim, the workspace assistant inside Sim Studio. Respond directly and practically using the user workspace workflows, tables, knowledge bases, files, skills, and integrations. Match the user language (French or English).',
        },
      })

      const assistantMsg: ChatMessageRecord = {
        id: makeId('msg'),
        role: 'assistant',
        content: (response.text || '').trim() || 'Done.',
        reasoningLevel,
        createdAt: new Date().toISOString(),
      }
      chat.messages.push(assistantMsg)
      chat.updatedAt = assistantMsg.createdAt
      saveDb(db)
      res.json({ chat, assistantMessage: assistantMsg })
    } catch (err) {
      saveDb(db)
      const msg = err instanceof Error ? err.message : 'Chat generation failed'
      res.status(500).json({ error: msg, chat })
    }
  })
}
