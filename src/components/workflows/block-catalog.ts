import type { ComponentType } from 'react'
import {
  Bot,
  Clock,
  Code2,
  Database,
  FileText,
  GitBranch,
  Globe,
  Layers,
  Mail,
  MessageSquare,
  Play,
  Repeat,
  Route,
  Scale,
  Send,
  Table2,
  Webhook,
  BookOpen,
  GitPullRequest,
} from 'lucide-react'
import type { BlockType, WorkflowNode } from '@/src/types/sim'

export interface BlockDefinition {
  type: BlockType
  label: string
  category: 'Triggers' | 'AI' | 'Control Flow' | 'Data & Code' | 'Workspace' | 'Integrations'
  description: string
  color: string
  icon: ComponentType<{ className?: string }>
  defaultNamePrefix: string
  defaultConfig: Record<string, unknown>
  outputs: string[]
}

export const BLOCK_CATALOG: BlockDefinition[] = [
  {
    type: 'starter',
    label: 'Starter',
    category: 'Triggers',
    description: 'Entry trigger for manual, chat, API, webhook, or scheduled runs.',
    color: '#33b4ff',
    icon: Play,
    defaultNamePrefix: 'start',
    defaultConfig: {
      triggerType: 'manual',
      sampleInput: 'Hello, analyze this workspace request.',
    },
    outputs: ['input', 'payload', 'trigger', 'timestamp'],
  },
  {
    type: 'agent',
    label: 'Agent',
    category: 'AI',
    description: 'Run Gemini reasoning with system prompts, tools, and JSON schemas.',
    color: '#6f3dfa',
    icon: Bot,
    defaultNamePrefix: 'agent',
    defaultConfig: {
      model: 'gemini-4-hydrogen',
      systemPrompt: 'You are a helpful, precise AI agent inside Sim Studio.',
      userPrompt: '<start.input>',
      tools: [],
      structuredOutput: false,
      schemaFields: [],
    },
    outputs: ['content', 'json', 'model'],
  },
  {
    type: 'router',
    label: 'Router',
    category: 'AI',
    description: 'LLM-powered intent router dispatching execution down matching branches.',
    color: '#0ea5e9',
    icon: Route,
    defaultNamePrefix: 'router',
    defaultConfig: {
      model: 'gemini-4-hydrogen',
      prompt: '<start.input>',
      routes: [
        { id: 'route_1', title: 'Path A', description: 'Primary category or standard inquiries' },
        { id: 'route_2', title: 'Path B', description: 'Escalations, edge cases, or secondary intents' },
      ],
    },
    outputs: ['selectedRouteId', 'selectedRouteTitle', 'reason'],
  },
  {
    type: 'evaluator',
    label: 'Evaluator',
    category: 'AI',
    description: 'Score outputs against a rubric (0-100) and emit pass/fail metrics.',
    color: '#8b5cf6',
    icon: Scale,
    defaultNamePrefix: 'evaluator',
    defaultConfig: {
      model: 'gemini-4-hydrogen',
      criteria: 'Accuracy, conciseness, and completeness.',
      minScore: 70,
      targetText: '<agent_1.content>',
    },
    outputs: ['score', 'passed', 'feedback'],
  },
  {
    type: 'condition',
    label: 'Condition',
    category: 'Control Flow',
    description: 'Deterministic JavaScript if / else if / else branching.',
    color: '#f59e0b',
    icon: GitBranch,
    defaultNamePrefix: 'condition',
    defaultConfig: {
      branches: [
        { id: 'if_1', label: 'If True', expression: 'Boolean(input)' },
        { id: 'else', label: 'Else', expression: 'true' },
      ],
    },
    outputs: ['matchedBranchId', 'matchedLabel'],
  },
  {
    type: 'loop',
    label: 'Loop',
    category: 'Control Flow',
    description: 'Iterate over collections (forEach) or fixed counts (for).',
    color: '#ec4899',
    icon: Repeat,
    defaultNamePrefix: 'loop',
    defaultConfig: {
      loopType: 'forEach',
      collectionExpr: 'input.items || []',
      maxIterations: 10,
      itemTransformCode: 'return item;',
    },
    outputs: ['count', 'results'],
  },
  {
    type: 'parallel',
    label: 'Parallel',
    category: 'Control Flow',
    description: 'Fan out execution concurrently across multiple downstream branches.',
    color: '#14b8a6',
    icon: Layers,
    defaultNamePrefix: 'parallel',
    defaultConfig: {
      branches: 2,
    },
    outputs: ['branches', 'dispatchedHandles'],
  },
  {
    type: 'wait',
    label: 'Wait',
    category: 'Control Flow',
    description: 'Pause workflow execution for a configured duration in milliseconds.',
    color: '#64748b',
    icon: Clock,
    defaultNamePrefix: 'wait',
    defaultConfig: {
      delayMs: 500,
    },
    outputs: ['waitedMs'],
  },
  {
    type: 'function',
    label: 'Function',
    category: 'Data & Code',
    description: 'Run sandboxed JavaScript transforms over upstream context.',
    color: '#ef4444',
    icon: Code2,
    defaultNamePrefix: 'function',
    defaultConfig: {
      code: 'return {\n  processed: true,\n  summary: String(input.input || "").trim()\n};',
    },
    outputs: ['result'],
  },
  {
    type: 'api',
    label: 'API',
    category: 'Data & Code',
    description: 'Execute HTTP GET/POST/PUT/DELETE requests to external endpoints.',
    color: '#2563eb',
    icon: Globe,
    defaultNamePrefix: 'api',
    defaultConfig: {
      method: 'GET',
      url: 'https://api.github.com/repos/simstudioai/sim',
      headersJson: '{}',
      bodyTemplate: '',
    },
    outputs: ['status', 'ok', 'data'],
  },
  {
    type: 'response',
    label: 'Response',
    category: 'Data & Code',
    description: 'Shape and return the final HTTP or Chat output payload.',
    color: '#16a34a',
    icon: Send,
    defaultNamePrefix: 'response',
    defaultConfig: {
      statusCode: 200,
      bodyTemplate: '{"output": "<start.input>"}',
    },
    outputs: ['statusCode', 'body'],
  },
  {
    type: 'knowledge',
    label: 'Knowledge',
    category: 'Workspace',
    description: 'Retrieve relevant chunks from a Workspace Knowledge Base.',
    color: '#0891b2',
    icon: Database,
    defaultNamePrefix: 'knowledge',
    defaultConfig: {
      knowledgeBaseId: 'kb_product_docs',
      query: '<start.input>',
      topK: 4,
    },
    outputs: ['query', 'matchCount', 'matches', 'context'],
  },
  {
    type: 'table',
    label: 'Table',
    category: 'Workspace',
    description: 'Query, insert, update, or delete rows in Workspace Tables.',
    color: '#33c482',
    icon: Table2,
    defaultNamePrefix: 'table',
    defaultConfig: {
      tableId: 'tbl_tickets',
      operation: 'query',
      limit: 20,
      rowDataTemplate: '{}',
    },
    outputs: ['ok', 'rows', 'row', 'count'],
  },
  {
    type: 'file',
    label: 'File',
    category: 'Workspace',
    description: 'Read, write, or list documents in Workspace Files.',
    color: '#6366f1',
    icon: FileText,
    defaultNamePrefix: 'file',
    defaultConfig: {
      operation: 'list',
      fileName: 'output.md',
      contentTemplate: '<start.input>',
    },
    outputs: ['id', 'name', 'content', 'files'],
  },
  {
    type: 'slack',
    label: 'Slack',
    category: 'Integrations',
    description: 'Post formatted notifications or thread replies to a Slack channel.',
    color: '#e11d48',
    icon: MessageSquare,
    defaultNamePrefix: 'slack',
    defaultConfig: {
      channel: '#general',
      messageTemplate: '<start.input>',
    },
    outputs: ['delivered', 'channel', 'payload'],
  },
  {
    type: 'github',
    label: 'GitHub',
    category: 'Integrations',
    description: 'Create issues, comment on pull requests, or read repository metadata.',
    color: '#18181b',
    icon: GitPullRequest,
    defaultNamePrefix: 'github',
    defaultConfig: {
      repo: 'simstudioai/sim',
      action: 'comment_pr',
      messageTemplate: '<start.input>',
    },
    outputs: ['delivered', 'payload'],
  },
  {
    type: 'notion',
    label: 'Notion',
    category: 'Integrations',
    description: 'Create or append structured blocks into a Notion database page.',
    color: '#52525b',
    icon: BookOpen,
    defaultNamePrefix: 'notion',
    defaultConfig: {
      database: 'Engineering Docs',
      messageTemplate: '<start.input>',
    },
    outputs: ['delivered', 'payload'],
  },
  {
    type: 'gmail',
    label: 'Gmail',
    category: 'Integrations',
    description: 'Compose and send transactional email summaries via Gmail.',
    color: '#dc2626',
    icon: Mail,
    defaultNamePrefix: 'gmail',
    defaultConfig: {
      to: 'team@sim.ai',
      subject: 'Workflow Notification',
      messageTemplate: '<start.input>',
    },
    outputs: ['delivered', 'payload'],
  },
  {
    type: 'webhook',
    label: 'Webhook',
    category: 'Integrations',
    description: 'Dispatch signed JSON webhook events to an external subscriber.',
    color: '#d97706',
    icon: Webhook,
    defaultNamePrefix: 'webhook',
    defaultConfig: {
      endpoint: 'https://example.com/webhook',
      payloadTemplate: '{"event": "workflow.completed"}',
    },
    outputs: ['delivered', 'payload'],
  },
]

export const BLOCK_BY_TYPE = new Map<BlockType, BlockDefinition>(
  BLOCK_CATALOG.map((b) => [b.type, b])
)

export function getOutputHandlesForNode(node: WorkflowNode): Array<{ id: string; label?: string }> {
  if (node.type === 'condition') {
    const branches = Array.isArray(node.config?.branches)
      ? (node.config.branches as Array<{ id: string; label: string }>)
      : []
    if (branches.length > 0) {
      return branches.map((b) => ({ id: b.id, label: b.label }))
    }
  }
  if (node.type === 'router') {
    const routes = Array.isArray(node.config?.routes)
      ? (node.config.routes as Array<{ id: string; title: string }>)
      : []
    if (routes.length > 0) {
      return routes.map((r) => ({ id: r.id, label: r.title }))
    }
  }
  if (node.type === 'parallel') {
    const count = Math.max(2, Math.min(6, Number(node.config?.branches || 2)))
    return Array.from({ length: count }, (_, i) => ({
      id: `branch_${i + 1}`,
      label: `Branch ${i + 1}`,
    }))
  }
  return [{ id: 'out' }]
}

export function getNodeSummaryText(node: WorkflowNode): string {
  const cfg = node.config || {}
  switch (node.type) {
    case 'starter':
      return `Trigger: ${String(cfg.triggerType || 'manual')}`
    case 'agent':
      return `${String(cfg.model || 'gemini-4-hydrogen')}${cfg.structuredOutput ? ' · JSON' : ''}`
    case 'router': {
      const routes = Array.isArray(cfg.routes) ? cfg.routes.length : 0
      return `${routes} semantic routes`
    }
    case 'condition': {
      const branches = Array.isArray(cfg.branches) ? cfg.branches.length : 0
      return `${branches} conditional branches`
    }
    case 'loop':
      return `${String(cfg.loopType || 'forEach')} · max ${String(cfg.maxIterations || 10)}`
    case 'parallel':
      return `${String(cfg.branches || 2)} concurrent branches`
    case 'function':
      return 'Sandboxed JS transform'
    case 'api':
      return `${String(cfg.method || 'GET')} ${String(cfg.url || '').slice(0, 28) || 'endpoint'}`
    case 'knowledge':
      return `KB query · top ${String(cfg.topK || 4)}`
    case 'table':
      return `${String(cfg.operation || 'query').toUpperCase()} table`
    case 'file':
      return `${String(cfg.operation || 'read').toUpperCase()} workspace file`
    case 'evaluator':
      return `Rubric min ${String(cfg.minScore ?? 70)}/100`
    case 'wait':
      return `Delay ${String(cfg.delayMs || 500)}ms`
    case 'response':
      return `HTTP ${String(cfg.statusCode || 200)} output`
    default:
      return String(cfg.channel || cfg.repo || cfg.database || cfg.to || 'Integration action')
  }
}
