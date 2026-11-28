import 'dotenv/config'
import express, { type Request, type Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import JSZip from 'jszip'
import { registerKnowledgeRoutes } from './server-knowledge.ts'
import { registerTableRoutes } from './server-tables.ts'
import { registerWorkflowRoutes } from './server-workflows.ts'
import { registerIntegrationAndChatRoutes } from './server-integrations.ts'

const PORT = Number(process.env.PORT || 3000)
const DATA_DIR = path.resolve(process.cwd(), '.sim-files-data')
const BLOBS_DIR = path.join(DATA_DIR, 'blobs')
const DB_PATH = path.join(DATA_DIR, 'db.json')

interface MemberRecord {
  id: string
  name: string
  email: string
  initials: string
  color: string
}

interface ShareDbRecord {
  fileId: string
  token: string
  isActive: boolean
  authType: 'public' | 'password' | 'email'
  passwordHash: string | null
  allowedEmails: string[]
  updatedAt: string
}

interface FileDbRecord {
  id: string
  name: string
  type: string
  size: number
  folderId: string | null
  uploadedBy: string
  uploadedAt: string
  updatedAt: string
  isBinary: boolean
  blobName: string
  deletedAt: string | null
}

interface FolderDbRecord {
  id: string
  name: string
  parentId: string | null
  userId: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

interface SimFilesDb {
  workspaceId: string
  workspaceName: string
  members: MemberRecord[]
  folders: FolderDbRecord[]
  files: FileDbRecord[]
  shares: ShareDbRecord[]
  pinnedFileIds: string[]
  pinnedFolderIds: string[]
}

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.mkdirSync(BLOBS_DIR, { recursive: true })
}

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex')
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

function inferMimeType(filename: string, provided?: string): string {
  if (provided && provided !== 'application/octet-stream') return provided
  const ext = path.extname(filename).toLowerCase().slice(1)
  const map: Record<string, string> = {
    md: 'text/markdown',
    markdown: 'text/markdown',
    txt: 'text/plain',
    csv: 'text/csv',
    json: 'application/json',
    html: 'text/html',
    htm: 'text/html',
    svg: 'image/svg+xml',
    mmd: 'text/x-mermaid',
    yaml: 'application/x-yaml',
    yml: 'application/x-yaml',
    ts: 'application/typescript',
    tsx: 'application/typescript',
    js: 'text/javascript',
    jsx: 'text/javascript',
    py: 'text/x-python',
    sql: 'text/x-sql',
    sh: 'text/x-sh',
    css: 'text/css',
    xml: 'application/xml',
    toml: 'application/toml',
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    webm: 'video/webm',
    zip: 'application/zip',
  }
  return map[ext] || provided || 'application/octet-stream'
}

function isBinaryMimeOrExt(filename: string, mimeType: string): boolean {
  const ext = path.extname(filename).toLowerCase().slice(1)
  if (
    mimeType.startsWith('text/') ||
    mimeType === 'application/json' ||
    mimeType === 'application/x-yaml' ||
    mimeType === 'application/typescript' ||
    mimeType === 'application/javascript' ||
    mimeType === 'application/xml' ||
    mimeType === 'application/toml' ||
    mimeType === 'image/svg+xml'
  ) {
    return false
  }
  const textExts = new Set([
    'md', 'markdown', 'txt', 'csv', 'json', 'html', 'htm', 'svg', 'mmd',
    'yaml', 'yml', 'ts', 'tsx', 'js', 'jsx', 'py', 'sql', 'sh', 'css', 'xml', 'toml', 'env',
  ])
  return !textExts.has(ext)
}

function writeBlobText(blobName: string, content: string): number {
  const buf = Buffer.from(content, 'utf8')
  fs.writeFileSync(path.join(BLOBS_DIR, blobName), buf)
  return buf.byteLength
}

function writeBlobBuffer(blobName: string, buf: Buffer): number {
  fs.writeFileSync(path.join(BLOBS_DIR, blobName), buf)
  return buf.byteLength
}

function readBlobBuffer(blobName: string): Buffer {
  const p = path.join(BLOBS_DIR, blobName)
  if (!fs.existsSync(p)) return Buffer.alloc(0)
  return fs.readFileSync(p)
}

function seedInitialDb(): SimFilesDb {
  ensureDirs()

  const members: MemberRecord[] = [
    {
      id: 'usr_owner',
      name: 'Workspace Owner',
      email: 'owner@workspace.local',
      initials: 'WO',
      color: '#33b4ff',
    },
  ]

  const db: SimFilesDb = {
    workspaceId: 'ws_sim_studio',
    workspaceName: 'Sim Studio Workspace',
    members,
    folders: [],
    files: [],
    shares: [],
    pinnedFileIds: [],
    pinnedFolderIds: [],
  }

  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
  return db
}

function loadDb(): SimFilesDb {
  ensureDirs()
  if (!fs.existsSync(DB_PATH)) {
    return seedInitialDb()
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8')
  return JSON.parse(raw) as SimFilesDb
}

function saveDb(db: SimFilesDb): void {
  ensureDirs()
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2))
}

function uniqueNameInFolder(
  existingNames: Set<string>,
  desiredName: string
): string {
  if (!existingNames.has(desiredName.toLowerCase())) return desiredName
  const extIdx = desiredName.lastIndexOf('.')
  const hasExt = extIdx > 0
  const base = hasExt ? desiredName.slice(0, extIdx) : desiredName
  const ext = hasExt ? desiredName.slice(extIdx) : ''
  let counter = 1
  while (existingNames.has(`${base} (${counter})${ext}`.toLowerCase())) {
    counter++
  }
  return `${base} (${counter})${ext}`
}

function computeFolderSizes(
  folders: FolderDbRecord[],
  files: FileDbRecord[]
): Record<string, { sizeBytes: number; fileCount: number }> {
  const activeFolders = folders.filter((f) => !f.deletedAt)
  const activeFiles = files.filter((f) => !f.deletedAt)
  const childrenMap = new Map<string, string[]>()
  for (const folder of activeFolders) {
    if (folder.parentId) {
      const list = childrenMap.get(folder.parentId) || []
      list.push(folder.id)
      childrenMap.set(folder.parentId, list)
    }
  }
  const directSize = new Map<string, { sizeBytes: number; fileCount: number }>()
  for (const file of activeFiles) {
    if (!file.folderId) continue
    const cur = directSize.get(file.folderId) || { sizeBytes: 0, fileCount: 0 }
    cur.sizeBytes += file.size
    cur.fileCount += 1
    directSize.set(file.folderId, cur)
  }

  const memo = new Map<string, { sizeBytes: number; fileCount: number }>()
  function dfs(id: string): { sizeBytes: number; fileCount: number } {
    const cached = memo.get(id)
    if (cached) return cached
    const base = directSize.get(id) || { sizeBytes: 0, fileCount: 0 }
    let sizeBytes = base.sizeBytes
    let fileCount = base.fileCount
    for (const childId of childrenMap.get(id) || []) {
      const sub = dfs(childId)
      sizeBytes += sub.sizeBytes
      fileCount += sub.fileCount
    }
    const res = { sizeBytes, fileCount }
    memo.set(id, res)
    return res
  }

  const out: Record<string, { sizeBytes: number; fileCount: number }> = {}
  for (const folder of activeFolders) {
    out[folder.id] = dfs(folder.id)
  }
  return out
}

function formatShare(share: ShareDbRecord | undefined) {
  if (!share) return null
  return {
    fileId: share.fileId,
    token: share.token,
    isActive: share.isActive,
    authType: share.authType,
    hasPassword: Boolean(share.passwordHash),
    allowedEmails: share.allowedEmails,
    updatedAt: share.updatedAt,
  }
}

function serializeFile(file: FileDbRecord, shares: ShareDbRecord[]) {
  const share = shares.find((s) => s.fileId === file.id)
  return {
    id: file.id,
    name: file.name,
    type: file.type,
    size: file.size,
    folderId: file.folderId,
    uploadedBy: file.uploadedBy,
    uploadedAt: file.uploadedAt,
    updatedAt: file.updatedAt,
    isBinary: file.isBinary,
    share: formatShare(share),
  }
}

function collectDescendantFolderIds(folders: FolderDbRecord[], rootIds: string[]): Set<string> {
  const result = new Set<string>(rootIds)
  let changed = true
  while (changed) {
    changed = false
    for (const folder of folders) {
      if (!folder.deletedAt && folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id)
        changed = true
      }
    }
  }
  return result
}

async function startServer(): Promise<void> {
  const app = express()
  app.use(express.json({ limit: '50mb' }))

  app.get('/api/workspace', (_req: Request, res: Response) => {
    const db = loadDb()
    const trash = [
      ...db.folders
        .filter((f) => f.deletedAt)
        .map((f) => ({
          id: f.id,
          kind: 'folder' as const,
          name: f.name,
          deletedAt: f.deletedAt!,
          originalParentId: f.parentId,
        })),
      ...db.files
        .filter((f) => f.deletedAt)
        .map((f) => ({
          id: f.id,
          kind: 'file' as const,
          name: f.name,
          type: f.type,
          size: f.size,
          deletedAt: f.deletedAt!,
          originalParentId: f.folderId,
        })),
    ].sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime())

    res.json({
      workspaceId: db.workspaceId,
      workspaceName: db.workspaceName,
      members: db.members,
      pinnedFileIds: db.pinnedFileIds,
      pinnedFolderIds: db.pinnedFolderIds,
      trash,
    })
  })

  app.get('/api/files', (_req: Request, res: Response) => {
    const db = loadDb()
    const folders = db.folders.filter((f) => !f.deletedAt)
    const files = db.files
      .filter((f) => !f.deletedAt)
      .map((f) => serializeFile(f, db.shares))
    const folderSizes = computeFolderSizes(db.folders, db.files)
    res.json({
      folders,
      files,
      folderSizes,
      totalCount: files.length + folders.length,
    })
  })

  app.get('/api/files/:id', (req: Request, res: Response) => {
    const db = loadDb()
    const file = db.files.find((f) => f.id === req.params.id && !f.deletedAt)
    if (!file) {
      res.status(404).json({ error: 'File not found' })
      return
    }
    const content = file.isBinary ? null : readBlobBuffer(file.blobName).toString('utf8')
    res.json({
      file: serializeFile(file, db.shares),
      content,
    })
  })

  app.get('/api/files/:id/raw', (req: Request, res: Response) => {
    const db = loadDb()
    const file = db.files.find((f) => f.id === req.params.id && !f.deletedAt)
    if (!file) {
      res.status(404).json({ error: 'File not found' })
      return
    }
    const buf = readBlobBuffer(file.blobName)
    res.setHeader('Content-Type', file.type || 'application/octet-stream')
    res.setHeader('Content-Length', String(buf.byteLength))
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`
      )
    } else {
      res.setHeader(
        'Content-Disposition',
        `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`
      )
    }
    res.send(buf)
  })

  app.post('/api/files', (req: Request, res: Response) => {
    const db = loadDb()
    const nameRaw = String(req.body?.name || 'untitled.md').trim() || 'untitled.md'
    const folderId = req.body?.folderId ? String(req.body.folderId) : null
    const content = typeof req.body?.content === 'string' ? req.body.content : ''
    const type = inferMimeType(nameRaw, req.body?.contentType)

    const existingNames = new Set(
      db.files
        .filter((f) => !f.deletedAt && (f.folderId ?? null) === folderId)
        .map((f) => f.name.toLowerCase())
    )
    const name = uniqueNameInFolder(existingNames, nameRaw)
    const id = makeId('fil')
    const blobName = `${id}.blob`
    const size = writeBlobText(blobName, content)
    const now = new Date().toISOString()

    const file: FileDbRecord = {
      id,
      name,
      type,
      size,
      folderId,
      uploadedBy: db.members[0]?.id || 'usr_owner',
      uploadedAt: now,
      updatedAt: now,
      isBinary: false,
      blobName,
      deletedAt: null,
    }
    db.files.unshift(file)
    saveDb(db)
    res.status(201).json({ file: serializeFile(file, db.shares), content })
  })

  app.post('/api/files/upload', (req: Request, res: Response) => {
    const db = loadDb()
    const nameRaw = String(req.body?.name || 'uploaded-file').trim()
    const folderId = req.body?.folderId ? String(req.body.folderId) : null
    const contentBase64 = String(req.body?.contentBase64 || '')
    const type = inferMimeType(nameRaw, req.body?.type)
    const isBinary = isBinaryMimeOrExt(nameRaw, type)

    const buf = Buffer.from(contentBase64, 'base64')
    const existingNames = new Set(
      db.files
        .filter((f) => !f.deletedAt && (f.folderId ?? null) === folderId)
        .map((f) => f.name.toLowerCase())
    )
    const name = uniqueNameInFolder(existingNames, nameRaw)
    const id = makeId('fil')
    const blobName = `${id}.blob`
    const size = writeBlobBuffer(blobName, buf)
    const now = new Date().toISOString()

    const file: FileDbRecord = {
      id,
      name,
      type,
      size,
      folderId,
      uploadedBy: db.members[0]?.id || 'usr_owner',
      uploadedAt: now,
      updatedAt: now,
      isBinary,
      blobName,
      deletedAt: null,
    }
    db.files.unshift(file)
    saveDb(db)
    res.status(201).json({ file: serializeFile(file, db.shares) })
  })

  app.patch('/api/files/:id', (req: Request, res: Response) => {
    const db = loadDb()
    const file = db.files.find((f) => f.id === req.params.id && !f.deletedAt)
    if (!file) {
      res.status(404).json({ error: 'File not found' })
      return
    }

    if (typeof req.body?.name === 'string') {
      const nextName = req.body.name.trim()
      if (!nextName) {
        res.status(400).json({ error: 'File name cannot be empty' })
        return
      }
      const conflict = db.files.some(
        (f) =>
          !f.deletedAt &&
          f.id !== file.id &&
          (f.folderId ?? null) === (file.folderId ?? null) &&
          f.name.toLowerCase() === nextName.toLowerCase()
      )
      if (conflict) {
        res.status(409).json({ error: `A file named "${nextName}" already exists in this folder` })
        return
      }
      file.name = nextName
      file.type = inferMimeType(nextName)
      file.isBinary = isBinaryMimeOrExt(nextName, file.type)
    }

    if (typeof req.body?.content === 'string') {
      if (req.body.expectedUpdatedAt && req.body.expectedUpdatedAt !== file.updatedAt) {
        res.status(409).json({
          error: 'File was modified elsewhere',
          code: 'SAVE_CONFLICT',
          serverUpdatedAt: file.updatedAt,
          serverContent: readBlobBuffer(file.blobName).toString('utf8'),
        })
        return
      }
      file.size = writeBlobText(file.blobName, req.body.content)
    }

    file.updatedAt = new Date().toISOString()
    saveDb(db)
    const content = file.isBinary ? null : readBlobBuffer(file.blobName).toString('utf8')
    res.json({ file: serializeFile(file, db.shares), content })
  })

  app.post('/api/files/:id/extract', async (req: Request, res: Response) => {
    const db = loadDb()
    const archive = db.files.find((f) => f.id === req.params.id && !f.deletedAt)
    if (!archive) {
      res.status(404).json({ error: 'Archive file not found' })
      return
    }

    try {
      const zipBuffer = readBlobBuffer(archive.blobName)
      const zip = await JSZip.loadAsync(zipBuffer)
      const targetParentId = archive.folderId ?? null
      const now = new Date().toISOString()

      const baseFolderRaw = archive.name.replace(/\.zip$/i, '') || 'Extracted Archive'
      const siblingFolders = new Set(
        db.folders
          .filter((f) => !f.deletedAt && (f.parentId ?? null) === targetParentId)
          .map((f) => f.name.toLowerCase())
      )
      const rootFolderName = uniqueNameInFolder(siblingFolders, baseFolderRaw)
      const rootFolderId = makeId('fld')
      db.folders.unshift({
        id: rootFolderId,
        name: rootFolderName,
        parentId: targetParentId,
        userId: db.members[0]?.id || 'usr_owner',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })

      const pathToFolderId = new Map<string, string>()
      pathToFolderId.set('', rootFolderId)

      const ensureSubfolder = (dirPath: string): string => {
        if (pathToFolderId.has(dirPath)) return pathToFolderId.get(dirPath)!
        const parts = dirPath.split('/').filter(Boolean)
        let currentPath = ''
        let parentId = rootFolderId
        for (const part of parts) {
          currentPath = currentPath ? `${currentPath}/${part}` : part
          if (!pathToFolderId.has(currentPath)) {
            const newId = makeId('fld')
            db.folders.unshift({
              id: newId,
              name: part,
              parentId,
              userId: db.members[0]?.id || 'usr_owner',
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            })
            pathToFolderId.set(currentPath, newId)
          }
          parentId = pathToFolderId.get(currentPath)!
        }
        return parentId
      }

      let extractedCount = 0
      const entries = Object.values(zip.files)
      for (const entry of entries) {
        if (entry.dir || entry.name.startsWith('__MACOSX/')) continue
        const cleanName = entry.name.replace(/^\/+/, '')
        const dirName = path.posix.dirname(cleanName)
        const fileName = path.posix.basename(cleanName)
        if (!fileName || fileName.startsWith('.')) continue

        const folderId = dirName === '.' ? rootFolderId : ensureSubfolder(dirName)
        const buf = await entry.async('nodebuffer')
        const type = inferMimeType(fileName)
        const isBinary = isBinaryMimeOrExt(fileName, type)
        const fileId = makeId('fil')
        const blobName = `${fileId}.blob`
        const size = writeBlobBuffer(blobName, buf)

        db.files.unshift({
          id: fileId,
          name: fileName,
          type,
          size,
          folderId,
          uploadedBy: db.members[0]?.id || 'usr_owner',
          uploadedAt: now,
          updatedAt: now,
          isBinary,
          blobName,
          deletedAt: null,
        })
        extractedCount++
      }

      saveDb(db)
      res.json({ extractedCount, rootFolderId, rootFolderName })
    } catch {
      res.status(400).json({ error: 'Invalid or corrupted ZIP archive' })
    }
  })

  app.post('/api/files/archive', async (req: Request, res: Response) => {
    const db = loadDb()
    const fileIds: string[] = Array.isArray(req.body?.fileIds) ? req.body.fileIds : []
    const folderIds: string[] = Array.isArray(req.body?.folderIds) ? req.body.folderIds : []

    const zip = new JSZip()
    const folderById = new Map(
      db.folders.filter((f) => !f.deletedAt).map((f) => [f.id, f])
    )

    const includedFolderIds = collectDescendantFolderIds(db.folders, folderIds)

    const buildRelativeFolderPath = (folderId: string | null, stopAtRootIds: Set<string>): string => {
      const parts: string[] = []
      let cur = folderId
      while (cur) {
        const f = folderById.get(cur)
        if (!f) break
        parts.unshift(f.name)
        if (stopAtRootIds.has(f.id) && !stopAtRootIds.has(f.parentId || '')) break
        cur = f.parentId
      }
      return parts.join('/')
    }

    const rootFolderSet = new Set(folderIds)
    const directFileSet = new Set(fileIds)

    for (const file of db.files) {
      if (file.deletedAt) continue
      const inSelectedFolder = file.folderId ? includedFolderIds.has(file.folderId) : false
      if (!directFileSet.has(file.id) && !inSelectedFolder) continue

      let archivePath = file.name
      if (inSelectedFolder && file.folderId) {
        const prefix = buildRelativeFolderPath(file.folderId, rootFolderSet)
        archivePath = prefix ? `${prefix}/${file.name}` : file.name
      }
      zip.file(archivePath, readBlobBuffer(file.blobName))
    }

    const outBuffer = await zip.generateAsync({ type: 'nodebuffer' })
    res.setHeader('Content-Type', 'application/zip')
    res.setHeader('Content-Disposition', 'attachment; filename="sim-files-export.zip"')
    res.send(outBuffer)
  })

  app.post('/api/files/move', (req: Request, res: Response) => {
    const db = loadDb()
    const fileIds: string[] = Array.isArray(req.body?.fileIds) ? req.body.fileIds : []
    const folderIds: string[] = Array.isArray(req.body?.folderIds) ? req.body.folderIds : []
    const targetFolderId: string | null = req.body?.targetFolderId ? String(req.body.targetFolderId) : null

    if (targetFolderId) {
      const targetExists = db.folders.some((f) => f.id === targetFolderId && !f.deletedAt)
      if (!targetExists) {
        res.status(404).json({ error: 'Target folder not found' })
        return
      }
      const movingSubtrees = collectDescendantFolderIds(db.folders, folderIds)
      if (movingSubtrees.has(targetFolderId)) {
        res.status(400).json({ error: 'Cannot move a folder into itself or its descendant' })
        return
      }
    }

    const now = new Date().toISOString()
    for (const fId of fileIds) {
      const file = db.files.find((f) => f.id === fId && !f.deletedAt)
      if (!file || (file.folderId ?? null) === targetFolderId) continue
      const existingNames = new Set(
        db.files
          .filter((x) => !x.deletedAt && x.id !== file.id && (x.folderId ?? null) === targetFolderId)
          .map((x) => x.name.toLowerCase())
      )
      file.name = uniqueNameInFolder(existingNames, file.name)
      file.folderId = targetFolderId
      file.updatedAt = now
    }

    for (const fldId of folderIds) {
      const folder = db.folders.find((f) => f.id === fldId && !f.deletedAt)
      if (!folder || (folder.parentId ?? null) === targetFolderId) continue
      const existingNames = new Set(
        db.folders
          .filter((x) => !x.deletedAt && x.id !== folder.id && (x.parentId ?? null) === targetFolderId)
          .map((x) => x.name.toLowerCase())
      )
      folder.name = uniqueNameInFolder(existingNames, folder.name)
      folder.parentId = targetFolderId
      folder.updatedAt = now
    }

    saveDb(db)
    res.json({ ok: true })
  })

  app.post('/api/files/delete', (req: Request, res: Response) => {
    const db = loadDb()
    const fileIds: string[] = Array.isArray(req.body?.fileIds) ? req.body.fileIds : []
    const folderIds: string[] = Array.isArray(req.body?.folderIds) ? req.body.folderIds : []
    const now = new Date().toISOString()

    const allFolderIds = collectDescendantFolderIds(db.folders, folderIds)
    for (const folder of db.folders) {
      if (allFolderIds.has(folder.id) && !folder.deletedAt) {
        folder.deletedAt = now
      }
    }

    const fileIdSet = new Set(fileIds)
    for (const file of db.files) {
      if (!file.deletedAt && (fileIdSet.has(file.id) || (file.folderId && allFolderIds.has(file.folderId)))) {
        file.deletedAt = now
      }
    }

    saveDb(db)
    res.json({ ok: true })
  })

  app.post('/api/files/restore', (req: Request, res: Response) => {
    const db = loadDb()
    const id = String(req.body?.id || '')
    const kind = req.body?.kind === 'folder' ? 'folder' : 'file'

    if (kind === 'folder') {
      const folder = db.folders.find((f) => f.id === id && f.deletedAt)
      if (!folder) {
        res.status(404).json({ error: 'Deleted folder not found' })
        return
      }
      const parentActive = folder.parentId
        ? db.folders.some((p) => p.id === folder.parentId && !p.deletedAt)
        : true
      if (!parentActive) folder.parentId = null
      folder.deletedAt = null

      // Restore nested descendants deleted at the same cascade
      const subtree = new Set<string>([folder.id])
      let changed = true
      while (changed) {
        changed = false
        for (const f of db.folders) {
          if (f.parentId && subtree.has(f.parentId) && !subtree.has(f.id)) {
            subtree.add(f.id)
            f.deletedAt = null
            changed = true
          }
        }
      }
      for (const file of db.files) {
        if (file.folderId && subtree.has(file.folderId)) {
          file.deletedAt = null
        }
      }
    } else {
      const file = db.files.find((f) => f.id === id && f.deletedAt)
      if (!file) {
        res.status(404).json({ error: 'Deleted file not found' })
        return
      }
      const folderActive = file.folderId
        ? db.folders.some((f) => f.id === file.folderId && !f.deletedAt)
        : true
      if (!folderActive) file.folderId = null
      file.deletedAt = null
    }

    saveDb(db)
    res.json({ ok: true })
  })

  app.delete('/api/files/trash/:id', (req: Request, res: Response) => {
    const db = loadDb()
    const id = req.params.id
    const fileIdx = db.files.findIndex((f) => f.id === id && f.deletedAt)
    if (fileIdx > -1) {
      const [removed] = db.files.splice(fileIdx, 1)
      const blobPath = path.join(BLOBS_DIR, removed.blobName)
      if (fs.existsSync(blobPath)) fs.unlinkSync(blobPath)
      db.shares = db.shares.filter((s) => s.fileId !== id)
      db.pinnedFileIds = db.pinnedFileIds.filter((pid) => pid !== id)
      saveDb(db)
      res.json({ ok: true })
      return
    }
    const folderIdx = db.folders.findIndex((f) => f.id === id && f.deletedAt)
    if (folderIdx > -1) {
      db.folders.splice(folderIdx, 1)
      db.pinnedFolderIds = db.pinnedFolderIds.filter((pid) => pid !== id)
      saveDb(db)
      res.json({ ok: true })
      return
    }
    res.status(404).json({ error: 'Trash item not found' })
  })

  app.post('/api/folders', (req: Request, res: Response) => {
    const db = loadDb()
    const nameRaw = String(req.body?.name || 'New folder').trim() || 'New folder'
    const parentId = req.body?.parentId ? String(req.body.parentId) : null

    const existingNames = new Set(
      db.folders
        .filter((f) => !f.deletedAt && (f.parentId ?? null) === parentId)
        .map((f) => f.name.toLowerCase())
    )
    const name = uniqueNameInFolder(existingNames, nameRaw)
    const now = new Date().toISOString()
    const folder: FolderDbRecord = {
      id: makeId('fld'),
      name,
      parentId,
      userId: db.members[0]?.id || 'usr_owner',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    db.folders.unshift(folder)
    saveDb(db)
    res.status(201).json({ folder })
  })

  app.patch('/api/folders/:id', (req: Request, res: Response) => {
    const db = loadDb()
    const folder = db.folders.find((f) => f.id === req.params.id && !f.deletedAt)
    if (!folder) {
      res.status(404).json({ error: 'Folder not found' })
      return
    }
    if (typeof req.body?.name === 'string') {
      const nextName = req.body.name.trim()
      if (!nextName) {
        res.status(400).json({ error: 'Folder name cannot be empty' })
        return
      }
      const conflict = db.folders.some(
        (f) =>
          !f.deletedAt &&
          f.id !== folder.id &&
          (f.parentId ?? null) === (folder.parentId ?? null) &&
          f.name.toLowerCase() === nextName.toLowerCase()
      )
      if (conflict) {
        res.status(409).json({ error: `A folder named "${nextName}" already exists` })
        return
      }
      folder.name = nextName
    }
    folder.updatedAt = new Date().toISOString()
    saveDb(db)
    res.json({ folder })
  })

  app.post('/api/pins/toggle', (req: Request, res: Response) => {
    const db = loadDb()
    const resourceType = req.body?.resourceType === 'folder' ? 'folder' : 'file'
    const resourceId = String(req.body?.resourceId || '')

    if (resourceType === 'folder') {
      const idx = db.pinnedFolderIds.indexOf(resourceId)
      if (idx > -1) db.pinnedFolderIds.splice(idx, 1)
      else db.pinnedFolderIds.push(resourceId)
    } else {
      const idx = db.pinnedFileIds.indexOf(resourceId)
      if (idx > -1) db.pinnedFileIds.splice(idx, 1)
      else db.pinnedFileIds.push(resourceId)
    }
    saveDb(db)
    res.json({
      pinnedFileIds: db.pinnedFileIds,
      pinnedFolderIds: db.pinnedFolderIds,
    })
  })

  app.get('/api/shares/:fileId', (req: Request, res: Response) => {
    const db = loadDb()
    const share = db.shares.find((s) => s.fileId === req.params.fileId)
    res.json({ share: formatShare(share) })
  })

  app.put('/api/shares/:fileId', (req: Request, res: Response) => {
    const db = loadDb()
    const fileId = req.params.fileId
    const file = db.files.find((f) => f.id === fileId && !f.deletedAt)
    if (!file) {
      res.status(404).json({ error: 'File not found' })
      return
    }

    const isActive = Boolean(req.body?.isActive)
    const authType: 'public' | 'password' | 'email' =
      req.body?.authType === 'password' || req.body?.authType === 'email'
        ? req.body.authType
        : 'public'
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : ''
    const allowedEmails: string[] = Array.isArray(req.body?.allowedEmails)
      ? req.body.allowedEmails.map((e: unknown) => String(e).trim().toLowerCase()).filter(Boolean)
      : []

    let existing = db.shares.find((s) => s.fileId === fileId)
    const now = new Date().toISOString()

    if (!existing) {
      existing = {
        fileId,
        token: crypto.randomBytes(6).toString('hex'),
        isActive,
        authType,
        passwordHash: authType === 'password' && password ? hashPassword(password) : null,
        allowedEmails,
        updatedAt: now,
      }
      db.shares.push(existing)
    } else {
      existing.isActive = isActive
      if (isActive) {
        existing.authType = authType
        if (authType === 'password') {
          if (password) existing.passwordHash = hashPassword(password)
        } else {
          existing.passwordHash = null
        }
        existing.allowedEmails = authType === 'email' ? allowedEmails : []
      }
      existing.updatedAt = now
    }

    saveDb(db)
    res.json({ share: formatShare(existing) })
  })

  app.get('/api/public-share/:token', (req: Request, res: Response) => {
    const db = loadDb()
    const share = db.shares.find((s) => s.token === req.params.token && s.isActive)
    if (!share) {
      res.status(404).json({ error: 'Shared link is inactive or does not exist' })
      return
    }
    const file = db.files.find((f) => f.id === share.fileId && !f.deletedAt)
    if (!file) {
      res.status(404).json({ error: 'Shared file no longer exists' })
      return
    }

    if (share.authType !== 'public') {
      res.json({
        requiresAuth: true,
        authType: share.authType,
        fileName: file.name,
      })
      return
    }

    const content = file.isBinary ? null : readBlobBuffer(file.blobName).toString('utf8')
    res.json({
      requiresAuth: false,
      file: serializeFile(file, db.shares),
      content,
    })
  })

  app.post('/api/public-share/:token/verify', (req: Request, res: Response) => {
    const db = loadDb()
    const share = db.shares.find((s) => s.token === req.params.token && s.isActive)
    if (!share) {
      res.status(404).json({ error: 'Shared link is inactive or does not exist' })
      return
    }
    const file = db.files.find((f) => f.id === share.fileId && !f.deletedAt)
    if (!file) {
      res.status(404).json({ error: 'Shared file no longer exists' })
      return
    }

    if (share.authType === 'password') {
      const password = String(req.body?.password || '').trim()
      if (!share.passwordHash || hashPassword(password) !== share.passwordHash) {
        res.status(401).json({ error: 'Incorrect password' })
        return
      }
    } else if (share.authType === 'email') {
      const email = String(req.body?.email || '').trim().toLowerCase()
      if (!email || !share.allowedEmails.includes(email)) {
        res.status(403).json({ error: 'This email address is not on the allowlist' })
        return
      }
    }

    const content = file.isBinary ? null : readBlobBuffer(file.blobName).toString('utf8')
    res.json({
      requiresAuth: false,
      file: serializeFile(file, db.shares),
      content,
    })
  })

  registerKnowledgeRoutes(app, {
    listActiveFiles: () => loadDb().files.filter((f) => !f.deletedAt),
    readBlobText: (blobName: string) => readBlobBuffer(blobName).toString('utf8'),
  })

  registerTableRoutes(app)

  const filesBridge = {
    listFiles: () =>
      loadDb()
        .files.filter((f) => !f.deletedAt)
        .map((f) => ({
          id: f.id,
          name: f.name,
          type: f.type,
          size: f.size,
          isBinary: f.isBinary,
          updatedAt: f.updatedAt,
        })),
    readFileText: (fileIdOrName: string) => {
      const db = loadDb()
      const file = db.files.find(
        (f) => !f.deletedAt && !f.isBinary && (f.id === fileIdOrName || f.name === fileIdOrName)
      )
      if (!file) return null
      return {
        id: file.id,
        name: file.name,
        content: readBlobBuffer(file.blobName).toString('utf8'),
      }
    },
    writeFileText: (name: string, content: string, type?: string) => {
      const db = loadDb()
      const now = new Date().toISOString()
      const safeName = path.basename(name) || 'workflow-output.md'
      const existing = db.files.find((f) => !f.deletedAt && f.name === safeName && f.folderId === null)
      if (existing) {
        const size = writeBlobText(existing.blobName, content)
        existing.size = size
        existing.updatedAt = now
        saveDb(db)
        return { id: existing.id, name: existing.name, size }
      }
      const id = makeId('fil')
      const blobName = `${id}.blob`
      const size = writeBlobText(blobName, content)
      const mimeType = inferMimeType(safeName, type)
      db.files.unshift({
        id,
        name: safeName,
        type: mimeType,
        size,
        folderId: null,
        uploadedBy: db.members[0]?.id || 'usr_owner',
        uploadedAt: now,
        updatedAt: now,
        isBinary: false,
        blobName,
        deletedAt: null,
      })
      saveDb(db)
      return { id, name: safeName, size }
    },
    getWorkspaceName: () => loadDb().workspaceName,
    setWorkspaceName: (name: string) => {
      const db = loadDb()
      db.workspaceName = name
      saveDb(db)
    },
  }

  registerWorkflowRoutes(app, filesBridge)
  registerIntegrationAndChatRoutes(app, filesBridge)

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist')
    app.use(express.static(distDir))
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sim Files server listening on http://localhost:${PORT}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
