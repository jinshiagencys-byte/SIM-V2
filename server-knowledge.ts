import type { Express, Request, Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const DATA_DIR = path.resolve(process.cwd(), '.sim-files-data')
const KB_DB_PATH = path.join(DATA_DIR, 'knowledge.json')

export type ChunkingStrategy = 'auto' | 'text' | 'recursive' | 'sentence' | 'token' | 'regex'

export interface ChunkingConfig {
  strategy: ChunkingStrategy
  minChunkSize: number
  maxChunkSize: number
  overlapSize: number
  customSeparators?: string
  regexPattern?: string
  regexStrictBoundaries?: boolean
}

export interface TagDefinition {
  id: string
  slot: string
  displayName: string
  fieldType: 'text' | 'number' | 'date' | 'boolean'
}

export interface KnowledgeConnector {
  id: string
  type: 'workspace_files' | 'github' | 'notion' | 'web_crawler'
  name: string
  status: 'active' | 'syncing' | 'paused' | 'error'
  lastSyncedAt: string | null
  itemCount: number
  configSummary: string
}

export interface KnowledgeFolderRecord {
  id: string
  name: string
  parentId: string | null
  userId: string
  createdAt: string
  updatedAt: string
}

export interface KnowledgeBaseRecord {
  id: string
  name: string
  description: string
  folderId: string | null
  userId: string
  createdAt: string
  updatedAt: string
  chunkingConfig: ChunkingConfig
  tagDefinitions: TagDefinition[]
  connectors: KnowledgeConnector[]
}

export interface KnowledgeDocumentRecord {
  id: string
  knowledgeBaseId: string
  filename: string
  mimeType: string
  fileSize: number
  tokenCount: number
  chunkCount: number
  enabled: boolean
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed'
  processingError: string | null
  uploadedAt: string
  updatedAt: string
  connectorId: string | null
  tags: Record<string, string>
}

export interface KnowledgeChunkRecord {
  id: string
  documentId: string
  knowledgeBaseId: string
  chunkIndex: number
  content: string
  tokenCount: number
  enabled: boolean
  createdAt: string
  updatedAt: string
}

interface KnowledgeDb {
  folders: KnowledgeFolderRecord[]
  bases: KnowledgeBaseRecord[]
  documents: KnowledgeDocumentRecord[]
  chunks: KnowledgeChunkRecord[]
  pinnedBaseIds: string[]
  pinnedFolderIds: string[]
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

export function estimateTokens(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  const words = trimmed.split(/\s+/).length
  return Math.max(1, Math.ceil(Math.max(words * 1.32, trimmed.length / 4)))
}

function splitWithOverlap(units: string[], config: ChunkingConfig, joiner: string): string[] {
  const maxChars = Math.max(120, config.maxChunkSize * 4)
  const minChars = Math.max(1, config.minChunkSize)
  const overlapChars = Math.max(0, Math.min(maxChars - 40, config.overlapSize * 4))

  const chunks: string[] = []
  let current = ''

  for (const unit of units) {
    const clean = unit.trim()
    if (!clean) continue
    const candidate = current ? `${current}${joiner}${clean}` : clean
    if (candidate.length <= maxChars || current.length < minChars) {
      current = candidate
    } else {
      chunks.push(current.trim())
      if (overlapChars > 0 && current.length > overlapChars) {
        const tail = current.slice(-overlapChars).trimStart()
        current = tail ? `${tail}${joiner}${clean}` : clean
      } else {
        current = clean
      }
    }
  }
  if (current.trim()) {
    chunks.push(current.trim())
  }
  return chunks.length > 0 ? chunks : ['']
}

export function chunkDocumentText(rawText: string, config: ChunkingConfig): string[] {
  const text = rawText.replace(/\r\n/g, '\n').trim()
  if (!text) return []

  const strategy = config.strategy === 'auto' ? 'recursive' : config.strategy

  if (strategy === 'regex' && config.regexPattern?.trim()) {
    try {
      const re = new RegExp(config.regexPattern, 'g')
      const parts = text.split(re).filter((p) => p.trim().length > 0)
      if (parts.length > 0) {
        return config.regexStrictBoundaries ? parts.map((p) => p.trim()) : splitWithOverlap(parts, config, '\n')
      }
    } catch {
      // fallback to recursive
    }
  }

  if (strategy === 'sentence') {
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean)
    return splitWithOverlap(sentences, config, ' ')
  }

  if (strategy === 'token') {
    const words = text.split(/\s+/).filter(Boolean)
    const maxWords = Math.max(30, Math.floor(config.maxChunkSize * 0.75))
    const overlapWords = Math.max(0, Math.min(maxWords - 5, Math.floor(config.overlapSize * 0.75)))
    const step = Math.max(1, maxWords - overlapWords)
    const out: string[] = []
    for (let i = 0; i < words.length; i += step) {
      const slice = words.slice(i, i + maxWords).join(' ').trim()
      if (slice) out.push(slice)
      if (i + maxWords >= words.length) break
    }
    return out
  }

  if (strategy === 'text') {
    const words = text.split(/\s+/).filter(Boolean)
    return splitWithOverlap(words, config, ' ')
  }

  // recursive (or auto)
  const customSeps = config.customSeparators
    ? config.customSeparators
        .split(',')
        .map((s) => s.trim().replace(/\\n/g, '\n').replace(/\\t/g, '\t'))
        .filter(Boolean)
    : []

  const primaryUnits =
    customSeps.length > 0
      ? text.split(customSeps[0])
      : text.split(/\n{2,}|(?=^#{1,3}\s)/m)

  const refined: string[] = []
  const maxChars = Math.max(120, config.maxChunkSize * 4)
  for (const unit of primaryUnits) {
    if (unit.length <= maxChars) {
      refined.push(unit)
    } else {
      const lines = unit.split('\n')
      for (const l of lines) {
        if (l.length <= maxChars) refined.push(l)
        else refined.push(...l.split(/(?<=[.!?])\s+/))
      }
    }
  }
  return splitWithOverlap(refined, config, '\n\n')
}

function seedKnowledgeDb(): KnowledgeDb {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const now = Date.now()
  const ago = (mins: number) => new Date(now - mins * 60_000).toISOString()

  const engFolderId = 'kbf_eng'
  const baseProdId = 'kb_product_docs'
  const baseSupportId = 'kb_support_playbooks'

  const folders: KnowledgeFolderRecord[] = [
    {
      id: engFolderId,
      name: 'Engineering',
      parentId: null,
      userId: 'usr_maya',
      createdAt: ago(3200),
      updatedAt: ago(90),
    },
  ]

  const bases: KnowledgeBaseRecord[] = [
    {
      id: baseProdId,
      name: 'Product & API Docs',
      description: 'Core architecture specifications, SDK reference, and workflow execution contracts for engineering agents.',
      folderId: engFolderId,
      userId: 'usr_maya',
      createdAt: ago(2900),
      updatedAt: ago(25),
      chunkingConfig: {
        strategy: 'recursive',
        minChunkSize: 80,
        maxChunkSize: 450,
        overlapSize: 40,
      },
      tagDefinitions: [
        { id: 'tag_cat', slot: 'tag1', displayName: 'category', fieldType: 'text' },
        { id: 'tag_ver', slot: 'tag2', displayName: 'version', fieldType: 'text' },
        { id: 'tag_aud', slot: 'tag3', displayName: 'audience', fieldType: 'text' },
      ],
      connectors: [
        {
          id: 'conn_ws_1',
          type: 'workspace_files',
          name: 'Workspace Files',
          status: 'active',
          lastSyncedAt: ago(25),
          itemCount: 2,
          configSummary: 'Syncs Markdown & text docs from Workspace Files',
        },
        {
          id: 'conn_gh_1',
          type: 'github',
          name: 'simstudioai/sim',
          status: 'active',
          lastSyncedAt: ago(110),
          itemCount: 1,
          configSummary: 'apps/sim/docs/*.mdx (main)',
        },
      ],
    },
    {
      id: baseSupportId,
      name: 'Customer Support Playbooks',
      description: 'Escalation runbooks, SLA targets, and billing troubleshooting guides.',
      folderId: null,
      userId: 'usr_aria',
      createdAt: ago(1800),
      updatedAt: ago(140),
      chunkingConfig: {
        strategy: 'sentence',
        minChunkSize: 60,
        maxChunkSize: 380,
        overlapSize: 30,
      },
      tagDefinitions: [
        { id: 'tag_tier', slot: 'tag1', displayName: 'tier', fieldType: 'text' },
        { id: 'tag_region', slot: 'tag2', displayName: 'region', fieldType: 'text' },
      ],
      connectors: [
        {
          id: 'conn_notion_1',
          type: 'notion',
          name: 'Support Handbook',
          status: 'active',
          lastSyncedAt: ago(140),
          itemCount: 2,
          configSummary: 'Notion Workspace · Escalations & SLAs',
        },
      ],
    },
  ]

  const seedDocs: Array<{
    id: string
    knowledgeBaseId: string
    filename: string
    mimeType: string
    uploadedAt: string
    updatedAt: string
    connectorId: string | null
    tags: Record<string, string>
    text: string
  }> = [
    {
      id: 'kdoc_runtime',
      knowledgeBaseId: baseProdId,
      filename: 'workflow-runtime-spec.md',
      mimeType: 'text/markdown',
      uploadedAt: ago(2800),
      updatedAt: ago(25),
      connectorId: 'conn_ws_1',
      tags: { tag1: 'architecture', tag2: '2.4', tag3: 'developers' },
      text: `# Workflow Execution Runtime

Every workflow executes inside an isolated DAG scheduler. Nodes emit typed JSON envelopes containing execution metadata, latency metrics, and output payloads.

## Parallel Branching & Retries

When a router node splits execution into parallel branches, each branch receives an immutable snapshot of upstream state. Transient HTTP failures (429, 502, 503) automatically trigger exponential backoff up to three attempts.

## Streaming & Tool Calling

Streaming blocks flush partial deltas over Server-Sent Events (SSE) while preserving structured tool-call boundaries. Tool results are validated against Zod schemas before downstream blocks execute.`,
    },
    {
      id: 'kdoc_auth',
      knowledgeBaseId: baseProdId,
      filename: 'api-authentication-guide.md',
      mimeType: 'text/markdown',
      uploadedAt: ago(2400),
      updatedAt: ago(180),
      connectorId: 'conn_gh_1',
      tags: { tag1: 'security', tag2: '2.4', tag3: 'developers' },
      text: `# API Authentication & Scoped Tokens

Workspace API endpoints authenticate requests via Bearer API keys scoped to either a single workspace or an organization.

## Rate Limiting & Quotas

Default workspace rate limits allow 120 requests per minute per API key. Burst traffic returns HTTP 429 with a Retry-After header indicating cooldown duration in seconds.

## Webhook Signature Verification

Incoming webhook payloads are signed with HMAC-SHA256 using the endpoint secret. Always compare digests using constant-time verification before parsing event bodies.`,
    },
    {
      id: 'kdoc_chunking',
      knowledgeBaseId: baseProdId,
      filename: 'chunking-strategies.txt',
      mimeType: 'text/plain',
      uploadedAt: ago(1200),
      updatedAt: ago(400),
      connectorId: null,
      tags: { tag1: 'retrieval', tag2: '2.3', tag3: 'ml-engineers' },
      text: `Recursive chunking splits documents along natural Markdown headings and paragraph breaks before falling back to sentence boundaries. This preserves semantic coherence inside each vector chunk.

Token-window chunking enforces strict fixed-token limits with configurable overlap, making it ideal for dense log files or uniform CSV extracts where structural markers are absent.`,
    },
    {
      id: 'kdoc_sla',
      knowledgeBaseId: baseSupportId,
      filename: 'enterprise-sla-response.md',
      mimeType: 'text/markdown',
      uploadedAt: ago(1700),
      updatedAt: ago(140),
      connectorId: 'conn_notion_1',
      tags: { tag1: 'enterprise', tag2: 'global' },
      text: `# Enterprise SLA & Escalation Matrix

Severity 1 (Production Outage): Initial engineering response within 15 minutes, continuous updates every 30 minutes until mitigation is confirmed.

Severity 2 (Degraded Performance): Initial response within 2 hours during business hours. Escalate to the on-call infrastructure lead if P95 latency remains elevated for more than 45 minutes.`,
    },
    {
      id: 'kdoc_billing',
      knowledgeBaseId: baseSupportId,
      filename: 'billing-seat-proration.md',
      mimeType: 'text/markdown',
      uploadedAt: ago(1500),
      updatedAt: ago(260),
      connectorId: 'conn_notion_1',
      tags: { tag1: 'team', tag2: 'emea' },
      text: `# Seat Proration & Plan Upgrades

Adding new workspace members mid-cycle automatically generates a prorated line item for the remaining days in the current billing period.

Downgrading seats takes effect at the next renewal date, and existing members retain read access until the cycle closes.`,
    },
  ]

  const documents: KnowledgeDocumentRecord[] = []
  const chunks: KnowledgeChunkRecord[] = []

  for (const docSpec of seedDocs) {
    const base = bases.find((b) => b.id === docSpec.knowledgeBaseId)!
    const parts = chunkDocumentText(docSpec.text, base.chunkingConfig)
    let totalDocTokens = 0

    parts.forEach((part, idx) => {
      const tok = estimateTokens(part)
      totalDocTokens += tok
      chunks.push({
        id: makeId('chk'),
        documentId: docSpec.id,
        knowledgeBaseId: docSpec.knowledgeBaseId,
        chunkIndex: idx,
        content: part,
        tokenCount: tok,
        enabled: true,
        createdAt: docSpec.uploadedAt,
        updatedAt: docSpec.updatedAt,
      })
    })

    documents.push({
      id: docSpec.id,
      knowledgeBaseId: docSpec.knowledgeBaseId,
      filename: docSpec.filename,
      mimeType: docSpec.mimeType,
      fileSize: Buffer.byteLength(docSpec.text, 'utf8'),
      tokenCount: totalDocTokens,
      chunkCount: parts.length,
      enabled: true,
      processingStatus: 'completed',
      processingError: null,
      uploadedAt: docSpec.uploadedAt,
      updatedAt: docSpec.updatedAt,
      connectorId: docSpec.connectorId,
      tags: docSpec.tags,
    })
  }

  const db: KnowledgeDb = {
    folders,
    bases,
    documents,
    chunks,
    pinnedBaseIds: [baseProdId],
    pinnedFolderIds: [],
  }

  fs.writeFileSync(KB_DB_PATH, JSON.stringify(db, null, 2))
  return db
}

function loadKbDb(): KnowledgeDb {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(KB_DB_PATH)) {
    return seedKnowledgeDb()
  }
  return JSON.parse(fs.readFileSync(KB_DB_PATH, 'utf8')) as KnowledgeDb
}

function saveKbDb(db: KnowledgeDb): void {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(KB_DB_PATH, JSON.stringify(db, null, 2))
}

function recomputeDocStats(db: KnowledgeDb, docId: string): void {
  const doc = db.documents.find((d) => d.id === docId)
  if (!doc) return
  const docChunks = db.chunks
    .filter((c) => c.documentId === docId)
    .sort((a, b) => a.chunkIndex - b.chunkIndex)
  docChunks.forEach((c, idx) => {
    c.chunkIndex = idx
  })
  doc.chunkCount = docChunks.length
  doc.tokenCount = docChunks.reduce((sum, c) => sum + c.tokenCount, 0)
  doc.updatedAt = new Date().toISOString()
}

function serializeBase(db: KnowledgeDb, base: KnowledgeBaseRecord) {
  const docs = db.documents.filter((d) => d.knowledgeBaseId === base.id)
  return {
    ...base,
    documentCount: docs.length,
    totalTokens: docs.reduce((sum, d) => sum + d.tokenCount, 0),
  }
}

function collectKbSubtree(folders: KnowledgeFolderRecord[], rootIds: string[]): Set<string> {
  const out = new Set<string>(rootIds)
  let changed = true
  while (changed) {
    changed = false
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id)
        changed = true
      }
    }
  }
  return out
}

export interface WorkspaceFilesBridge {
  listActiveFiles: () => Array<{
    id: string
    name: string
    type: string
    size: number
    isBinary: boolean
    blobName: string
  }>
  readBlobText: (blobName: string) => string
}

export function registerKnowledgeRoutes(app: Express, filesBridge: WorkspaceFilesBridge): void {
  app.get('/api/knowledge', (_req: Request, res: Response) => {
    const db = loadKbDb()
    res.json({
      folders: db.folders,
      knowledgeBases: db.bases.map((b) => serializeBase(db, b)),
      pinnedBaseIds: db.pinnedBaseIds,
      pinnedFolderIds: db.pinnedFolderIds,
    })
  })

  app.post('/api/knowledge/bases', (req: Request, res: Response) => {
    const db = loadKbDb()
    const name = String(req.body?.name || '').trim()
    if (!name) {
      res.status(400).json({ error: 'Name is required' })
      return
    }
    const description = String(req.body?.description || '').trim()
    const folderId = req.body?.folderId ? String(req.body.folderId) : null
    const cfg = req.body?.chunkingConfig || {}
    const now = new Date().toISOString()

    const base: KnowledgeBaseRecord = {
      id: makeId('kb'),
      name,
      description,
      folderId,
      userId: 'usr_maya',
      createdAt: now,
      updatedAt: now,
      chunkingConfig: {
        strategy: cfg.strategy || 'auto',
        minChunkSize: Number(cfg.minChunkSize ?? 100),
        maxChunkSize: Number(cfg.maxChunkSize ?? 1024),
        overlapSize: Number(cfg.overlapSize ?? 200),
        customSeparators: cfg.customSeparators || undefined,
        regexPattern: cfg.regexPattern || undefined,
        regexStrictBoundaries: cfg.regexStrictBoundaries === true ? true : undefined,
      },
      tagDefinitions: [],
      connectors: [],
    }

    db.bases.unshift(base)
    saveKbDb(db)
    res.status(201).json({ knowledgeBase: serializeBase(db, base) })
  })

  app.patch('/api/knowledge/bases/:id', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    if (typeof req.body?.name === 'string') {
      const next = req.body.name.trim()
      if (!next) {
        res.status(400).json({ error: 'Name cannot be empty' })
        return
      }
      base.name = next
    }
    if (typeof req.body?.description === 'string') {
      base.description = req.body.description.trim()
    }
    if (req.body?.chunkingConfig) {
      base.chunkingConfig = { ...base.chunkingConfig, ...req.body.chunkingConfig }
    }
    base.updatedAt = new Date().toISOString()
    saveKbDb(db)
    res.json({ knowledgeBase: serializeBase(db, base) })
  })

  app.post('/api/knowledge/delete', (req: Request, res: Response) => {
    const db = loadKbDb()
    const baseIds = new Set<string>(Array.isArray(req.body?.baseIds) ? req.body.baseIds : [])
    const folderIds: string[] = Array.isArray(req.body?.folderIds) ? req.body.folderIds : []
    const allFolderIds = collectKbSubtree(db.folders, folderIds)

    for (const b of db.bases) {
      if (b.folderId && allFolderIds.has(b.folderId)) baseIds.add(b.id)
    }

    db.folders = db.folders.filter((f) => !allFolderIds.has(f.id))
    db.bases = db.bases.filter((b) => !baseIds.has(b.id))
    db.documents = db.documents.filter((d) => !baseIds.has(d.knowledgeBaseId))
    db.chunks = db.chunks.filter((c) => !baseIds.has(c.knowledgeBaseId))
    db.pinnedBaseIds = db.pinnedBaseIds.filter((id) => !baseIds.has(id))
    db.pinnedFolderIds = db.pinnedFolderIds.filter((id) => !allFolderIds.has(id))

    saveKbDb(db)
    res.json({ ok: true })
  })

  app.post('/api/knowledge/move', (req: Request, res: Response) => {
    const db = loadKbDb()
    const baseIds: string[] = Array.isArray(req.body?.baseIds) ? req.body.baseIds : []
    const folderIds: string[] = Array.isArray(req.body?.folderIds) ? req.body.folderIds : []
    const targetFolderId: string | null = req.body?.targetFolderId ? String(req.body.targetFolderId) : null

    if (targetFolderId) {
      const subtree = collectKbSubtree(db.folders, folderIds)
      if (subtree.has(targetFolderId)) {
        res.status(400).json({ error: 'Cannot move a folder into itself' })
        return
      }
    }

    const now = new Date().toISOString()
    for (const id of baseIds) {
      const b = db.bases.find((x) => x.id === id)
      if (b) {
        b.folderId = targetFolderId
        b.updatedAt = now
      }
    }
    for (const id of folderIds) {
      const f = db.folders.find((x) => x.id === id)
      if (f) {
        f.parentId = targetFolderId
        f.updatedAt = now
      }
    }

    saveKbDb(db)
    res.json({ ok: true })
  })

  app.post('/api/knowledge/folders', (req: Request, res: Response) => {
    const db = loadKbDb()
    const nameRaw = String(req.body?.name || 'New folder').trim() || 'New folder'
    const parentId = req.body?.parentId ? String(req.body.parentId) : null
    const existing = new Set(
      db.folders
        .filter((f) => (f.parentId ?? null) === parentId)
        .map((f) => f.name.toLowerCase())
    )
    let name = nameRaw
    let counter = 1
    while (existing.has(name.toLowerCase())) {
      name = `${nameRaw} (${counter++})`
    }
    const now = new Date().toISOString()
    const folder: KnowledgeFolderRecord = {
      id: makeId('kbf'),
      name,
      parentId,
      userId: 'usr_maya',
      createdAt: now,
      updatedAt: now,
    }
    db.folders.unshift(folder)
    saveKbDb(db)
    res.status(201).json({ folder })
  })

  app.patch('/api/knowledge/folders/:id', (req: Request, res: Response) => {
    const db = loadKbDb()
    const folder = db.folders.find((f) => f.id === req.params.id)
    if (!folder) {
      res.status(404).json({ error: 'Folder not found' })
      return
    }
    const nextName = String(req.body?.name || '').trim()
    if (!nextName) {
      res.status(400).json({ error: 'Folder name cannot be empty' })
      return
    }
    folder.name = nextName
    folder.updatedAt = new Date().toISOString()
    saveKbDb(db)
    res.json({ folder })
  })

  app.post('/api/knowledge/pins/toggle', (req: Request, res: Response) => {
    const db = loadKbDb()
    const resourceType = req.body?.resourceType === 'folder' ? 'folder' : 'knowledge_base'
    const id = String(req.body?.resourceId || '')
    if (resourceType === 'folder') {
      const idx = db.pinnedFolderIds.indexOf(id)
      if (idx > -1) db.pinnedFolderIds.splice(idx, 1)
      else db.pinnedFolderIds.push(id)
    } else {
      const idx = db.pinnedBaseIds.indexOf(id)
      if (idx > -1) db.pinnedBaseIds.splice(idx, 1)
      else db.pinnedBaseIds.push(id)
    }
    saveKbDb(db)
    res.json({
      pinnedBaseIds: db.pinnedBaseIds,
      pinnedFolderIds: db.pinnedFolderIds,
    })
  })

  app.get('/api/knowledge/bases/:id/export', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    const docs = db.documents.filter((d) => d.knowledgeBaseId === base.id)
    const docChunks = db.chunks.filter((c) => c.knowledgeBaseId === base.id)
    const payload = {
      exportedAt: new Date().toISOString(),
      knowledgeBase: serializeBase(db, base),
      documents: docs.map((d) => ({
        ...d,
        chunks: docChunks
          .filter((c) => c.documentId === d.id)
          .sort((a, b) => a.chunkIndex - b.chunkIndex),
      })),
    }
    res.setHeader('Content-Type', 'application/json')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${base.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-export.json"`
    )
    res.send(JSON.stringify(payload, null, 2))
  })

  app.get('/api/knowledge/bases/:id', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    const documents = db.documents.filter((d) => d.knowledgeBaseId === base.id)
    res.json({
      knowledgeBase: serializeBase(db, base),
      documents,
    })
  })

  app.post('/api/knowledge/bases/:id/documents', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }

    const inputs: Array<{ filename: string; mimeType: string; text: string; connectorId?: string | null }> = []

    if (Array.isArray(req.body?.files)) {
      for (const f of req.body.files) {
        const text = Buffer.from(String(f.contentBase64 || ''), 'base64').toString('utf8')
        inputs.push({
          filename: String(f.name || 'document.txt'),
          mimeType: String(f.type || 'text/plain'),
          text,
        })
      }
    }

    if (req.body?.pastedText?.content) {
      inputs.push({
        filename: String(req.body.pastedText.filename || 'pasted-note.md'),
        mimeType: 'text/markdown',
        text: String(req.body.pastedText.content),
      })
    }

    if (Array.isArray(req.body?.workspaceFileIds) && req.body.workspaceFileIds.length > 0) {
      const wsFiles = filesBridge.listActiveFiles()
      for (const wfId of req.body.workspaceFileIds) {
        const wf = wsFiles.find((x) => x.id === wfId)
        if (!wf || wf.isBinary) continue
        inputs.push({
          filename: wf.name,
          mimeType: wf.type,
          text: filesBridge.readBlobText(wf.blobName),
        })
      }
    }

    if (inputs.length === 0) {
      res.status(400).json({ error: 'No readable document content provided' })
      return
    }

    const now = new Date().toISOString()
    const createdDocs: KnowledgeDocumentRecord[] = []

    for (const item of inputs) {
      const docId = makeId('kdoc')
      const chunkTexts = chunkDocumentText(item.text, base.chunkingConfig)
      let tokenSum = 0

      chunkTexts.forEach((chunkText, idx) => {
        const tok = estimateTokens(chunkText)
        tokenSum += tok
        db.chunks.push({
          id: makeId('chk'),
          documentId: docId,
          knowledgeBaseId: base.id,
          chunkIndex: idx,
          content: chunkText,
          tokenCount: tok,
          enabled: true,
          createdAt: now,
          updatedAt: now,
        })
      })

      const doc: KnowledgeDocumentRecord = {
        id: docId,
        knowledgeBaseId: base.id,
        filename: item.filename,
        mimeType: item.mimeType,
        fileSize: Buffer.byteLength(item.text, 'utf8'),
        tokenCount: tokenSum,
        chunkCount: chunkTexts.length,
        enabled: true,
        processingStatus: 'completed',
        processingError: null,
        uploadedAt: now,
        updatedAt: now,
        connectorId: item.connectorId ?? null,
        tags: {},
      }
      db.documents.unshift(doc)
      createdDocs.push(doc)
    }

    base.updatedAt = now
    saveKbDb(db)
    res.status(201).json({ documents: createdDocs })
  })

  app.patch('/api/knowledge/bases/:id/documents/:docId', (req: Request, res: Response) => {
    const db = loadKbDb()
    const doc = db.documents.find(
      (d) => d.id === req.params.docId && d.knowledgeBaseId === req.params.id
    )
    if (!doc) {
      res.status(404).json({ error: 'Document not found' })
      return
    }
    if (typeof req.body?.filename === 'string' && req.body.filename.trim()) {
      doc.filename = req.body.filename.trim()
    }
    if (typeof req.body?.enabled === 'boolean') {
      doc.enabled = req.body.enabled
    }
    if (req.body?.tags && typeof req.body.tags === 'object') {
      doc.tags = req.body.tags as Record<string, string>
    }
    if (req.body?.retryProcessing) {
      doc.processingStatus = 'completed'
      doc.processingError = null
    }
    doc.updatedAt = new Date().toISOString()
    saveKbDb(db)
    res.json({ document: doc })
  })

  app.post('/api/knowledge/bases/:id/documents/bulk', (req: Request, res: Response) => {
    const db = loadKbDb()
    const op = req.body?.operation as 'enable' | 'disable' | 'delete'
    const docIds = new Set<string>(Array.isArray(req.body?.documentIds) ? req.body.documentIds : [])
    const now = new Date().toISOString()

    if (op === 'delete') {
      db.documents = db.documents.filter(
        (d) => !(d.knowledgeBaseId === req.params.id && docIds.has(d.id))
      )
      db.chunks = db.chunks.filter(
        (c) => !(c.knowledgeBaseId === req.params.id && docIds.has(c.documentId))
      )
    } else {
      for (const doc of db.documents) {
        if (doc.knowledgeBaseId === req.params.id && docIds.has(doc.id)) {
          doc.enabled = op === 'enable'
          doc.updatedAt = now
        }
      }
    }

    saveKbDb(db)
    res.json({ ok: true })
  })

  app.post('/api/knowledge/bases/:id/tags', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    const displayName = String(req.body?.displayName || '').trim()
    const fieldType = (req.body?.fieldType || 'text') as TagDefinition['fieldType']
    if (!displayName) {
      res.status(400).json({ error: 'Tag name is required' })
      return
    }
    const usedSlots = new Set(base.tagDefinitions.map((t) => t.slot))
    let slot = ''
    for (let i = 1; i <= 12; i++) {
      if (!usedSlots.has(`tag${i}`)) {
        slot = `tag${i}`
        break
      }
    }
    if (!slot) {
      res.status(400).json({ error: 'Maximum number of tag definitions reached' })
      return
    }
    base.tagDefinitions.push({
      id: makeId('tag'),
      slot,
      displayName,
      fieldType,
    })
    saveKbDb(db)
    res.json({ tagDefinitions: base.tagDefinitions })
  })

  app.delete('/api/knowledge/bases/:id/tags/:slot', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    const slot = req.params.slot
    base.tagDefinitions = base.tagDefinitions.filter((t) => t.slot !== slot)
    for (const doc of db.documents) {
      if (doc.knowledgeBaseId === base.id && doc.tags[slot] !== undefined) {
        delete doc.tags[slot]
      }
    }
    saveKbDb(db)
    res.json({ tagDefinitions: base.tagDefinitions })
  })

  app.post('/api/knowledge/bases/:id/connectors', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    const type = req.body?.type as KnowledgeConnector['type']
    const name = String(req.body?.name || 'Connector').trim()
    const configSummary = String(req.body?.configSummary || '').trim()
    const connector: KnowledgeConnector = {
      id: makeId('conn'),
      type,
      name,
      status: 'active',
      lastSyncedAt: null,
      itemCount: 0,
      configSummary,
    }
    base.connectors.push(connector)
    saveKbDb(db)
    res.status(201).json({ knowledgeBase: serializeBase(db, base) })
  })

  app.post('/api/knowledge/bases/:id/connectors/:connId/sync', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    const conn = base.connectors.find((c) => c.id === req.params.connId)
    if (!conn) {
      res.status(404).json({ error: 'Connector not found' })
      return
    }

    const now = new Date().toISOString()
    let syncedDocuments = 0
    const existingNames = new Set(
      db.documents
        .filter((d) => d.knowledgeBaseId === base.id)
        .map((d) => d.filename.toLowerCase())
    )

    if (conn.type === 'workspace_files') {
      const wsFiles = filesBridge.listActiveFiles().filter((f) => !f.isBinary)
      for (const wf of wsFiles) {
        if (existingNames.has(wf.name.toLowerCase())) continue
        const text = filesBridge.readBlobText(wf.blobName)
        if (!text.trim()) continue
        const docId = makeId('kdoc')
        const parts = chunkDocumentText(text, base.chunkingConfig)
        let tokSum = 0
        parts.forEach((p, idx) => {
          const tok = estimateTokens(p)
          tokSum += tok
          db.chunks.push({
            id: makeId('chk'),
            documentId: docId,
            knowledgeBaseId: base.id,
            chunkIndex: idx,
            content: p,
            tokenCount: tok,
            enabled: true,
            createdAt: now,
            updatedAt: now,
          })
        })
        db.documents.unshift({
          id: docId,
          knowledgeBaseId: base.id,
          filename: wf.name,
          mimeType: wf.type,
          fileSize: wf.size,
          tokenCount: tokSum,
          chunkCount: parts.length,
          enabled: true,
          processingStatus: 'completed',
          processingError: null,
          uploadedAt: now,
          updatedAt: now,
          connectorId: conn.id,
          tags: {},
        })
        syncedDocuments++
      }
    } else {
      const sampleName = `${conn.type}-sync-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.md`
      const sampleText = `# ${conn.name} Sync Snapshot\n\nSynchronized from ${conn.configSummary || conn.type} at ${now}.\n\n- Indexed workspace metadata, structured summaries, and operational runbooks.\n- Ready for agent vector and keyword retrieval.`
      const docId = makeId('kdoc')
      const parts = chunkDocumentText(sampleText, base.chunkingConfig)
      let tokSum = 0
      parts.forEach((p, idx) => {
        const tok = estimateTokens(p)
        tokSum += tok
        db.chunks.push({
          id: makeId('chk'),
          documentId: docId,
          knowledgeBaseId: base.id,
          chunkIndex: idx,
          content: p,
          tokenCount: tok,
          enabled: true,
          createdAt: now,
          updatedAt: now,
        })
      })
      db.documents.unshift({
        id: docId,
        knowledgeBaseId: base.id,
        filename: sampleName,
        mimeType: 'text/markdown',
        fileSize: Buffer.byteLength(sampleText, 'utf8'),
        tokenCount: tokSum,
        chunkCount: parts.length,
        enabled: true,
        processingStatus: 'completed',
        processingError: null,
        uploadedAt: now,
        updatedAt: now,
        connectorId: conn.id,
        tags: {},
      })
      syncedDocuments = 1
    }

    conn.lastSyncedAt = now
    conn.itemCount = db.documents.filter(
      (d) => d.knowledgeBaseId === base.id && d.connectorId === conn.id
    ).length
    base.updatedAt = now
    saveKbDb(db)
    res.json({ knowledgeBase: serializeBase(db, base), syncedDocuments })
  })

  app.delete('/api/knowledge/bases/:id/connectors/:connId', (req: Request, res: Response) => {
    const db = loadKbDb()
    const base = db.bases.find((b) => b.id === req.params.id)
    if (!base) {
      res.status(404).json({ error: 'Knowledge base not found' })
      return
    }
    base.connectors = base.connectors.filter((c) => c.id !== req.params.connId)
    saveKbDb(db)
    res.json({ knowledgeBase: serializeBase(db, base) })
  })

  app.post('/api/knowledge/bases/:id/query', (req: Request, res: Response) => {
    const db = loadKbDb()
    const query = String(req.body?.query || '').trim()
    const topK = Math.max(1, Math.min(20, Number(req.body?.topK || 5)))
    if (!query) {
      res.json({ matches: [] })
      return
    }

    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9_-]/g, ''))
      .filter((t) => t.length >= 2)

    const enabledDocs = new Map(
      db.documents
        .filter((d) => d.knowledgeBaseId === req.params.id && d.enabled)
        .map((d) => [d.id, d])
    )

    const scored = db.chunks
      .filter((c) => c.knowledgeBaseId === req.params.id && c.enabled && enabledDocs.has(c.documentId))
      .map((c) => {
        const lower = c.content.toLowerCase()
        let hits = 0
        for (const term of terms) {
          if (lower.includes(term)) hits++
        }
        const phraseBonus = lower.includes(query.toLowerCase()) ? 0.35 : 0
        const score = terms.length > 0 ? Math.min(0.99, hits / terms.length * 0.65 + phraseBonus) : 0
        const doc = enabledDocs.get(c.documentId)!
        return {
          chunkId: c.id,
          documentId: c.documentId,
          documentName: doc.filename,
          chunkIndex: c.chunkIndex,
          content: c.content,
          tokenCount: c.tokenCount,
          score: Number(score.toFixed(3)),
          tags: doc.tags,
        }
      })
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)

    res.json({ matches: scored })
  })

  app.get('/api/knowledge/bases/:id/documents/:docId/chunks', (req: Request, res: Response) => {
    const db = loadKbDb()
    const doc = db.documents.find(
      (d) => d.id === req.params.docId && d.knowledgeBaseId === req.params.id
    )
    if (!doc) {
      res.status(404).json({ error: 'Document not found' })
      return
    }
    const chunks = db.chunks
      .filter((c) => c.documentId === doc.id)
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
    res.json({ document: doc, chunks })
  })

  app.post('/api/knowledge/bases/:id/documents/:docId/chunks', (req: Request, res: Response) => {
    const db = loadKbDb()
    const doc = db.documents.find(
      (d) => d.id === req.params.docId && d.knowledgeBaseId === req.params.id
    )
    if (!doc) {
      res.status(404).json({ error: 'Document not found' })
      return
    }
    const content = String(req.body?.content || '').trim()
    if (!content) {
      res.status(400).json({ error: 'Content cannot be empty' })
      return
    }
    const existingCount = db.chunks.filter((c) => c.documentId === doc.id).length
    const now = new Date().toISOString()
    const chunk: KnowledgeChunkRecord = {
      id: makeId('chk'),
      documentId: doc.id,
      knowledgeBaseId: doc.knowledgeBaseId,
      chunkIndex: existingCount,
      content,
      tokenCount: estimateTokens(content),
      enabled: req.body?.enabled !== false,
      createdAt: now,
      updatedAt: now,
    }
    db.chunks.push(chunk)
    recomputeDocStats(db, doc.id)
    saveKbDb(db)
    res.status(201).json({ chunk, document: doc })
  })

  app.patch(
    '/api/knowledge/bases/:id/documents/:docId/chunks/:chunkId',
    (req: Request, res: Response) => {
      const db = loadKbDb()
      const chunk = db.chunks.find(
        (c) =>
          c.id === req.params.chunkId &&
          c.documentId === req.params.docId &&
          c.knowledgeBaseId === req.params.id
      )
      if (!chunk) {
        res.status(404).json({ error: 'Chunk not found' })
        return
      }
      if (typeof req.body?.content === 'string') {
        const trimmed = req.body.content.trim()
        if (!trimmed) {
          res.status(400).json({ error: 'Content cannot be empty' })
          return
        }
        chunk.content = trimmed
        chunk.tokenCount = estimateTokens(trimmed)
      }
      if (typeof req.body?.enabled === 'boolean') {
        chunk.enabled = req.body.enabled
      }
      chunk.updatedAt = new Date().toISOString()
      recomputeDocStats(db, chunk.documentId)
      saveKbDb(db)
      const doc = db.documents.find((d) => d.id === chunk.documentId)!
      res.json({ chunk, document: doc })
    }
  )

  app.post('/api/knowledge/bases/:id/documents/:docId/chunks/bulk', (req: Request, res: Response) => {
    const db = loadKbDb()
    const op = req.body?.operation as 'enable' | 'disable' | 'delete'
    const chunkIds = new Set<string>(Array.isArray(req.body?.chunkIds) ? req.body.chunkIds : [])
    const now = new Date().toISOString()

    if (op === 'delete') {
      db.chunks = db.chunks.filter(
        (c) => !(c.documentId === req.params.docId && chunkIds.has(c.id))
      )
    } else {
      for (const c of db.chunks) {
        if (c.documentId === req.params.docId && chunkIds.has(c.id)) {
          c.enabled = op === 'enable'
          c.updatedAt = now
        }
      }
    }
    recomputeDocStats(db, req.params.docId)
    saveKbDb(db)
    res.json({ ok: true })
  })
}

export function listKnowledgeBasesSummary(): Array<{ id: string; name: string; description: string }> {
  const db = loadKbDb()
  return db.bases.map((b) => ({ id: b.id, name: b.name, description: b.description }))
}

export function queryKnowledgeBase(
  knowledgeBaseId: string,
  rawQuery: string,
  topK = 5
): Array<{
  chunkId: string
  documentId: string
  documentName: string
  chunkIndex: number
  content: string
  tokenCount: number
  score: number
  tags: Record<string, string | number | boolean>
}> {
  const db = loadKbDb()
  const base = db.bases.find((b) => b.id === knowledgeBaseId || b.name === knowledgeBaseId)
  if (!base) return []
  const query = String(rawQuery || '').trim()
  if (!query) return []

  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9_-]/g, ''))
    .filter((t) => t.length >= 2)

  const enabledDocs = new Map(
    db.documents.filter((d) => d.knowledgeBaseId === base.id && d.enabled).map((d) => [d.id, d])
  )

  return db.chunks
    .filter((c) => c.knowledgeBaseId === base.id && c.enabled && enabledDocs.has(c.documentId))
    .map((c) => {
      const lower = c.content.toLowerCase()
      let hits = 0
      for (const term of terms) {
        if (lower.includes(term)) hits++
      }
      const phraseBonus = lower.includes(query.toLowerCase()) ? 0.35 : 0
      const score = terms.length > 0 ? Math.min(0.99, (hits / terms.length) * 0.65 + phraseBonus) : 0
      const doc = enabledDocs.get(c.documentId)!
      return {
        chunkId: c.id,
        documentId: c.documentId,
        documentName: doc.filename,
        chunkIndex: c.chunkIndex,
        content: c.content,
        tokenCount: c.tokenCount,
        score: Number(score.toFixed(3)),
        tags: doc.tags,
      }
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(20, topK)))
}
