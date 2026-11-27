import type { Express, Request, Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import vm from 'node:vm'
import dns from 'node:dns/promises'
import net from 'node:net'
import { GoogleGenAI, Type } from '@google/genai'
import { listKnowledgeBasesSummary, queryKnowledgeBase } from './server-knowledge.ts'
import { executeTableOperation, listTablesSummary } from './server-tables.ts'

const DATA_DIR = path.resolve(process.cwd(), '.sim-files-data')
const WORKFLOWS_DB_PATH = path.join(DATA_DIR, 'workflows.json')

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

export interface WorkflowNodeRecord {
  id: string
  type: BlockType
  name: string
  position: { x: number; y: number }
  enabled: boolean
  config: Record<string, unknown>
}

export interface WorkflowEdgeRecord {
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
  nodes: WorkflowNodeRecord[]
  edges: WorkflowEdgeRecord[]
  variables: Record<string, string>
  deployment: WorkflowDeployment
  createdAt: string
  updatedAt: string
  lastRunAt: string | null
}

export interface WorkflowFolderRecord {
  id: string
  name: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface ExecutionSpanRecord {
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

export interface ExecutionLogRecord {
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
  spans: ExecutionSpanRecord[]
}

export interface EnvVarRecord {
  key: string
  value: string
  isSecret: boolean
  updatedAt: string
}

export interface ApiKeyRecord {
  id: string
  name: string
  prefix: string
  keyHash: string
  createdAt: string
  lastUsedAt: string | null
}

export interface WorkspaceSettingsRecord {
  workspaceName: string
  defaultModel: string
  mcpEnabled: boolean
}

interface WorkflowsDb {
  folders: WorkflowFolderRecord[]
  workflows: WorkflowRecord[]
  logs: ExecutionLogRecord[]
  envVars: EnvVarRecord[]
  apiKeys: ApiKeyRecord[]
  settings: WorkspaceSettingsRecord
}

export interface FilesBridgeForWorkflows {
  listFiles: () => Array<{ id: string; name: string; type: string; size: number; isBinary: boolean; updatedAt: string }>
  readFileText: (fileIdOrName: string) => { id: string; name: string; content: string } | null
  writeFileText: (name: string, content: string, type?: string) => { id: string; name: string; size: number }
  getWorkspaceName: () => string
  setWorkspaceName: (name: string) => void
}

interface WorkflowTemplate {
  id: string
  name: string
  description: string
  category: 'Agents' | 'RAG' | 'Automation' | 'Evaluation' | 'Data'
  color: string
  triggerMode: WorkflowRecord['triggerMode']
  nodes: WorkflowNodeRecord[]
  edges: WorkflowEdgeRecord[]
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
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

function resolveGeminiModel(requested?: unknown): string {
  const raw = String(requested || '').trim().toLowerCase()
  if (raw === 'gemini-3.1-flash-lite' || raw === 'flash-lite') return 'gemini-3.1-flash-lite'
  return 'gemini-4-hydrogen'
}

function getTemplates(): WorkflowTemplate[] {
  return [
    {
      id: 'tpl_rag_support',
      name: 'Support Triage & RAG Agent',
      description:
        'Queries your workspace Knowledge Base, classifies intent with an LLM Router, and dispatches to specialized Billing or Technical support agents.',
      category: 'RAG',
      color: '#33b4ff',
      triggerMode: 'chat',
      nodes: [
        {
          id: 'n_start',
          type: 'starter',
          name: 'start',
          position: { x: 80, y: 200 },
          enabled: true,
          config: {
            triggerType: 'chat',
            sampleInput: 'Our webhook delivery to Slack is getting 429 rate limits after upgrading.',
          },
        },
        {
          id: 'n_kb',
          type: 'knowledge',
          name: 'kb_lookup',
          position: { x: 370, y: 200 },
          enabled: true,
          config: {
            knowledgeBaseId: 'kb_product_docs',
            query: '<start.input>',
            topK: 4,
          },
        },
        {
          id: 'n_router',
          type: 'router',
          name: 'intent_router',
          position: { x: 670, y: 200 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            prompt: 'Classify the customer message into billing or technical support.\nMessage: <start.input>',
            routes: [
              { id: 'route_technical', title: 'Technical', description: 'APIs, webhooks, rate limits, bugs, SDKs, or knowledge base issues' },
              { id: 'route_billing', title: 'Billing', description: 'Invoices, seat pricing, refunds, subscriptions, or payment issues' },
            ],
          },
        },
        {
          id: 'n_tech_agent',
          type: 'agent',
          name: 'technical_agent',
          position: { x: 990, y: 90 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt:
              'You are a senior solutions engineer at Sim. Answer concisely using the retrieved knowledge context and provide concrete debugging steps.',
            userPrompt: 'Customer issue: <start.input>\n\nKnowledge base context:\n<kb_lookup.context>',
            tools: ['knowledge_search', 'table_query'],
            structuredOutput: false,
          },
        },
        {
          id: 'n_bill_agent',
          type: 'agent',
          name: 'billing_agent',
          position: { x: 990, y: 310 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt:
              'You are a billing specialist. Be clear, polite, and cite policy details from context.',
            userPrompt: 'Billing inquiry: <start.input>\n\nContext:\n<kb_lookup.context>',
            tools: ['table_query'],
            structuredOutput: false,
          },
        },
        {
          id: 'n_resp',
          type: 'response',
          name: 'final_response',
          position: { x: 1320, y: 200 },
          enabled: true,
          config: {
            statusCode: 200,
            bodyTemplate: '{"reply": "<technical_agent.content><billing_agent.content>", "route": "<intent_router.selectedRouteTitle>"}',
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'n_start', sourceHandle: 'out', target: 'n_kb', targetHandle: 'in' },
        { id: 'e_2', source: 'n_kb', sourceHandle: 'out', target: 'n_router', targetHandle: 'in' },
        { id: 'e_3', source: 'n_router', sourceHandle: 'route_technical', target: 'n_tech_agent', targetHandle: 'in' },
        { id: 'e_4', source: 'n_router', sourceHandle: 'route_billing', target: 'n_bill_agent', targetHandle: 'in' },
        { id: 'e_5', source: 'n_tech_agent', sourceHandle: 'out', target: 'n_resp', targetHandle: 'in' },
        { id: 'e_6', source: 'n_bill_agent', sourceHandle: 'out', target: 'n_resp', targetHandle: 'in' },
      ],
    },
    {
      id: 'tpl_lead_pipeline',
      name: 'Lead Enrichment & Table Sync',
      description:
        'Normalizes inbound lead payloads via Function block, scores ICP fit with Gemini structured output, and inserts rows into Workspace Tables.',
      category: 'Data',
      color: '#33c482',
      triggerMode: 'api',
      nodes: [
        {
          id: 'n_start',
          type: 'starter',
          name: 'start',
          position: { x: 80, y: 180 },
          enabled: true,
          config: {
            triggerType: 'api',
            sampleInput: '{"company": "Vanguard Robotics", "domain": "vanguard.bot", "employees": 240, "useCase": "Autonomous QA agent pipelines"}',
          },
        },
        {
          id: 'n_fn',
          type: 'function',
          name: 'normalize_lead',
          position: { x: 370, y: 180 },
          enabled: true,
          config: {
            code: `let raw = input.payload || input.input;
if (typeof raw === 'string') {
  try { raw = JSON.parse(raw); } catch { raw = { company: raw }; }
}
return {
  company: String(raw.company || 'Unknown Co').trim(),
  domain: String(raw.domain || '').toLowerCase().trim(),
  employees: Number(raw.employees || 0),
  useCase: String(raw.useCase || 'General automation')
};`,
          },
        },
        {
          id: 'n_agent',
          type: 'agent',
          name: 'icp_scorer',
          position: { x: 670, y: 180 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt: 'Score the B2B AI automation prospect from 0 to 100 and output a crisp 1-sentence qualification note.',
            userPrompt: 'Company: <normalize_lead.company>, Domain: <normalize_lead.domain>, Employees: <normalize_lead.employees>, Use case: <normalize_lead.useCase>',
            structuredOutput: true,
            schemaFields: [
              { name: 'icp_score', type: 'number', description: 'Score 0-100' },
              { name: 'stage', type: 'string', description: 'Enriched or Qualified' },
              { name: 'ai_notes', type: 'string', description: 'One concise qualification note' },
            ],
          },
        },
        {
          id: 'n_tbl',
          type: 'table',
          name: 'save_lead',
          position: { x: 980, y: 180 },
          enabled: true,
          config: {
            tableId: 'tbl_leads',
            operation: 'insert',
            rowDataTemplate: '{"company": "<normalize_lead.company>", "domain": "<normalize_lead.domain>", "icp_score": "<icp_scorer.json.icp_score>", "stage": "<icp_scorer.json.stage>", "ai_notes": "<icp_scorer.json.ai_notes>"}',
          },
        },
        {
          id: 'n_resp',
          type: 'response',
          name: 'response',
          position: { x: 1290, y: 180 },
          enabled: true,
          config: {
            statusCode: 200,
            bodyTemplate: '{"saved": true, "company": "<normalize_lead.company>", "score": "<icp_scorer.json.icp_score>"}',
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'n_start', sourceHandle: 'out', target: 'n_fn', targetHandle: 'in' },
        { id: 'e_2', source: 'n_fn', sourceHandle: 'out', target: 'n_agent', targetHandle: 'in' },
        { id: 'e_3', source: 'n_agent', sourceHandle: 'out', target: 'n_tbl', targetHandle: 'in' },
        { id: 'e_4', source: 'n_tbl', sourceHandle: 'out', target: 'n_resp', targetHandle: 'in' },
      ],
    },
    {
      id: 'tpl_research_eval',
      name: 'Multi-Agent Research & Evaluator',
      description:
        'Fans out across parallel analyst agents, synthesizes a brief, evaluates quality against a strict rubric, and branches on pass/fail.',
      category: 'Evaluation',
      color: '#8b5cf6',
      triggerMode: 'manual',
      nodes: [
        {
          id: 'n_start',
          type: 'starter',
          name: 'start',
          position: { x: 70, y: 200 },
          enabled: true,
          config: {
            triggerType: 'manual',
            sampleInput: 'Evaluate enterprise adoption drivers for agentic workflow orchestration in 2026.',
          },
        },
        {
          id: 'n_parallel',
          type: 'parallel',
          name: 'fan_out',
          position: { x: 340, y: 200 },
          enabled: true,
          config: {
            branches: 2,
          },
        },
        {
          id: 'n_market',
          type: 'agent',
          name: 'market_analyst',
          position: { x: 630, y: 90 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt: 'Provide 3 concise, concrete market adoption points with zero fluff.',
            userPrompt: 'Topic: <start.input>',
          },
        },
        {
          id: 'n_risk',
          type: 'agent',
          name: 'risk_analyst',
          position: { x: 630, y: 310 },
          enabled: true,
          config: {
            model: 'gemini-3.1-flash-lite',
            systemPrompt: 'Provide 3 concise technical & governance risks.',
            userPrompt: 'Topic: <start.input>',
          },
        },
        {
          id: 'n_eval',
          type: 'evaluator',
          name: 'quality_gate',
          position: { x: 940, y: 200 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            criteria: 'Clarity, balanced market + risk coverage, actionable specificity, and concise structure.',
            minScore: 70,
            targetText: 'Market:\n<market_analyst.content>\n\nRisks:\n<risk_analyst.content>',
          },
        },
        {
          id: 'n_cond',
          type: 'condition',
          name: 'score_check',
          position: { x: 1230, y: 200 },
          enabled: true,
          config: {
            branches: [
              { id: 'if_pass', label: 'Passed (>=70)', expression: 'Number(context.quality_gate?.score || 0) >= 70' },
              { id: 'else', label: 'Needs Revision', expression: 'true' },
            ],
          },
        },
        {
          id: 'n_resp_ok',
          type: 'response',
          name: 'publish_brief',
          position: { x: 1530, y: 120 },
          enabled: true,
          config: {
            statusCode: 200,
            bodyTemplate: '{"status": "approved", "score": "<quality_gate.score>", "market": "<market_analyst.content>", "risks": "<risk_analyst.content>"}',
          },
        },
        {
          id: 'n_resp_fail',
          type: 'response',
          name: 'flag_review',
          position: { x: 1530, y: 290 },
          enabled: true,
          config: {
            statusCode: 202,
            bodyTemplate: '{"status": "needs_review", "score": "<quality_gate.score>", "feedback": "<quality_gate.feedback>"}',
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'n_start', sourceHandle: 'out', target: 'n_parallel', targetHandle: 'in' },
        { id: 'e_2', source: 'n_parallel', sourceHandle: 'branch_1', target: 'n_market', targetHandle: 'in' },
        { id: 'e_3', source: 'n_parallel', sourceHandle: 'branch_2', target: 'n_risk', targetHandle: 'in' },
        { id: 'e_4', source: 'n_market', sourceHandle: 'out', target: 'n_eval', targetHandle: 'in' },
        { id: 'e_5', source: 'n_risk', sourceHandle: 'out', target: 'n_eval', targetHandle: 'in' },
        { id: 'e_6', source: 'n_eval', sourceHandle: 'out', target: 'n_cond', targetHandle: 'in' },
        { id: 'e_7', source: 'n_cond', sourceHandle: 'if_pass', target: 'n_resp_ok', targetHandle: 'in' },
        { id: 'e_8', source: 'n_cond', sourceHandle: 'else', target: 'n_resp_fail', targetHandle: 'in' },
      ],
    },
    {
      id: 'tpl_webhook_ticket',
      name: 'Webhook Ticket Logger & Notifier',
      description:
        'Captures incoming webhook alerts, summarizes root cause with an Agent, logs the ticket to customer_tickets table, and returns a clean JSON ack.',
      category: 'Automation',
      color: '#f59e0b',
      triggerMode: 'webhook',
      nodes: [
        {
          id: 'n_start',
          type: 'starter',
          name: 'start',
          position: { x: 80, y: 180 },
          enabled: true,
          config: {
            triggerType: 'webhook',
            sampleInput: '{"email": "ops@nordiccloud.io", "alert": "Queue lag exceeded 120s on EU-West worker"}',
          },
        },
        {
          id: 'n_agent',
          type: 'agent',
          name: 'triage_agent',
          position: { x: 380, y: 180 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt: 'Extract structured ticket metadata from the alert payload.',
            userPrompt: 'Payload: <start.input>',
            structuredOutput: true,
            schemaFields: [
              { name: 'category', type: 'string', description: 'Technical or Billing' },
              { name: 'priority', type: 'string', description: 'low, medium, high, or urgent' },
              { name: 'summary', type: 'string', description: 'Short 1-line summary' },
            ],
          },
        },
        {
          id: 'n_tbl',
          type: 'table',
          name: 'insert_ticket',
          position: { x: 700, y: 180 },
          enabled: true,
          config: {
            tableId: 'tbl_tickets',
            operation: 'insert',
            rowDataTemplate: '{"ticket_id": "SIM-AUTO", "customer_email": "webhook@sim.ai", "category": "<triage_agent.json.category>", "priority": "<triage_agent.json.priority>", "resolved": false, "summary": "<triage_agent.json.summary>"}',
          },
        },
        {
          id: 'n_resp',
          type: 'response',
          name: 'ack',
          position: { x: 1020, y: 180 },
          enabled: true,
          config: {
            statusCode: 201,
            bodyTemplate: '{"logged": true, "summary": "<triage_agent.json.summary>", "priority": "<triage_agent.json.priority>"}',
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'n_start', sourceHandle: 'out', target: 'n_agent', targetHandle: 'in' },
        { id: 'e_2', source: 'n_agent', sourceHandle: 'out', target: 'n_tbl', targetHandle: 'in' },
        { id: 'e_3', source: 'n_tbl', sourceHandle: 'out', target: 'n_resp', targetHandle: 'in' },
      ],
    },
    {
      id: 'tpl_batch_loop',
      name: 'Batch Dataset Iterator (Loop)',
      description:
        'Reads rows from agent_eval_dataset, iterates through items in a Loop block, and summarizes batch health.',
      category: 'Automation',
      color: '#ec4899',
      triggerMode: 'manual',
      nodes: [
        {
          id: 'n_start',
          type: 'starter',
          name: 'start',
          position: { x: 80, y: 180 },
          enabled: true,
          config: { triggerType: 'manual', sampleInput: 'Run batch evaluation summary' },
        },
        {
          id: 'n_tbl',
          type: 'table',
          name: 'fetch_cases',
          position: { x: 360, y: 180 },
          enabled: true,
          config: { tableId: 'tbl_evals', operation: 'query', limit: 10 },
        },
        {
          id: 'n_loop',
          type: 'loop',
          name: 'eval_loop',
          position: { x: 660, y: 180 },
          enabled: true,
          config: {
            loopType: 'forEach',
            collectionExpr: 'context.fetch_cases?.rows || []',
            maxIterations: 10,
            itemTransformCode: 'return { id: item.id, case_name: item.data?.case_name, score: item.data?.last_score, passed: item.data?.passed };',
          },
        },
        {
          id: 'n_agent',
          type: 'agent',
          name: 'batch_summarizer',
          position: { x: 960, y: 180 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt: 'Summarize the batch evaluation results in 3 crisp bullet points.',
            userPrompt: 'Results: <eval_loop.results>',
          },
        },
        {
          id: 'n_resp',
          type: 'response',
          name: 'response',
          position: { x: 1260, y: 180 },
          enabled: true,
          config: {
            statusCode: 200,
            bodyTemplate: '{"count": "<eval_loop.count>", "summary": "<batch_summarizer.content>"}',
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'n_start', sourceHandle: 'out', target: 'n_tbl', targetHandle: 'in' },
        { id: 'e_2', source: 'n_tbl', sourceHandle: 'out', target: 'n_loop', targetHandle: 'in' },
        { id: 'e_3', source: 'n_loop', sourceHandle: 'out', target: 'n_agent', targetHandle: 'in' },
        { id: 'e_4', source: 'n_agent', sourceHandle: 'out', target: 'n_resp', targetHandle: 'in' },
      ],
    },
    {
      id: 'tpl_file_spec_writer',
      name: 'Spec Writer to Workspace Files',
      description:
        'Drafts technical documentation with an Agent and saves the rendered Markdown artifact directly into Workspace Files.',
      category: 'Agents',
      color: '#6366f1',
      triggerMode: 'chat',
      nodes: [
        {
          id: 'n_start',
          type: 'starter',
          name: 'start',
          position: { x: 80, y: 180 },
          enabled: true,
          config: {
            triggerType: 'chat',
            sampleInput: 'Write an RFC spec for webhook idempotency keys in Sim Studio.',
          },
        },
        {
          id: 'n_agent',
          type: 'agent',
          name: 'rfc_author',
          position: { x: 390, y: 180 },
          enabled: true,
          config: {
            model: 'gemini-4-hydrogen',
            systemPrompt: 'Write a clean Markdown technical RFC with Overview, API Contract, and Edge Cases sections.',
            userPrompt: '<start.input>',
          },
        },
        {
          id: 'n_file',
          type: 'file',
          name: 'save_spec',
          position: { x: 710, y: 180 },
          enabled: true,
          config: {
            operation: 'write',
            fileName: 'generated-rfc-spec.md',
            contentTemplate: '<rfc_author.content>',
          },
        },
        {
          id: 'n_resp',
          type: 'response',
          name: 'response',
          position: { x: 1020, y: 180 },
          enabled: true,
          config: {
            statusCode: 200,
            bodyTemplate: '{"savedFile": "<save_spec.name>", "preview": "<rfc_author.content>"}',
          },
        },
      ],
      edges: [
        { id: 'e_1', source: 'n_start', sourceHandle: 'out', target: 'n_agent', targetHandle: 'in' },
        { id: 'e_2', source: 'n_agent', sourceHandle: 'out', target: 'n_file', targetHandle: 'in' },
        { id: 'e_3', source: 'n_file', sourceHandle: 'out', target: 'n_resp', targetHandle: 'in' },
      ],
    },
  ]
}

function seedWorkflowsDb(workspaceName: string): WorkflowsDb {
  ensureDataDir()
  const now = Date.now()
  const ago = (m: number) => new Date(now - m * 60_000).toISOString()
  const templates = getTemplates()

  const wf1: WorkflowRecord = {
    id: 'wf_support_triage',
    name: templates[0].name,
    description: templates[0].description,
    color: templates[0].color,
    folderId: 'wfld_production',
    triggerMode: templates[0].triggerMode,
    nodes: templates[0].nodes,
    edges: templates[0].edges,
    variables: { defaultTopK: '4' },
    deployment: {
      isDeployed: true,
      deployedAt: ago(180),
      version: 3,
      webhookEnabled: true,
      webhookToken: 'wh_support_triage_demo',
      scheduleEnabled: false,
      cronExpression: '0 */6 * * *',
      lastScheduledAt: null,
      requireApiKey: false,
    },
    createdAt: ago(2880),
    updatedAt: ago(22),
    lastRunAt: ago(22),
  }

  const wf2: WorkflowRecord = {
    id: 'wf_lead_enrichment',
    name: templates[1].name,
    description: templates[1].description,
    color: templates[1].color,
    folderId: 'wfld_production',
    triggerMode: templates[1].triggerMode,
    nodes: templates[1].nodes,
    edges: templates[1].edges,
    variables: {},
    deployment: {
      isDeployed: true,
      deployedAt: ago(90),
      version: 2,
      webhookEnabled: false,
      webhookToken: 'wh_lead_enrichment_demo',
      scheduleEnabled: true,
      cronExpression: '*/30 * * * *',
      lastScheduledAt: ago(30),
      requireApiKey: false,
    },
    createdAt: ago(1440),
    updatedAt: ago(45),
    lastRunAt: ago(30),
  }

  const wf3: WorkflowRecord = {
    id: 'wf_research_eval',
    name: templates[2].name,
    description: templates[2].description,
    color: templates[2].color,
    folderId: null,
    triggerMode: templates[2].triggerMode,
    nodes: templates[2].nodes,
    edges: templates[2].edges,
    variables: {},
    deployment: {
      isDeployed: false,
      deployedAt: null,
      version: 1,
      webhookEnabled: false,
      webhookToken: 'wh_research_eval_demo',
      scheduleEnabled: false,
      cronExpression: '0 9 * * 1',
      lastScheduledAt: null,
      requireApiKey: false,
    },
    createdAt: ago(720),
    updatedAt: ago(65),
    lastRunAt: ago(65),
  }

  const seededLogs: ExecutionLogRecord[] = [
    {
      id: 'run_seed_01',
      workflowId: wf1.id,
      workflowName: wf1.name,
      trigger: 'chat',
      status: 'success',
      startedAt: ago(22),
      endedAt: ago(22),
      durationMs: 1420,
      totalTokens: 642,
      estimatedCostUsd: 0.0008,
      input: { input: 'Our webhook delivery to Slack is getting 429 rate limits after upgrading.' },
      output: {
        reply: 'Enable exponential backoff on the Slack API block and set max retries to 4 in Deployment settings.',
        route: 'Technical',
      },
      spans: [
        {
          spanId: 'sp_1',
          blockId: 'n_start',
          blockName: 'start',
          blockType: 'starter',
          status: 'success',
          startedAt: ago(22),
          endedAt: ago(22),
          startOffsetMs: 0,
          durationMs: 4,
          input: { input: 'Our webhook delivery to Slack is getting 429 rate limits after upgrading.' },
          output: { input: 'Our webhook delivery to Slack is getting 429 rate limits after upgrading.' },
        },
        {
          spanId: 'sp_2',
          blockId: 'n_kb',
          blockName: 'kb_lookup',
          blockType: 'knowledge',
          status: 'success',
          startedAt: ago(22),
          endedAt: ago(22),
          startOffsetMs: 5,
          durationMs: 38,
          input: { query: 'Our webhook delivery to Slack is getting 429 rate limits after upgrading.' },
          output: { matchCount: 2, context: 'Use exponential backoff and idempotency headers on outbound webhooks.' },
        },
        {
          spanId: 'sp_3',
          blockId: 'n_router',
          blockName: 'intent_router',
          blockType: 'router',
          status: 'success',
          startedAt: ago(22),
          endedAt: ago(22),
          startOffsetMs: 44,
          durationMs: 490,
          tokens: 210,
          input: { prompt: 'Classify customer message' },
          output: { selectedRouteId: 'route_technical', selectedRouteTitle: 'Technical' },
        },
        {
          spanId: 'sp_4',
          blockId: 'n_tech_agent',
          blockName: 'technical_agent',
          blockType: 'agent',
          status: 'success',
          startedAt: ago(22),
          endedAt: ago(22),
          startOffsetMs: 535,
          durationMs: 880,
          tokens: 432,
          input: { userPrompt: 'Customer issue: webhook 429 rate limits' },
          output: { content: 'Enable exponential backoff on the Slack API block and set max retries to 4 in Deployment settings.' },
        },
      ],
    },
    {
      id: 'run_seed_02',
      workflowId: wf2.id,
      workflowName: wf2.name,
      trigger: 'schedule',
      status: 'success',
      startedAt: ago(30),
      endedAt: ago(30),
      durationMs: 910,
      totalTokens: 315,
      estimatedCostUsd: 0.0004,
      input: { company: 'Helios BioCompute', domain: 'heliosbio.com', employees: 180 },
      output: { saved: true, company: 'Helios BioCompute', score: '84' },
      spans: [
        {
          spanId: 'sp_21',
          blockId: 'n_start',
          blockName: 'start',
          blockType: 'starter',
          status: 'success',
          startedAt: ago(30),
          endedAt: ago(30),
          startOffsetMs: 0,
          durationMs: 3,
          input: { company: 'Helios BioCompute' },
          output: { company: 'Helios BioCompute' },
        },
        {
          spanId: 'sp_22',
          blockId: 'n_fn',
          blockName: 'normalize_lead',
          blockType: 'function',
          status: 'success',
          startedAt: ago(30),
          endedAt: ago(30),
          startOffsetMs: 4,
          durationMs: 7,
          input: { company: 'Helios BioCompute' },
          output: { company: 'Helios BioCompute', domain: 'heliosbio.com', employees: 180 },
        },
        {
          spanId: 'sp_23',
          blockId: 'n_agent',
          blockName: 'icp_scorer',
          blockType: 'agent',
          status: 'success',
          startedAt: ago(30),
          endedAt: ago(30),
          startOffsetMs: 12,
          durationMs: 870,
          tokens: 315,
          input: { company: 'Helios BioCompute' },
          output: { json: { icp_score: 84, stage: 'Enriched', ai_notes: 'High RAG volume on internal protocol documents' } },
        },
      ],
    },
  ]

  return {
    folders: [
      {
        id: 'wfld_production',
        name: 'Production Agents',
        parentId: null,
        createdAt: ago(2880),
        updatedAt: ago(22),
      },
    ],
    workflows: [wf1, wf2, wf3],
    logs: seededLogs,
    envVars: [
      { key: 'SIM_WORKSPACE_ENV', value: 'production', isSecret: false, updatedAt: ago(1440) },
      { key: 'SUPPORT_ESCALATION_CHANNEL', value: '#support-triage', isSecret: false, updatedAt: ago(1440) },
    ],
    apiKeys: [],
    settings: {
      workspaceName,
      defaultModel: 'gemini-4-hydrogen',
      mcpEnabled: true,
    },
  }
}

export function loadWorkflowsDb(defaultWorkspaceName = 'Sim Studio'): WorkflowsDb {
  ensureDataDir()
  if (!fs.existsSync(WORKFLOWS_DB_PATH)) {
    const seeded = seedWorkflowsDb(defaultWorkspaceName)
    fs.writeFileSync(WORKFLOWS_DB_PATH, JSON.stringify(seeded, null, 2), 'utf8')
    return seeded
  }
  try {
    const raw = fs.readFileSync(WORKFLOWS_DB_PATH, 'utf8')
    const parsed = JSON.parse(raw) as WorkflowsDb
    if (!Array.isArray(parsed.workflows)) throw new Error('Invalid workflows db')
    return parsed
  } catch {
    const seeded = seedWorkflowsDb(defaultWorkspaceName)
    fs.writeFileSync(WORKFLOWS_DB_PATH, JSON.stringify(seeded, null, 2), 'utf8')
    return seeded
  }
}

export function saveWorkflowsDb(db: WorkflowsDb): void {
  ensureDataDir()
  fs.writeFileSync(WORKFLOWS_DB_PATH, JSON.stringify(db, null, 2), 'utf8')
}

function getByPath(obj: unknown, pathStr: string): unknown {
  if (!pathStr) return obj
  const parts = pathStr.split('.').filter(Boolean)
  let curr: unknown = obj
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined
    if (typeof curr === 'object') {
      curr = (curr as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return curr
}

function interpolateTemplate(
  template: string,
  contextByName: Record<string, Record<string, unknown>>,
  envMap: Record<string, string>,
  varsMap: Record<string, string>
): string {
  if (!template) return ''
  let result = template.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_m, key: string) => {
    if (key in envMap) return envMap[key]
    if (key in varsMap) return varsMap[key]
    return ''
  })
  result = result.replace(/<([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_.-]+))?>/g, (_m, blockName: string, fieldPath?: string) => {
    const blockOut = contextByName[blockName]
    if (!blockOut) return ''
    if (!fieldPath) {
      return typeof blockOut === 'string' ? blockOut : JSON.stringify(blockOut)
    }
    const val = getByPath(blockOut, fieldPath)
    if (val === undefined || val === null) return ''
    if (typeof val === 'string') return val
    return JSON.stringify(val)
  })
  return result
}

function runSandboxedJs(
  code: string,
  sandboxData: { input: unknown; context: Record<string, unknown>; vars: Record<string, string>; item?: unknown; index?: number }
): unknown {
  const sandbox = Object.create(null) as Record<string, unknown>
  sandbox.input = structuredClone(sandboxData.input)
  sandbox.context = structuredClone(sandboxData.context)
  sandbox.vars = structuredClone(sandboxData.vars)
  if (sandboxData.item !== undefined) sandbox.item = structuredClone(sandboxData.item)
  if (sandboxData.index !== undefined) sandbox.index = sandboxData.index
  sandbox.JSON = JSON
  sandbox.Math = Math
  sandbox.Date = Date
  sandbox.Array = Array
  sandbox.Object = Object
  sandbox.String = String
  sandbox.Number = Number
  sandbox.Boolean = Boolean

  const wrapped = `(function() {\n${code}\n})()`
  return vm.runInNewContext(wrapped, sandbox, { timeout: 1000 })
}

function evaluateConditionExpression(
  expression: string,
  sandboxData: { input: unknown; context: Record<string, unknown>; vars: Record<string, string> }
): boolean {
  const trimmed = expression.trim()
  if (!trimmed || trimmed === 'true') return true
  if (trimmed === 'false') return false
  const sandbox = Object.create(null) as Record<string, unknown>
  sandbox.input = structuredClone(sandboxData.input)
  sandbox.context = structuredClone(sandboxData.context)
  sandbox.vars = structuredClone(sandboxData.vars)
  sandbox.Number = Number
  sandbox.String = String
  sandbox.Boolean = Boolean
  sandbox.Array = Array
  return Boolean(vm.runInNewContext(`Boolean(${trimmed})`, sandbox, { timeout: 500 }))
}

function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number)
    if (parts[0] === 10) return true
    if (parts[0] === 127) return true
    if (parts[0] === 0) return true
    if (parts[0] === 169 && parts[1] === 254) return true
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 168) return true
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true
    return false
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase()
    if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) {
      return true
    }
  }
  return false
}

async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// endpoints are permitted')
  }
  const hostname = parsed.hostname.toLowerCase()
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Outbound requests to local or internal hosts are blocked')
  }
  if (net.isIP(hostname) && isPrivateIpAddress(hostname)) {
    throw new Error('Outbound requests to private IP ranges are blocked')
  }
  try {
    const records = await dns.lookup(hostname, { all: true })
    for (const r of records) {
      if (isPrivateIpAddress(r.address)) {
        throw new Error('Resolved destination IP is in a private or loopback range')
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('private')) throw err
  }
  return parsed
}

async function executeSingleBlock(params: {
  node: WorkflowNodeRecord
  rawInput: unknown
  contextByName: Record<string, Record<string, unknown>>
  envMap: Record<string, string>
  varsMap: Record<string, string>
  filesBridge: FilesBridgeForWorkflows
}): Promise<{ output: Record<string, unknown>; tokens: number; activeHandles?: string[] }> {
  const { node, rawInput, contextByName, envMap, varsMap, filesBridge } = params
  const cfg = node.config || {}
  const interp = (s: unknown) => interpolateTemplate(String(s ?? ''), contextByName, envMap, varsMap)

  switch (node.type) {
    case 'starter': {
      const textInput =
        typeof rawInput === 'string'
          ? rawInput
          : typeof (rawInput as Record<string, unknown>)?.input === 'string'
            ? String((rawInput as Record<string, unknown>).input)
            : typeof (rawInput as Record<string, unknown>)?.message === 'string'
              ? String((rawInput as Record<string, unknown>).message)
              : JSON.stringify(rawInput ?? cfg.sampleInput ?? '')
      return {
        output: {
          input: textInput,
          payload: rawInput ?? cfg.sampleInput ?? {},
          trigger: cfg.triggerType || 'manual',
          timestamp: new Date().toISOString(),
        },
        tokens: 0,
      }
    }

    case 'knowledge': {
      const kbId = String(cfg.knowledgeBaseId || '').trim()
      const query = interp(cfg.query || '<start.input>')
      const topK = Number(cfg.topK || 4)
      const matches = kbId ? queryKnowledgeBase(kbId, query, topK) : []
      const contextText =
        matches.length > 0
          ? matches.map((m, i) => `[${i + 1}] (${m.documentName}, score ${m.score}):\n${m.content}`).join('\n\n')
          : 'No matching knowledge chunks found.'
      return {
        output: {
          query,
          matchCount: matches.length,
          matches,
          context: contextText,
        },
        tokens: 0,
      }
    }

    case 'table': {
      const tableId = String(cfg.tableId || '').trim()
      const operation = (cfg.operation || 'query') as 'query' | 'insert' | 'update' | 'delete'
      let rowData: Record<string, unknown> | undefined
      if (cfg.rowDataTemplate) {
        const rendered = interp(cfg.rowDataTemplate)
        try {
          rowData = JSON.parse(rendered) as Record<string, unknown>
        } catch {
          rowData = { raw: rendered }
        }
      }
      const res = executeTableOperation({
        tableId,
        operation,
        filterField: cfg.filterField ? String(cfg.filterField) : undefined,
        filterValue: cfg.filterValue ? interp(cfg.filterValue) : undefined,
        limit: Number(cfg.limit || 25),
        rowId: cfg.rowId ? interp(cfg.rowId) : undefined,
        rowData,
      })
      return {
        output: res as unknown as Record<string, unknown>,
        tokens: 0,
      }
    }

    case 'file': {
      const op = String(cfg.operation || 'read')
      if (op === 'list') {
        const list = filesBridge.listFiles()
        return { output: { files: list, count: list.length }, tokens: 0 }
      }
      if (op === 'write') {
        const fileName = interp(cfg.fileName || 'workflow-output.md').trim() || 'workflow-output.md'
        const content = interp(cfg.contentTemplate || '<start.input>')
        const written = filesBridge.writeFileText(fileName, content)
        return { output: { ...written, written: true }, tokens: 0 }
      }
      const target = interp(cfg.fileId || cfg.fileName || '')
      const found = filesBridge.readFileText(target)
      if (!found) {
        throw new Error(`Workspace file "${target}" not found`)
      }
      return { output: { id: found.id, name: found.name, content: found.content }, tokens: 0 }
    }

    case 'function': {
      const code = String(cfg.code || 'return { input };')
      const res = runSandboxedJs(code, {
        input: contextByName.start || rawInput,
        context: contextByName,
        vars: varsMap,
      })
      const out = res && typeof res === 'object' && !Array.isArray(res) ? (res as Record<string, unknown>) : { result: res }
      return { output: out, tokens: 0 }
    }

    case 'condition': {
      const branches = Array.isArray(cfg.branches) ? (cfg.branches as ConditionBranch[]) : []
      let matched: ConditionBranch | null = null
      for (const b of branches) {
        const ok = evaluateConditionExpression(b.expression || 'false', {
          input: contextByName.start || rawInput,
          context: contextByName,
          vars: varsMap,
        })
        if (ok) {
          matched = b
          break
        }
      }
      return {
        output: {
          matchedBranchId: matched?.id || null,
          matchedLabel: matched?.label || 'none',
        },
        tokens: 0,
        activeHandles: matched ? [matched.id] : [],
      }
    }

    case 'loop': {
      const loopType = String(cfg.loopType || 'forEach')
      const maxIter = Math.max(1, Math.min(25, Number(cfg.maxIterations || 10)))
      const transformCode = String(cfg.itemTransformCode || 'return item;')
      let items: unknown[] = []
      if (loopType === 'for') {
        const count = Math.min(maxIter, Math.max(1, Number(cfg.count || 3)))
        items = Array.from({ length: count }, (_, i) => i)
      } else {
        const expr = String(cfg.collectionExpr || '[]')
        const evaluated = runSandboxedJs(`return (${expr});`, {
          input: contextByName.start || rawInput,
          context: contextByName,
          vars: varsMap,
        })
        items = Array.isArray(evaluated) ? evaluated.slice(0, maxIter) : []
      }
      const results: unknown[] = []
      for (let i = 0; i < items.length; i++) {
        const r = runSandboxedJs(transformCode, {
          input: contextByName.start || rawInput,
          context: contextByName,
          vars: varsMap,
          item: items[i],
          index: i,
        })
        results.push(r)
      }
      return {
        output: {
          count: results.length,
          results,
        },
        tokens: 0,
      }
    }

    case 'parallel': {
      const branches = Math.max(2, Math.min(6, Number(cfg.branches || 2)))
      const handles = Array.from({ length: branches }, (_, i) => `branch_${i + 1}`)
      return {
        output: { branches, dispatchedHandles: handles },
        tokens: 0,
        activeHandles: handles,
      }
    }

    case 'wait': {
      const ms = Math.max(50, Math.min(5000, Number(cfg.delayMs || 500)))
      await new Promise((r) => setTimeout(r, ms))
      return { output: { waitedMs: ms }, tokens: 0 }
    }

    case 'api': {
      const method = String(cfg.method || 'GET').toUpperCase()
      const urlStr = interp(cfg.url || '')
      if (!urlStr) throw new Error('API block requires a URL')
      const safeUrl = await assertSafeOutboundUrl(urlStr)
      let headers: Record<string, string> = {}
      if (cfg.headersJson) {
        try {
          headers = JSON.parse(interp(cfg.headersJson)) as Record<string, string>
        } catch {
          headers = {}
        }
      }
      const init: RequestInit = { method, headers }
      if (method !== 'GET' && method !== 'HEAD' && cfg.bodyTemplate) {
        init.body = interp(cfg.bodyTemplate)
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/json'
        }
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10_000)
      try {
        const resp = await fetch(safeUrl.toString(), { ...init, signal: controller.signal })
        const text = await resp.text()
        let parsed: unknown = text
        try {
          parsed = JSON.parse(text)
        } catch {
          // keep text
        }
        return {
          output: {
            status: resp.status,
            ok: resp.ok,
            data: parsed,
          },
          tokens: 0,
        }
      } finally {
        clearTimeout(timer)
      }
    }

    case 'router': {
      const ai = getGenAiClient()
      if (!ai) {
        throw new Error('GEMINI_API_KEY is required on the server to run Router blocks.')
      }
      const routes = Array.isArray(cfg.routes) ? (cfg.routes as RouterRoute[]) : []
      if (routes.length === 0) throw new Error('Router block has no configured routes')
      const prompt = interp(cfg.prompt || '<start.input>')
      const model = resolveGeminiModel(cfg.model)

      const routeDesc = routes
        .map((r) => `- id: "${r.id}", title: "${r.title}", criteria: ${r.description}`)
        .join('\n')

      const response = await ai.models.generateContent({
        model,
        contents: `Select the single best route ID for this input.\n\nRoutes:\n${routeDesc}\n\nInput:\n${prompt}`,
        config: {
          systemInstruction: 'You are a deterministic workflow intent router. Return JSON with selectedRouteId and reason.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              selectedRouteId: { type: Type.STRING, description: 'Must match one of the provided route ids' },
              reason: { type: Type.STRING, description: 'Short routing justification' },
            },
          },
        },
      })

      const rawJson = JSON.parse((response.text || '{}').trim()) as { selectedRouteId?: string; reason?: string }
      const chosen = routes.find((r) => r.id === rawJson.selectedRouteId) || routes[0]
      const tokens = response.usageMetadata?.totalTokenCount || 180
      return {
        output: {
          selectedRouteId: chosen.id,
          selectedRouteTitle: chosen.title,
          reason: rawJson.reason || '',
        },
        tokens,
        activeHandles: [chosen.id],
      }
    }

    case 'evaluator': {
      const ai = getGenAiClient()
      if (!ai) {
        throw new Error('GEMINI_API_KEY is required on the server to run Evaluator blocks.')
      }
      const model = resolveGeminiModel(cfg.model)
      const criteria = interp(cfg.criteria || 'Accuracy, clarity, and completeness.')
      const minScore = Number(cfg.minScore ?? 70)
      const targetText = interp(cfg.targetText || '<start.input>')

      const response = await ai.models.generateContent({
        model,
        contents: `Evaluate the following output against the rubric.\n\nRubric:\n${criteria}\n\nOutput to evaluate:\n${targetText}`,
        config: {
          systemInstruction: 'Score strictly from 0 to 100 and provide concise actionable feedback.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: { type: Type.INTEGER, description: 'Integer score between 0 and 100' },
              feedback: { type: Type.STRING, description: 'Concise evaluation notes' },
            },
          },
        },
      })

      const parsed = JSON.parse((response.text || '{"score":0,"feedback":""}').trim()) as {
        score?: number
        feedback?: string
      }
      const score = Math.max(0, Math.min(100, Number(parsed.score ?? 0)))
      const tokens = response.usageMetadata?.totalTokenCount || 220
      return {
        output: {
          score,
          passed: score >= minScore,
          minScore,
          feedback: parsed.feedback || '',
        },
        tokens,
      }
    }

    case 'agent': {
      const ai = getGenAiClient()
      if (!ai) {
        throw new Error('GEMINI_API_KEY is required on the server to run Agent blocks.')
      }
      const model = resolveGeminiModel(cfg.model)
      const systemPrompt = interp(cfg.systemPrompt || 'You are a helpful AI workflow agent.')
      const userPrompt = interp(cfg.userPrompt || '<start.input>')
      const structuredOutput = Boolean(cfg.structuredOutput)
      const schemaFields = Array.isArray(cfg.schemaFields)
        ? (cfg.schemaFields as Array<{ name: string; type: string; description?: string }>)
        : []

      let toolContextAppend = ''
      const tools = Array.isArray(cfg.tools) ? (cfg.tools as string[]) : []
      if (tools.includes('knowledge_search') && !userPrompt.includes('Knowledge base context')) {
        const kbs = listKnowledgeBasesSummary()
        if (kbs.length > 0) {
          const hits = queryKnowledgeBase(kbs[0].id, userPrompt, 3)
          if (hits.length > 0) {
            toolContextAppend += `\n\n[Tool: knowledge_search (${kbs[0].name})]\n` + hits.map((h) => h.content).join('\n')
          }
        }
      }

      if (structuredOutput && schemaFields.length > 0) {
        const properties: Record<string, { type: Type; description?: string }> = {}
        for (const f of schemaFields) {
          if (!f.name?.trim()) continue
          const t =
            f.type === 'number'
              ? Type.NUMBER
              : f.type === 'integer'
                ? Type.INTEGER
                : f.type === 'boolean'
                  ? Type.BOOLEAN
                  : Type.STRING
          properties[f.name.trim()] = { type: t, description: f.description || f.name }
        }
        const response = await ai.models.generateContent({
          model,
          contents: `${userPrompt}${toolContextAppend}`,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties,
            },
          },
        })
        const rawText = (response.text || '{}').trim()
        let parsedJson: Record<string, unknown> = {}
        try {
          parsedJson = JSON.parse(rawText) as Record<string, unknown>
        } catch {
          parsedJson = { raw: rawText }
        }
        const tokens = response.usageMetadata?.totalTokenCount || 280
        return {
          output: {
            content: rawText,
            json: parsedJson,
            model,
          },
          tokens,
        }
      }

      const response = await ai.models.generateContent({
        model,
        contents: `${userPrompt}${toolContextAppend}`,
        config: {
          systemInstruction: systemPrompt,
        },
      })
      const content = (response.text || '').trim()
      const tokens = response.usageMetadata?.totalTokenCount || 260
      return {
        output: {
          content,
          model,
        },
        tokens,
      }
    }

    case 'response': {
      const statusCode = Number(cfg.statusCode || 200)
      const rendered = interp(cfg.bodyTemplate || '{"output": "<start.input>"}')
      let body: unknown = rendered
      try {
        body = JSON.parse(rendered)
      } catch {
        // keep string
      }
      return {
        output: {
          statusCode,
          body,
        },
        tokens: 0,
      }
    }

    default: {
      const payload = interp(cfg.messageTemplate || cfg.payloadTemplate || '<start.input>')
      return {
        output: {
          provider: node.type,
          delivered: true,
          channel: cfg.channel || cfg.repo || cfg.database || 'default',
          payload,
          timestamp: new Date().toISOString(),
        },
        tokens: 0,
      }
    }
  }
}

export async function executeWorkflowRun(params: {
  workflow: WorkflowRecord
  input: unknown
  trigger: ExecutionLogRecord['trigger']
  filesBridge: FilesBridgeForWorkflows
  db: WorkflowsDb
}): Promise<ExecutionLogRecord> {
  const { workflow, input, trigger, filesBridge, db } = params
  const runStartMs = Date.now()
  const startedAt = new Date(runStartMs).toISOString()

  const envMap: Record<string, string> = {}
  for (const e of db.envVars) envMap[e.key] = e.value

  const varsMap: Record<string, string> = { ...(workflow.variables || {}) }
  const nodeById = new Map(workflow.nodes.map((n) => [n.id, n]))
  const outgoingBySource = new Map<string, WorkflowEdgeRecord[]>()
  const incomingCount = new Map<string, number>()

  for (const n of workflow.nodes) {
    outgoingBySource.set(n.id, [])
    incomingCount.set(n.id, 0)
  }
  for (const edge of workflow.edges) {
    if (nodeById.has(edge.source) && nodeById.has(edge.target)) {
      outgoingBySource.get(edge.source)!.push(edge)
      incomingCount.set(edge.target, (incomingCount.get(edge.target) || 0) + 1)
    }
  }

  const starterNode = workflow.nodes.find((n) => n.type === 'starter') || workflow.nodes[0]
  const activeNodeIds = new Set<string>(starterNode ? [starterNode.id] : [])
  const contextByName: Record<string, Record<string, unknown>> = {}
  const spans: ExecutionSpanRecord[] = []
  let totalTokens = 0
  let runError: string | undefined
  let finalOutput: unknown = null

  const queue: string[] = []
  const remainingIn = new Map<string, number>(incomingCount)
  for (const n of workflow.nodes) {
    if ((remainingIn.get(n.id) || 0) === 0) queue.push(n.id)
  }

  const visited = new Set<string>()
  while (queue.length > 0) {
    const batch = queue.splice(0, queue.length)
    await Promise.all(
      batch.map(async (nodeId) => {
        if (visited.has(nodeId)) return
        visited.add(nodeId)
        const node = nodeById.get(nodeId)
        if (!node) return

        const shouldRun = activeNodeIds.has(node.id) && node.enabled !== false
        const outs = outgoingBySource.get(node.id) || []

        if (!shouldRun) {
          for (const edge of outs) {
            const rem = (remainingIn.get(edge.target) || 1) - 1
            remainingIn.set(edge.target, rem)
            if (rem <= 0) queue.push(edge.target)
          }
          return
        }

        const spanStartMs = Date.now()
        try {
          const { output, tokens, activeHandles } = await executeSingleBlock({
            node,
            rawInput: input,
            contextByName,
            envMap,
            varsMap,
            filesBridge,
          })
          const spanEndMs = Date.now()
          contextByName[node.name] = output
          if (node.type === 'starter') {
            contextByName.start = output
          }
          totalTokens += tokens
          finalOutput = node.type === 'response' ? output.body ?? output : output

          spans.push({
            spanId: makeId('spn'),
            blockId: node.id,
            blockName: node.name,
            blockType: node.type,
            status: 'success',
            startedAt: new Date(spanStartMs).toISOString(),
            endedAt: new Date(spanEndMs).toISOString(),
            startOffsetMs: spanStartMs - runStartMs,
            durationMs: Math.max(1, spanEndMs - spanStartMs),
            tokens: tokens || undefined,
            input: node.type === 'starter' ? input : node.config,
            output,
          })

          for (const edge of outs) {
            const handleMatch =
              !activeHandles ||
              !edge.sourceHandle ||
              edge.sourceHandle === 'out' ||
              activeHandles.includes(edge.sourceHandle)
            if (handleMatch) {
              activeNodeIds.add(edge.target)
            }
            const rem = (remainingIn.get(edge.target) || 1) - 1
            remainingIn.set(edge.target, rem)
            if (rem <= 0) queue.push(edge.target)
          }
        } catch (err) {
          const spanEndMs = Date.now()
          const msg = err instanceof Error ? err.message : 'Block execution failed'
          runError = `${node.name}: ${msg}`
          spans.push({
            spanId: makeId('spn'),
            blockId: node.id,
            blockName: node.name,
            blockType: node.type,
            status: 'error',
            startedAt: new Date(spanStartMs).toISOString(),
            endedAt: new Date(spanEndMs).toISOString(),
            startOffsetMs: spanStartMs - runStartMs,
            durationMs: Math.max(1, spanEndMs - spanStartMs),
            input: node.config,
            output: null,
            error: msg,
          })
        }
      })
    )
    if (runError) break
  }

  const runEndMs = Date.now()
  const log: ExecutionLogRecord = {
    id: makeId('run'),
    workflowId: workflow.id,
    workflowName: workflow.name,
    trigger,
    status: runError ? 'error' : 'success',
    startedAt,
    endedAt: new Date(runEndMs).toISOString(),
    durationMs: Math.max(1, runEndMs - runStartMs),
    totalTokens,
    estimatedCostUsd: Number((totalTokens * 0.0000012).toFixed(6)),
    input,
    output: finalOutput,
    error: runError,
    spans: spans.sort((a, b) => a.startOffsetMs - b.startOffsetMs),
  }

  workflow.lastRunAt = log.endedAt
  db.logs.unshift(log)
  if (db.logs.length > 250) {
    db.logs = db.logs.slice(0, 250)
  }
  saveWorkflowsDb(db)
  return log
}

export function registerWorkflowRoutes(app: Express, filesBridge: FilesBridgeForWorkflows): void {
  // Workflows & Folders
  app.get('/api/workflows', (_req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    res.json({
      folders: db.folders,
      workflows: db.workflows,
    })
  })

  app.post('/api/workflows/folders', (req: Request, res: Response) => {
    const name = String(req.body?.name || '').trim()
    if (!name) {
      res.status(400).json({ error: 'Folder name is required' })
      return
    }
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const now = new Date().toISOString()
    const folder: WorkflowFolderRecord = {
      id: makeId('wfld'),
      name,
      parentId: req.body?.parentId ? String(req.body.parentId) : null,
      createdAt: now,
      updatedAt: now,
    }
    db.folders.push(folder)
    saveWorkflowsDb(db)
    res.status(201).json({ folder })
  })

  app.delete('/api/workflows/folders/:id', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    db.folders = db.folders.filter((f) => f.id !== req.params.id)
    for (const wf of db.workflows) {
      if (wf.folderId === req.params.id) wf.folderId = null
    }
    saveWorkflowsDb(db)
    res.json({ ok: true })
  })

  app.post('/api/workflows', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const now = new Date().toISOString()
    const name = String(req.body?.name || 'Untitled Workflow').trim() || 'Untitled Workflow'
    const starterId = makeId('node')
    const agentId = makeId('node')
    const defaultNodes: WorkflowNodeRecord[] = Array.isArray(req.body?.nodes)
      ? req.body.nodes
      : [
          {
            id: starterId,
            type: 'starter',
            name: 'start',
            position: { x: 120, y: 180 },
            enabled: true,
            config: { triggerType: 'manual', sampleInput: 'Summarize the latest workspace activity.' },
          },
          {
            id: agentId,
            type: 'agent',
            name: 'agent_1',
            position: { x: 460, y: 180 },
            enabled: true,
            config: {
              model: 'gemini-4-hydrogen',
              systemPrompt: 'You are a concise AI agent inside Sim Studio.',
              userPrompt: '<start.input>',
              structuredOutput: false,
            },
          },
        ]
    const defaultEdges: WorkflowEdgeRecord[] = Array.isArray(req.body?.edges)
      ? req.body.edges
      : [{ id: makeId('edge'), source: starterId, sourceHandle: 'out', target: agentId, targetHandle: 'in' }]

    const workflow: WorkflowRecord = {
      id: makeId('wf'),
      name,
      description: String(req.body?.description || '').trim(),
      color: String(req.body?.color || '#33b4ff'),
      folderId: req.body?.folderId ? String(req.body.folderId) : null,
      triggerMode: (req.body?.triggerMode || 'manual') as WorkflowRecord['triggerMode'],
      nodes: defaultNodes,
      edges: defaultEdges,
      variables: req.body?.variables && typeof req.body.variables === 'object' ? req.body.variables : {},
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
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
    }
    db.workflows.unshift(workflow)
    saveWorkflowsDb(db)
    res.status(201).json({ workflow })
  })

  app.get('/api/workflows/:id', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflow = db.workflows.find((w) => w.id === req.params.id)
    if (!workflow) {
      res.status(404).json({ error: 'Workflow not found' })
      return
    }
    res.json({ workflow })
  })

  app.patch('/api/workflows/:id', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflow = db.workflows.find((w) => w.id === req.params.id)
    if (!workflow) {
      res.status(404).json({ error: 'Workflow not found' })
      return
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) workflow.name = req.body.name.trim()
    if (typeof req.body?.description === 'string') workflow.description = req.body.description
    if (typeof req.body?.color === 'string') workflow.color = req.body.color
    if (req.body?.folderId !== undefined) workflow.folderId = req.body.folderId || null
    if (req.body?.triggerMode) workflow.triggerMode = req.body.triggerMode
    if (Array.isArray(req.body?.nodes)) workflow.nodes = req.body.nodes
    if (Array.isArray(req.body?.edges)) workflow.edges = req.body.edges
    if (req.body?.variables && typeof req.body.variables === 'object') workflow.variables = req.body.variables
    if (req.body?.deployment && typeof req.body.deployment === 'object') {
      workflow.deployment = { ...workflow.deployment, ...req.body.deployment }
    }
    workflow.updatedAt = new Date().toISOString()
    saveWorkflowsDb(db)
    res.json({ workflow })
  })

  app.post('/api/workflows/:id/duplicate', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const source = db.workflows.find((w) => w.id === req.params.id)
    if (!source) {
      res.status(404).json({ error: 'Workflow not found' })
      return
    }
    const now = new Date().toISOString()
    const copy: WorkflowRecord = {
      ...structuredClone(source),
      id: makeId('wf'),
      name: `${source.name} (Copy)`,
      deployment: {
        isDeployed: false,
        deployedAt: null,
        version: 1,
        webhookEnabled: false,
        webhookToken: `wh_${crypto.randomBytes(6).toString('hex')}`,
        scheduleEnabled: false,
        cronExpression: source.deployment.cronExpression,
        lastScheduledAt: null,
        requireApiKey: false,
      },
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
    }
    db.workflows.unshift(copy)
    saveWorkflowsDb(db)
    res.status(201).json({ workflow: copy })
  })

  app.delete('/api/workflows/:id', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    db.workflows = db.workflows.filter((w) => w.id !== req.params.id)
    saveWorkflowsDb(db)
    res.json({ ok: true })
  })

  // Workflow Deployment & Live API / Webhook execution
  app.post('/api/workflows/:id/deploy', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflow = db.workflows.find((w) => w.id === req.params.id)
    if (!workflow) {
      res.status(404).json({ error: 'Workflow not found' })
      return
    }
    const now = new Date().toISOString()
    const isDeployed = req.body?.isDeployed !== undefined ? Boolean(req.body.isDeployed) : true
    workflow.deployment = {
      ...workflow.deployment,
      isDeployed,
      deployedAt: isDeployed ? now : workflow.deployment.deployedAt,
      version: isDeployed ? workflow.deployment.version + 1 : workflow.deployment.version,
      webhookEnabled:
        req.body?.webhookEnabled !== undefined
          ? Boolean(req.body.webhookEnabled)
          : workflow.deployment.webhookEnabled,
      scheduleEnabled:
        req.body?.scheduleEnabled !== undefined
          ? Boolean(req.body.scheduleEnabled)
          : workflow.deployment.scheduleEnabled,
      cronExpression:
        typeof req.body?.cronExpression === 'string' && req.body.cronExpression.trim()
          ? req.body.cronExpression.trim()
          : workflow.deployment.cronExpression,
      requireApiKey:
        req.body?.requireApiKey !== undefined
          ? Boolean(req.body.requireApiKey)
          : workflow.deployment.requireApiKey,
    }
    workflow.updatedAt = now
    saveWorkflowsDb(db)
    res.json({ workflow })
  })

  app.post('/api/workflows/:id/execute', async (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflow = db.workflows.find((w) => w.id === req.params.id)
    if (!workflow) {
      res.status(404).json({ error: 'Workflow not found' })
      return
    }
    const trigger = (req.body?.trigger || 'manual') as ExecutionLogRecord['trigger']
    const log = await executeWorkflowRun({
      workflow,
      input: req.body?.input ?? {},
      trigger,
      filesBridge,
      db,
    })
    res.json({ log })
  })

  app.post('/api/v1/workflows/:id/execute', async (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflow = db.workflows.find((w) => w.id === req.params.id)
    if (!workflow || !workflow.deployment.isDeployed) {
      res.status(404).json({ error: 'Deployed workflow not found' })
      return
    }
    if (workflow.deployment.requireApiKey) {
      const auth = String(req.headers.authorization || '')
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
      const hash = token ? sha256(token) : ''
      const keyRecord = db.apiKeys.find((k) => k.keyHash === hash)
      if (!keyRecord) {
        res.status(401).json({ error: 'Valid Workspace API Key required in Authorization header' })
        return
      }
      keyRecord.lastUsedAt = new Date().toISOString()
      saveWorkflowsDb(db)
    }
    const log = await executeWorkflowRun({
      workflow,
      input: req.body ?? {},
      trigger: 'api',
      filesBridge,
      db,
    })
    res.status(log.status === 'error' ? 500 : 200).json({
      runId: log.id,
      status: log.status,
      durationMs: log.durationMs,
      output: log.output,
      error: log.error,
    })
  })

  app.post('/api/webhooks/:token', async (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflow = db.workflows.find(
      (w) => w.deployment.webhookEnabled && w.deployment.webhookToken === req.params.token
    )
    if (!workflow) {
      res.status(404).json({ error: 'Active webhook endpoint not found' })
      return
    }
    const log = await executeWorkflowRun({
      workflow,
      input: req.body ?? {},
      trigger: 'webhook',
      filesBridge,
      db,
    })
    res.status(log.status === 'error' ? 500 : 200).json({
      runId: log.id,
      status: log.status,
      output: log.output,
      error: log.error,
    })
  })

  // Logs
  app.get('/api/logs', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const workflowId = req.query.workflowId ? String(req.query.workflowId) : null
    const status = req.query.status ? String(req.query.status) : null
    const trigger = req.query.trigger ? String(req.query.trigger) : null
    let logs = db.logs
    if (workflowId) logs = logs.filter((l) => l.workflowId === workflowId)
    if (status && status !== 'all') logs = logs.filter((l) => l.status === status)
    if (trigger && trigger !== 'all') logs = logs.filter((l) => l.trigger === trigger)
    res.json({ logs })
  })

  app.delete('/api/logs', (_req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    db.logs = []
    saveWorkflowsDb(db)
    res.json({ ok: true })
  })

  // Templates
  app.get('/api/templates', (_req: Request, res: Response) => {
    res.json({ templates: getTemplates() })
  })

  app.post('/api/templates/:id/clone', (req: Request, res: Response) => {
    const tpl = getTemplates().find((t) => t.id === req.params.id)
    if (!tpl) {
      res.status(404).json({ error: 'Template not found' })
      return
    }
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const now = new Date().toISOString()
    const workflow: WorkflowRecord = {
      id: makeId('wf'),
      name: tpl.name,
      description: tpl.description,
      color: tpl.color,
      folderId: null,
      triggerMode: tpl.triggerMode,
      nodes: structuredClone(tpl.nodes),
      edges: structuredClone(tpl.edges),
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
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
    }
    db.workflows.unshift(workflow)
    saveWorkflowsDb(db)
    res.status(201).json({ workflow })
  })

  // AI Workflow Copilot (Gemini server-side)
  app.post('/api/copilot/chat', async (req: Request, res: Response) => {
    const ai = getGenAiClient()
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in the server environment.',
      })
      return
    }
    const message = String(req.body?.message || '').trim()
    if (!message) {
      res.status(400).json({ error: 'Message is required' })
      return
    }
    const mode = String(req.body?.mode || 'assist') // 'assist' | 'build_workflow'
    const currentWorkflow = req.body?.workflow as WorkflowRecord | undefined
    const kbs = listKnowledgeBasesSummary()
    const tables = listTablesSummary()

    const workspaceContext = `Workspace Resources:
- Knowledge Bases: ${kbs.map((k) => `${k.name} (id: ${k.id})`).join(', ') || 'None'}
- Tables: ${tables.map((t) => `${t.name} (id: ${t.id})`).join(', ') || 'None'}
- Files: ${filesBridge.listFiles().slice(0, 8).map((f) => f.name).join(', ') || 'None'}
- Current Workflow: ${currentWorkflow ? `${currentWorkflow.name} with ${currentWorkflow.nodes.length} blocks (${currentWorkflow.nodes.map((n) => `${n.name}:${n.type}`).join(', ')})` : 'None'}`

    try {
      if (mode === 'build_workflow' || /\b(build|create|generate|design|make|construi|cr[eé]e|g[eé]n[eè]re)\b/i.test(message)) {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${workspaceContext}\n\nUser request:\n${message}`,
          config: {
            systemInstruction: `You are Sim Studio's Workflow Architect Copilot. Generate a valid multi-step workflow graph in JSON when the user wants to build or modify a workflow.
Valid block types: starter, agent, router, condition, loop, parallel, function, api, knowledge, table, file, evaluator, response.
Position nodes horizontally left-to-right starting at x: 80, y: 180 with ~300px horizontal spacing.
Always begin with a starter node named "start" (type "starter"). Use variable syntax <blockName.field> in downstream prompts.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING, description: 'Concise explanation of the workflow built or updated' },
                workflowName: { type: Type.STRING, description: 'Short workflow title' },
                workflowDescription: { type: Type.STRING, description: 'One-line description' },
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
                      code: { type: Type.STRING },
                      knowledgeBaseId: { type: Type.STRING },
                      tableId: { type: Type.STRING },
                      bodyTemplate: { type: Type.STRING },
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
            code?: string
            knowledgeBaseId?: string
            tableId?: string
            bodyTemplate?: string
          }>
          edges?: Array<{ source: string; target: string }>
        }

        const normalizedNodes: WorkflowNodeRecord[] = (parsed.nodes || []).map((n, idx) => ({
          id: n.id || makeId('node'),
          type: n.type || (idx === 0 ? 'starter' : 'agent'),
          name: (n.name || `block_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_'),
          position: { x: Number(n.x ?? 80 + idx * 300), y: Number(n.y ?? 180) },
          enabled: true,
          config: {
            ...(n.type === 'starter' ? { triggerType: 'chat', sampleInput: message } : {}),
            ...(n.type === 'agent'
              ? {
                  model: 'gemini-4-hydrogen',
                  systemPrompt: n.systemPrompt || 'You are an expert AI agent.',
                  userPrompt: n.userPrompt || '<start.input>',
                }
              : {}),
            ...(n.type === 'function' ? { code: n.code || 'return { input };' } : {}),
            ...(n.type === 'knowledge'
              ? { knowledgeBaseId: n.knowledgeBaseId || kbs[0]?.id || '', query: '<start.input>', topK: 4 }
              : {}),
            ...(n.type === 'table'
              ? { tableId: n.tableId || tables[0]?.id || '', operation: 'query', limit: 20 }
              : {}),
            ...(n.type === 'response'
              ? { statusCode: 200, bodyTemplate: n.bodyTemplate || '{"output": "<agent_1.content>"}' }
              : {}),
          },
        }))

        const normalizedEdges: WorkflowEdgeRecord[] = (parsed.edges || []).map((e) => ({
          id: makeId('edge'),
          source: e.source,
          sourceHandle: 'out',
          target: e.target,
          targetHandle: 'in',
        }))

        res.json({
          reply: parsed.reply || 'Generated workflow graph ready to apply.',
          generatedWorkflow:
            normalizedNodes.length > 0
              ? {
                  name: parsed.workflowName || 'Copilot Workflow',
                  description: parsed.workflowDescription || '',
                  nodes: normalizedNodes,
                  edges: normalizedEdges,
                }
              : null,
        })
        return
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `${workspaceContext}\n\nUser question:\n${message}`,
        config: {
          systemInstruction:
            'You are Sim Copilot, a helpful workflow engineering assistant inside Sim Studio. Give clear, concise, actionable guidance grounded in the workspace resources.',
        },
      })
      res.json({ reply: (response.text || '').trim(), generatedWorkflow: null })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Copilot request failed'
      res.status(500).json({ error: msg })
    }
  })

  // Workspace Settings, Env Vars & API Keys
  app.get('/api/workspace/settings', (_req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    res.json({
      settings: {
        ...db.settings,
        workspaceName: filesBridge.getWorkspaceName(),
      },
      envVars: db.envVars.map((e) => ({
        key: e.key,
        value: e.isSecret ? '••••••••' : e.value,
        isSecret: e.isSecret,
        updatedAt: e.updatedAt,
      })),
      apiKeys: db.apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        createdAt: k.createdAt,
        lastUsedAt: k.lastUsedAt,
      })),
    })
  })

  app.patch('/api/workspace/settings', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    if (typeof req.body?.workspaceName === 'string' && req.body.workspaceName.trim()) {
      const nextName = req.body.workspaceName.trim()
      db.settings.workspaceName = nextName
      filesBridge.setWorkspaceName(nextName)
    }
    if (typeof req.body?.defaultModel === 'string') {
      db.settings.defaultModel = req.body.defaultModel
    }
    if (typeof req.body?.mcpEnabled === 'boolean') {
      db.settings.mcpEnabled = req.body.mcpEnabled
    }
    saveWorkflowsDb(db)
    res.json({ settings: db.settings })
  })

  app.put('/api/workspace/env-vars', (req: Request, res: Response) => {
    const key = String(req.body?.key || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
    if (!key) {
      res.status(400).json({ error: 'Variable key is required' })
      return
    }
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const now = new Date().toISOString()
    const existing = db.envVars.find((e) => e.key === key)
    const value = String(req.body?.value ?? '')
    const isSecret = Boolean(req.body?.isSecret)
    if (existing) {
      if (value !== '••••••••') existing.value = value
      existing.isSecret = isSecret
      existing.updatedAt = now
    } else {
      db.envVars.push({ key, value, isSecret, updatedAt: now })
    }
    saveWorkflowsDb(db)
    res.json({
      envVars: db.envVars.map((e) => ({
        key: e.key,
        value: e.isSecret ? '••••••••' : e.value,
        isSecret: e.isSecret,
        updatedAt: e.updatedAt,
      })),
    })
  })

  app.delete('/api/workspace/env-vars/:key', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    db.envVars = db.envVars.filter((e) => e.key !== req.params.key)
    saveWorkflowsDb(db)
    res.json({ ok: true })
  })

  app.post('/api/workspace/api-keys', (req: Request, res: Response) => {
    const name = String(req.body?.name || 'Workspace Key').trim() || 'Workspace Key'
    const rawSecret = `sim_live_${crypto.randomBytes(18).toString('hex')}`
    const prefix = rawSecret.slice(0, 14) + '...'
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    const record: ApiKeyRecord = {
      id: makeId('key'),
      name,
      prefix,
      keyHash: sha256(rawSecret),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    }
    db.apiKeys.unshift(record)
    saveWorkflowsDb(db)
    res.status(201).json({
      rawKey: rawSecret,
      apiKey: {
        id: record.id,
        name: record.name,
        prefix: record.prefix,
        createdAt: record.createdAt,
        lastUsedAt: record.lastUsedAt,
      },
    })
  })

  app.delete('/api/workspace/api-keys/:id', (req: Request, res: Response) => {
    const db = loadWorkflowsDb(filesBridge.getWorkspaceName())
    db.apiKeys = db.apiKeys.filter((k) => k.id !== req.params.id)
    saveWorkflowsDb(db)
    res.json({ ok: true })
  })
}
