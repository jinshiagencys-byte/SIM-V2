import type { ComponentType } from 'react'
import {
  FileArchive,
  FileCode2,
  FileImage,
  FileJson,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Globe,
  Workflow,
} from 'lucide-react'
import type { FileCategory, WorkspaceFileRecord, WorkspaceFolder } from '@/src/types/files'

export const DEFAULT_UNTITLED_NAME = 'untitled.md'

export interface MoveOptionNode {
  value: string
  label: string
  children: MoveOptionNode[]
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.')
  if (idx <= 0) return ''
  return filename.slice(idx + 1).toLowerCase()
}

export function isArchiveFileName(filename: string): boolean {
  return getFileExtension(filename) === 'zip'
}

export function isMarkdownFile(file: Pick<WorkspaceFileRecord, 'name' | 'type'>): boolean {
  const ext = getFileExtension(file.name)
  return ext === 'md' || ext === 'markdown' || file.type === 'text/markdown'
}

const TEXT_EDITABLE_MIME_TYPES = new Set([
  'text/markdown',
  'text/plain',
  'application/json',
  'application/x-yaml',
  'text/csv',
  'text/html',
  'text/xml',
  'application/xml',
  'text/css',
  'text/javascript',
  'application/javascript',
  'application/typescript',
  'application/toml',
  'text/x-python',
  'text/x-sh',
  'text/x-sql',
  'image/svg+xml',
  'text/x-mermaid',
])

const TEXT_EDITABLE_EXTENSIONS = new Set([
  'md', 'markdown', 'txt', 'json', 'yaml', 'yml', 'csv', 'html', 'htm', 'svg', 'mmd',
  'ts', 'tsx', 'js', 'jsx', 'py', 'sql', 'sh', 'css', 'xml', 'toml', 'env',
])

const IFRAME_PREVIEWABLE_EXTENSIONS = new Set(['pdf'])
const DOCX_PREVIEWABLE_EXTENSIONS = new Set(['docx'])
const IMAGE_PREVIEWABLE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico'])
const AUDIO_PREVIEWABLE_EXTENSIONS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus'])
const VIDEO_PREVIEWABLE_EXTENSIONS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm'])

export function resolveFileCategory(mimeType: string | null, filename: string): FileCategory {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase()
  if (mime && TEXT_EDITABLE_MIME_TYPES.has(mime)) return 'text-editable'
  if (mime === 'application/pdf') return 'iframe-previewable'
  if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return 'docx-previewable'
  }
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') return 'image-previewable'
  if (mime.startsWith('audio/')) return 'audio-previewable'
  if (mime.startsWith('video/')) return 'video-previewable'
  if (mime.startsWith('text/')) return 'text-editable'

  const ext = getFileExtension(filename)
  if (TEXT_EDITABLE_EXTENSIONS.has(ext)) return 'text-editable'
  if (IFRAME_PREVIEWABLE_EXTENSIONS.has(ext)) return 'iframe-previewable'
  if (DOCX_PREVIEWABLE_EXTENSIONS.has(ext)) return 'docx-previewable'
  if (IMAGE_PREVIEWABLE_EXTENSIONS.has(ext)) return 'image-previewable'
  if (AUDIO_PREVIEWABLE_EXTENSIONS.has(ext)) return 'audio-previewable'
  if (VIDEO_PREVIEWABLE_EXTENSIONS.has(ext)) return 'video-previewable'
  return 'unsupported'
}

export function isTextEditable(file: Pick<WorkspaceFileRecord, 'name' | 'type' | 'size'>): boolean {
  return resolveFileCategory(file.type, file.name) === 'text-editable' && file.size <= 5 * 1024 * 1024
}

export type PreviewType = 'markdown' | 'html' | 'csv' | 'svg' | 'mermaid' | null

export function resolvePreviewType(mimeType: string | null, filename: string): PreviewType {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase()
  if (mime === 'text/markdown') return 'markdown'
  if (mime === 'text/html') return 'html'
  if (mime === 'text/csv') return 'csv'
  if (mime === 'image/svg+xml') return 'svg'
  if (mime === 'text/x-mermaid') return 'mermaid'

  const ext = getFileExtension(filename)
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (ext === 'html' || ext === 'htm') return 'html'
  if (ext === 'csv') return 'csv'
  if (ext === 'svg') return 'svg'
  if (ext === 'mmd') return 'mermaid'
  return null
}

export function isPreviewable(file: Pick<WorkspaceFileRecord, 'name' | 'type'>): boolean {
  return resolvePreviewType(file.type, file.name) !== null
}

export function fileBrowserTypeLabel(mimeType: string, filename: string): string {
  const ext = getFileExtension(filename)
  const labels: Record<string, string> = {
    md: 'Markdown',
    markdown: 'Markdown',
    csv: 'CSV',
    json: 'JSON',
    html: 'HTML',
    htm: 'HTML',
    svg: 'SVG',
    mmd: 'Mermaid',
    ts: 'TypeScript',
    tsx: 'TypeScript',
    js: 'JavaScript',
    jsx: 'JavaScript',
    py: 'Python',
    yaml: 'YAML',
    yml: 'YAML',
    sql: 'SQL',
    txt: 'Text',
    pdf: 'PDF',
    docx: 'Word Document',
    doc: 'Word Document',
    zip: 'ZIP Archive',
    png: 'PNG Image',
    jpg: 'JPEG Image',
    jpeg: 'JPEG Image',
    webp: 'WebP Image',
    gif: 'GIF Image',
    mp3: 'MP3 Audio',
    wav: 'WAV Audio',
    mp4: 'MP4 Video',
    webm: 'WebM Video',
  }
  if (ext && labels[ext]) return labels[ext]
  if (ext) return ext.toUpperCase()
  if (mimeType === 'text/plain') return 'Text'
  return 'File'
}

export function getDocumentIcon(
  mimeType: string,
  filename: string
): ComponentType<{ className?: string }> {
  const ext = getFileExtension(filename)
  if (ext === 'csv') return FileSpreadsheet
  if (ext === 'json') return FileJson
  if (ext === 'html' || ext === 'htm') return Globe
  if (ext === 'mmd') return Workflow
  if (ext === 'zip') return FileArchive
  if (ext === 'svg' || IMAGE_PREVIEWABLE_EXTENSIONS.has(ext) || mimeType.startsWith('image/')) {
    return FileImage
  }
  if (AUDIO_PREVIEWABLE_EXTENSIONS.has(ext) || mimeType.startsWith('audio/')) return FileMusic
  if (VIDEO_PREVIEWABLE_EXTENSIONS.has(ext) || mimeType.startsWith('video/')) return FileVideo
  if (['ts', 'tsx', 'js', 'jsx', 'py', 'sql', 'sh', 'css', 'yaml', 'yml', 'xml', 'toml'].includes(ext)) {
    return FileCode2
  }
  return FileText
}

export function formatFileSize(bytes: number, options?: { includeBytes?: boolean }): string {
  if (bytes === 0) return options?.includeBytes ? '0 B' : '0 B'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  const gb = mb / 1024
  return `${gb.toFixed(2)} GB`
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatExactTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function folderRowId(folderId: string): string {
  return `folder:${folderId}`
}

export function parseFolderedRowId(rowId: string): { kind: 'folder' | 'file'; id: string } {
  if (rowId.startsWith('folder:')) {
    return { kind: 'folder', id: rowId.slice('folder:'.length) }
  }
  return { kind: 'file', id: rowId }
}

export function breadcrumbFolderChain(
  folderId: string | null,
  folderById: Map<string, WorkspaceFolder>
): WorkspaceFolder[] {
  const chain: WorkspaceFolder[] = []
  let curId = folderId
  const seen = new Set<string>()
  while (curId && !seen.has(curId)) {
    seen.add(curId)
    const folder = folderById.get(curId)
    if (!folder) break
    chain.unshift(folder)
    curId = folder.parentId
  }
  return chain
}

export function folderLocationLabel(
  folderId: string | null,
  folderById: Map<string, WorkspaceFolder>,
  rootLabel = 'Files'
): string {
  if (!folderId) return rootLabel
  const chain = breadcrumbFolderChain(folderId, folderById)
  if (chain.length === 0) return rootLabel
  return `${rootLabel} / ${chain.map((f) => f.name).join(' / ')}`
}

export function buildDescendantIndex(folders: WorkspaceFolder[]): Map<string, Set<string>> {
  const childrenByParent = new Map<string, string[]>()
  for (const folder of folders) {
    if (folder.parentId) {
      const list = childrenByParent.get(folder.parentId) || []
      list.push(folder.id)
      childrenByParent.set(folder.parentId, list)
    }
  }
  const index = new Map<string, Set<string>>()
  const visit = (id: string): Set<string> => {
    const cached = index.get(id)
    if (cached) return cached
    const set = new Set<string>([id])
    for (const child of childrenByParent.get(id) || []) {
      for (const desc of visit(child)) set.add(desc)
    }
    index.set(id, set)
    return set
  }
  for (const f of folders) visit(f.id)
  return index
}

export function buildMoveOptionsExcludingSubtrees(
  folders: WorkspaceFolder[],
  excludedFolderIds: string[],
  descendantIndex: Map<string, Set<string>>,
  rootLabel = 'Files'
): MoveOptionNode[] {
  const excluded = new Set<string>()
  for (const id of excludedFolderIds) {
    excluded.add(id)
    const desc = descendantIndex.get(id)
    if (desc) {
      for (const d of desc) excluded.add(d)
    }
  }

  const buildChildren = (parentId: string | null): MoveOptionNode[] => {
    return folders
      .filter((f) => (f.parentId ?? null) === parentId && !excluded.has(f.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({
        value: `folder:${f.id}`,
        label: f.name,
        children: buildChildren(f.id),
      }))
  }

  return [
    { value: '__root__', label: rootLabel, children: [] },
    ...buildChildren(null),
  ]
}

export function parseMoveOptionValue(value: string): string | null {
  if (value === '__root__') return null
  if (value.startsWith('folder:')) return value.slice('folder:'.length)
  return value
}

export function isUntitledName(name: string): boolean {
  return /^untitled(?: \(\d+\))?\.md$/i.test(name.trim())
}

export function deriveMarkdownFileName(headingText: string): string | null {
  const cleaned = headingText
    .replace(/[#*`~[\]]/g, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .slice(0, 64)
  if (!cleaned) return null
  return `${cleaned}.md`
}

export function selectionActionLabel(verb: string, count: number, fallback?: string): string {
  if (count <= 1) return fallback ?? verb
  return `${verb} (${count})`
}

export function selectionLabel(count: number, firstName?: string): string {
  if (count === 1 && firstName) return firstName
  return `${count} items`
}
