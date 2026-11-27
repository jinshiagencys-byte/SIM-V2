import type {
  ChunkingConfig,
  ConnectorType,
  KnowledgeBaseData,
  KnowledgeBaseDetailResponse,
  KnowledgeChunkData,
  KnowledgeDocumentData,
  KnowledgeFolder,
  KnowledgeListResponse,
  QueryMatchResult,
  TagDefinition,
  TagFieldType,
} from '@/src/types/knowledge'
import { fileToBase64 } from '@/src/api/files-client'

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // ignore
    }
    throw new Error(message)
  }
  return (await res.json()) as T
}

export async function fetchKnowledgeList(): Promise<KnowledgeListResponse> {
  return parseJson(await fetch('/api/knowledge'))
}

export async function createKnowledgeBase(payload: {
  name: string
  description?: string
  folderId?: string | null
  chunkingConfig: ChunkingConfig
}): Promise<{ knowledgeBase: KnowledgeBaseData }> {
  return parseJson(
    await fetch('/api/knowledge/bases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function updateKnowledgeBase(
  id: string,
  payload: {
    name?: string
    description?: string
    chunkingConfig?: ChunkingConfig
  }
): Promise<{ knowledgeBase: KnowledgeBaseData }> {
  return parseJson(
    await fetch(`/api/knowledge/bases/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function deleteKnowledgeBases(payload: {
  baseIds: string[]
  folderIds: string[]
}): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch('/api/knowledge/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function moveKnowledgeItems(payload: {
  baseIds: string[]
  folderIds: string[]
  targetFolderId: string | null
}): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch('/api/knowledge/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function createKnowledgeFolder(payload: {
  name: string
  parentId: string | null
}): Promise<{ folder: KnowledgeFolder }> {
  return parseJson(
    await fetch('/api/knowledge/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function renameKnowledgeFolder(
  folderId: string,
  name: string
): Promise<{ folder: KnowledgeFolder }> {
  return parseJson(
    await fetch(`/api/knowledge/folders/${encodeURIComponent(folderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
  )
}

export async function toggleKnowledgePin(
  resourceType: 'knowledge_base' | 'folder',
  resourceId: string
): Promise<{ pinnedBaseIds: string[]; pinnedFolderIds: string[] }> {
  return parseJson(
    await fetch('/api/knowledge/pins/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resourceType, resourceId }),
    })
  )
}

export function triggerKnowledgeBaseExport(baseId: string, baseName: string): void {
  const anchor = document.createElement('a')
  anchor.href = `/api/knowledge/bases/${encodeURIComponent(baseId)}/export`
  anchor.download = `${baseName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-export.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

export async function fetchKnowledgeBaseDetail(
  baseId: string
): Promise<KnowledgeBaseDetailResponse> {
  return parseJson(await fetch(`/api/knowledge/bases/${encodeURIComponent(baseId)}`))
}

export async function addDocumentsToBase(
  baseId: string,
  payload: {
    files?: File[]
    pastedText?: { filename: string; content: string }
    workspaceFileIds?: string[]
  }
): Promise<{ documents: KnowledgeDocumentData[] }> {
  const uploadedFiles = payload.files
    ? await Promise.all(
        payload.files.map(async (f) => ({
          name: f.name,
          type: f.type || 'text/plain',
          contentBase64: await fileToBase64(f),
        }))
      )
    : undefined

  return parseJson(
    await fetch(`/api/knowledge/bases/${encodeURIComponent(baseId)}/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: uploadedFiles,
        pastedText: payload.pastedText,
        workspaceFileIds: payload.workspaceFileIds,
      }),
    })
  )
}

export async function updateKnowledgeDocument(
  baseId: string,
  docId: string,
  updates: {
    filename?: string
    enabled?: boolean
    tags?: Record<string, string>
    retryProcessing?: boolean
  }
): Promise<{ document: KnowledgeDocumentData }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/documents/${encodeURIComponent(docId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      }
    )
  )
}

export async function bulkKnowledgeDocuments(
  baseId: string,
  payload: {
    operation: 'enable' | 'disable' | 'delete'
    documentIds: string[]
  }
): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch(`/api/knowledge/bases/${encodeURIComponent(baseId)}/documents/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function createTagDefinition(
  baseId: string,
  payload: { displayName: string; fieldType: TagFieldType }
): Promise<{ tagDefinitions: TagDefinition[] }> {
  return parseJson(
    await fetch(`/api/knowledge/bases/${encodeURIComponent(baseId)}/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function deleteTagDefinition(
  baseId: string,
  slot: string
): Promise<{ tagDefinitions: TagDefinition[] }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/tags/${encodeURIComponent(slot)}`,
      { method: 'DELETE' }
    )
  )
}

export async function addConnectorToBase(
  baseId: string,
  payload: { type: ConnectorType; name: string; configSummary: string }
): Promise<{ knowledgeBase: KnowledgeBaseData }> {
  return parseJson(
    await fetch(`/api/knowledge/bases/${encodeURIComponent(baseId)}/connectors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function syncConnector(
  baseId: string,
  connectorId: string
): Promise<{ knowledgeBase: KnowledgeBaseData; syncedDocuments: number }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/connectors/${encodeURIComponent(connectorId)}/sync`,
      { method: 'POST' }
    )
  )
}

export async function deleteConnector(
  baseId: string,
  connectorId: string
): Promise<{ knowledgeBase: KnowledgeBaseData }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/connectors/${encodeURIComponent(connectorId)}`,
      { method: 'DELETE' }
    )
  )
}

export async function queryKnowledgeBase(
  baseId: string,
  payload: { query: string; topK?: number }
): Promise<{ matches: QueryMatchResult[] }> {
  return parseJson(
    await fetch(`/api/knowledge/bases/${encodeURIComponent(baseId)}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function fetchDocumentChunks(
  baseId: string,
  docId: string
): Promise<{ document: KnowledgeDocumentData; chunks: KnowledgeChunkData[] }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/documents/${encodeURIComponent(docId)}/chunks`
    )
  )
}

export async function createDocumentChunk(
  baseId: string,
  docId: string,
  payload: { content: string; enabled?: boolean }
): Promise<{ chunk: KnowledgeChunkData; document: KnowledgeDocumentData }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/documents/${encodeURIComponent(docId)}/chunks`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    )
  )
}

export async function updateDocumentChunk(
  baseId: string,
  docId: string,
  chunkId: string,
  payload: { content?: string; enabled?: boolean }
): Promise<{ chunk: KnowledgeChunkData; document: KnowledgeDocumentData }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/documents/${encodeURIComponent(docId)}/chunks/${encodeURIComponent(chunkId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    )
  )
}

export async function bulkDocumentChunks(
  baseId: string,
  docId: string,
  payload: { operation: 'enable' | 'disable' | 'delete'; chunkIds: string[] }
): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch(
      `/api/knowledge/bases/${encodeURIComponent(baseId)}/documents/${encodeURIComponent(docId)}/chunks/bulk`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    )
  )
}
