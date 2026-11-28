import type { Express, Request, Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const DATA_DIR = path.resolve(process.cwd(), '.sim-files-data')
const TABLES_DB_PATH = path.join(DATA_DIR, 'tables.json')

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

export interface TableFolderRecord {
  id: string
  name: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface WorkspaceTableRecord {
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

interface TablesDb {
  folders?: TableFolderRecord[]
  tables: WorkspaceTableRecord[]
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

function seedTablesDb(): TablesDb {
  ensureDataDir()
  return {
    folders: [],
    tables: [],
  }
}

export function loadTablesDb(): TablesDb {
  ensureDataDir()
  if (!fs.existsSync(TABLES_DB_PATH)) {
    const seeded = seedTablesDb()
    fs.writeFileSync(TABLES_DB_PATH, JSON.stringify(seeded, null, 2), 'utf8')
    return seeded
  }
  try {
    const raw = fs.readFileSync(TABLES_DB_PATH, 'utf8')
    const parsed = JSON.parse(raw) as TablesDb
    if (!Array.isArray(parsed.tables)) throw new Error('Invalid tables db')
    if (!Array.isArray(parsed.folders)) parsed.folders = []
    return parsed
  } catch {
    const seeded = seedTablesDb()
    fs.writeFileSync(TABLES_DB_PATH, JSON.stringify(seeded, null, 2), 'utf8')
    return seeded
  }
}

export function saveTablesDb(db: TablesDb): void {
  ensureDataDir()
  fs.writeFileSync(TABLES_DB_PATH, JSON.stringify(db, null, 2), 'utf8')
}

export function listTablesSummary(): Array<{
  id: string
  name: string
  description: string
  columnCount: number
  rowCount: number
  updatedAt: string
}> {
  const db = loadTablesDb()
  return db.tables.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    columnCount: t.columns.length,
    rowCount: t.rows.length,
    updatedAt: t.updatedAt,
  }))
}

export function createCrmSampleTableIfNeeded(): WorkspaceTableRecord {
  const db = loadTablesDb()
  const existing = db.tables.find((t) => t.name === 'crm_pipeline')
  if (existing) return existing
  const now = new Date().toISOString()
  const table: WorkspaceTableRecord = {
    id: makeId('tbl'),
    name: 'crm_pipeline',
    description: 'Sample CRM contacts & deals table created from Sim Chat.',
    folderId: null,
    ownerId: 'usr_owner',
    createdAt: now,
    updatedAt: now,
    columns: [
      { id: makeId('col'), name: 'contact_name', type: 'text', required: true },
      { id: makeId('col'), name: 'company', type: 'text', required: true },
      { id: makeId('col'), name: 'email', type: 'text' },
      {
        id: makeId('col'),
        name: 'stage',
        type: 'select',
        options: ['Lead', 'Discovery', 'Proposal', 'Closed Won'],
      },
      { id: makeId('col'), name: 'deal_value_usd', type: 'number' },
      { id: makeId('col'), name: 'priority', type: 'boolean' },
    ],
    rows: [
      {
        id: makeId('row'),
        createdAt: now,
        updatedAt: now,
        data: {
          contact_name: 'Claire Moreau',
          company: 'Aether Cloud',
          email: 'claire@aethercloud.io',
          stage: 'Proposal',
          deal_value_usd: 48000,
          priority: true,
        },
      },
      {
        id: makeId('row'),
        createdAt: now,
        updatedAt: now,
        data: {
          contact_name: 'Devon Brooks',
          company: 'Kinetix Robotics',
          email: 'devon@kinetix.bot',
          stage: 'Discovery',
          deal_value_usd: 26500,
          priority: true,
        },
      },
      {
        id: makeId('row'),
        createdAt: now,
        updatedAt: now,
        data: {
          contact_name: 'Sora Takahashi',
          company: 'Mori Fintech',
          email: 'sora@morifin.jp',
          stage: 'Closed Won',
          deal_value_usd: 82000,
          priority: false,
        },
      },
      {
        id: makeId('row'),
        createdAt: now,
        updatedAt: now,
        data: {
          contact_name: 'Lukas Weber',
          company: 'Nordic Logistics',
          email: 'lukas@nordiclog.eu',
          stage: 'Lead',
          deal_value_usd: 15000,
          priority: false,
        },
      },
    ],
  }
  db.tables.unshift(table)
  saveTablesDb(db)
  return table
}

export function executeTableOperation(params: {
  tableId: string
  operation: 'query' | 'insert' | 'update' | 'delete'
  filterField?: string
  filterValue?: string
  limit?: number
  rowId?: string
  rowData?: Record<string, unknown>
}): { ok: boolean; rows?: WorkspaceTableRow[]; row?: WorkspaceTableRow; count: number; tableName: string } {
  const db = loadTablesDb()
  const table = db.tables.find((t) => t.id === params.tableId || t.name === params.tableId)
  if (!table) {
    throw new Error(`Table "${params.tableId}" not found`)
  }
  const now = new Date().toISOString()

  if (params.operation === 'query') {
    let rows = [...table.rows]
    if (params.filterField && params.filterValue !== undefined && params.filterValue !== '') {
      const needle = String(params.filterValue).toLowerCase()
      rows = rows.filter((r) =>
        String(r.data[params.filterField!] ?? '')
          .toLowerCase()
          .includes(needle)
      )
    }
    const limit = Math.max(1, Math.min(200, Number(params.limit || 50)))
    const sliced = rows.slice(0, limit)
    return { ok: true, rows: sliced, count: sliced.length, tableName: table.name }
  }

  if (params.operation === 'insert') {
    const row: WorkspaceTableRow = {
      id: makeId('row'),
      data: params.rowData && typeof params.rowData === 'object' ? { ...params.rowData } : {},
      createdAt: now,
      updatedAt: now,
    }
    table.rows.unshift(row)
    table.updatedAt = now
    saveTablesDb(db)
    return { ok: true, row, count: 1, tableName: table.name }
  }

  if (params.operation === 'update') {
    const row = table.rows.find((r) => r.id === params.rowId)
    if (!row) throw new Error(`Row "${params.rowId}" not found`)
    row.data = { ...row.data, ...(params.rowData || {}) }
    row.updatedAt = now
    table.updatedAt = now
    saveTablesDb(db)
    return { ok: true, row, count: 1, tableName: table.name }
  }

  if (params.operation === 'delete') {
    const before = table.rows.length
    table.rows = table.rows.filter((r) => r.id !== params.rowId)
    table.updatedAt = now
    saveTablesDb(db)
    return { ok: true, count: before - table.rows.length, tableName: table.name }
  }

  throw new Error(`Unsupported table operation: ${params.operation}`)
}

export function registerTableRoutes(app: Express): void {
  app.get('/api/tables', (_req: Request, res: Response) => {
    const db = loadTablesDb()
    res.json({ tables: db.tables, folders: db.folders || [] })
  })

  app.post('/api/tables/folders', (req: Request, res: Response) => {
    const name = String(req.body?.name || 'New folder').trim() || 'New folder'
    const parentId = req.body?.parentId ? String(req.body.parentId) : null
    const db = loadTablesDb()
    const now = new Date().toISOString()
    const folder: TableFolderRecord = {
      id: makeId('tfld'),
      name,
      parentId,
      createdAt: now,
      updatedAt: now,
    }
    db.folders = db.folders || []
    db.folders.unshift(folder)
    saveTablesDb(db)
    res.status(201).json({ folder })
  })

  app.patch('/api/tables/folders/:id', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const folder = (db.folders || []).find((f) => f.id === req.params.id)
    if (!folder) {
      res.status(404).json({ error: 'Table folder not found' })
      return
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      folder.name = req.body.name.trim()
    }
    folder.updatedAt = new Date().toISOString()
    saveTablesDb(db)
    res.json({ folder })
  })

  app.delete('/api/tables/folders/:id', (req: Request, res: Response) => {
    const db = loadTablesDb()
    db.folders = (db.folders || []).filter((f) => f.id !== req.params.id)
    for (const t of db.tables) {
      if (t.folderId === req.params.id) t.folderId = null
    }
    saveTablesDb(db)
    res.json({ ok: true })
  })

  app.post('/api/tables', (req: Request, res: Response) => {
    const name = String(req.body?.name || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
    if (!name) {
      res.status(400).json({ error: 'Table name is required' })
      return
    }
    const db = loadTablesDb()
    const now = new Date().toISOString()
    const rawCols = Array.isArray(req.body?.columns) ? req.body.columns : []
    const columns: TableColumnDef[] =
      rawCols.length > 0
        ? rawCols.map((c: Partial<TableColumnDef>) => ({
            id: c.id || makeId('col'),
            name: String(c.name || 'column').trim() || 'column',
            type: (c.type || 'text') as TableColumnType,
            required: Boolean(c.required),
            options: Array.isArray(c.options) ? c.options.map(String) : undefined,
          }))
        : [
            { id: makeId('col'), name: 'name', type: 'text', required: true },
            { id: makeId('col'), name: 'status', type: 'select', options: ['active', 'pending', 'archived'] },
            { id: makeId('col'), name: 'notes', type: 'text' },
          ]

    const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : []
    const rows: WorkspaceTableRow[] = rawRows.map((r: Record<string, unknown>) => ({
      id: makeId('row'),
      data: r && typeof r === 'object' ? r : {},
      createdAt: now,
      updatedAt: now,
    }))

    const table: WorkspaceTableRecord = {
      id: makeId('tbl'),
      name,
      description: String(req.body?.description || '').trim(),
      folderId: req.body?.folderId ? String(req.body.folderId) : null,
      ownerId: 'usr_owner',
      columns,
      rows,
      createdAt: now,
      updatedAt: now,
    }
    db.tables.unshift(table)
    saveTablesDb(db)
    res.status(201).json({ table })
  })

  app.get('/api/tables/:id', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const table = db.tables.find((t) => t.id === req.params.id)
    if (!table) {
      res.status(404).json({ error: 'Table not found' })
      return
    }
    res.json({ table })
  })

  app.patch('/api/tables/:id', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const table = db.tables.find((t) => t.id === req.params.id)
    if (!table) {
      res.status(404).json({ error: 'Table not found' })
      return
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      table.name = req.body.name.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
    }
    if (typeof req.body?.description === 'string') {
      table.description = req.body.description.trim()
    }
    if (req.body?.folderId !== undefined) {
      table.folderId = req.body.folderId ? String(req.body.folderId) : null
    }
    if (Array.isArray(req.body?.columns)) {
      table.columns = req.body.columns.map((c: Partial<TableColumnDef>) => ({
        id: c.id || makeId('col'),
        name: String(c.name || 'column').trim() || 'column',
        type: (c.type || 'text') as TableColumnType,
        required: Boolean(c.required),
        options: Array.isArray(c.options) ? c.options.map(String) : undefined,
      }))
    }
    table.updatedAt = new Date().toISOString()
    saveTablesDb(db)
    res.json({ table })
  })

  app.delete('/api/tables/:id', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const before = db.tables.length
    db.tables = db.tables.filter((t) => t.id !== req.params.id)
    if (db.tables.length === before) {
      res.status(404).json({ error: 'Table not found' })
      return
    }
    saveTablesDb(db)
    res.json({ ok: true })
  })

  app.post('/api/tables/:id/rows', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const table = db.tables.find((t) => t.id === req.params.id)
    if (!table) {
      res.status(404).json({ error: 'Table not found' })
      return
    }
    const now = new Date().toISOString()
    const incoming = Array.isArray(req.body?.rows) ? req.body.rows : [req.body?.data || {}]
    const created: WorkspaceTableRow[] = incoming.map((data: Record<string, unknown>) => ({
      id: makeId('row'),
      data: data && typeof data === 'object' ? data : {},
      createdAt: now,
      updatedAt: now,
    }))
    table.rows.unshift(...created)
    table.updatedAt = now
    saveTablesDb(db)
    res.status(201).json({ rows: created, table })
  })

  app.patch('/api/tables/:id/rows/:rowId', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const table = db.tables.find((t) => t.id === req.params.id)
    if (!table) {
      res.status(404).json({ error: 'Table not found' })
      return
    }
    const row = table.rows.find((r) => r.id === req.params.rowId)
    if (!row) {
      res.status(404).json({ error: 'Row not found' })
      return
    }
    if (req.body?.data && typeof req.body.data === 'object') {
      row.data = { ...row.data, ...req.body.data }
    }
    row.updatedAt = new Date().toISOString()
    table.updatedAt = row.updatedAt
    saveTablesDb(db)
    res.json({ row, table })
  })

  app.delete('/api/tables/:id/rows/:rowId', (req: Request, res: Response) => {
    const db = loadTablesDb()
    const table = db.tables.find((t) => t.id === req.params.id)
    if (!table) {
      res.status(404).json({ error: 'Table not found' })
      return
    }
    const before = table.rows.length
    table.rows = table.rows.filter((r) => r.id !== req.params.rowId)
    if (table.rows.length === before) {
      res.status(404).json({ error: 'Row not found' })
      return
    }
    table.updatedAt = new Date().toISOString()
    saveTablesDb(db)
    res.json({ ok: true, table })
  })
}
