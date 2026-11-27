import type {
  FileListResponse,
  ShareAuthType,
  ShareRecord,
  WorkspaceBootstrapPayload,
  WorkspaceFileRecord,
  WorkspaceFolder,
} from '@/src/types/files'

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // ignore parse failure
    }
    const err = new Error(message) as Error & { status?: number }
    err.status = res.status
    throw err
  }
  return (await res.json()) as T
}

export async function fetchWorkspaceBootstrap(): Promise<WorkspaceBootstrapPayload> {
  return parseJson(await fetch('/api/workspace'))
}

export async function fetchFileList(): Promise<FileListResponse> {
  return parseJson(await fetch('/api/files'))
}

export async function fetchFileDetail(
  fileId: string
): Promise<{ file: WorkspaceFileRecord; content: string | null }> {
  return parseJson(await fetch(`/api/files/${encodeURIComponent(fileId)}`))
}

export async function createFile(payload: {
  name: string
  contentType?: string
  folderId?: string | null
  content?: string
}): Promise<{ file: WorkspaceFileRecord; content: string }> {
  return parseJson(
    await fetch('/api/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

export async function uploadFileWithProgress(
  file: File,
  folderId: string | null,
  onProgress?: (percent: number) => void
): Promise<{ file: WorkspaceFileRecord }> {
  const contentBase64 = await fileToBase64(file)
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/files/upload')
    xhr.setRequestHeader('Content-Type', 'application/json')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as { file: WorkspaceFileRecord })
        } catch {
          reject(new Error('Invalid upload response'))
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText) as { error?: string }
          reject(new Error(err.error || 'Upload failed'))
        } catch {
          reject(new Error('Upload failed'))
        }
      }
    }
    xhr.onerror = () => reject(new Error('Network error during upload'))
    xhr.send(
      JSON.stringify({
        name: file.name,
        type: file.type,
        folderId,
        contentBase64,
      })
    )
  })
}

export interface SaveConflictError extends Error {
  status: number
  code: 'SAVE_CONFLICT'
  serverUpdatedAt: string
  serverContent: string
}

export async function patchFile(
  fileId: string,
  payload: { name?: string; content?: string; expectedUpdatedAt?: string }
): Promise<{ file: WorkspaceFileRecord; content: string | null }> {
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: string
      code?: string
      serverUpdatedAt?: string
      serverContent?: string
    }
    if (res.status === 409 && body.code === 'SAVE_CONFLICT') {
      const conflictErr = new Error(body.error || 'Save conflict') as SaveConflictError
      conflictErr.status = 409
      conflictErr.code = 'SAVE_CONFLICT'
      conflictErr.serverUpdatedAt = body.serverUpdatedAt || ''
      conflictErr.serverContent = body.serverContent || ''
      throw conflictErr
    }
    throw new Error(body.error || 'Failed to update file')
  }
  return (await res.json()) as { file: WorkspaceFileRecord; content: string | null }
}

export async function createFolder(payload: {
  name: string
  parentId: string | null
}): Promise<{ folder: WorkspaceFolder }> {
  return parseJson(
    await fetch('/api/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function renameFolder(
  folderId: string,
  name: string
): Promise<{ folder: WorkspaceFolder }> {
  return parseJson(
    await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
  )
}

export async function moveItems(payload: {
  fileIds: string[]
  folderIds: string[]
  targetFolderId: string | null
}): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch('/api/files/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function deleteItems(payload: {
  fileIds: string[]
  folderIds: string[]
}): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch('/api/files/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function restoreTrashItem(
  id: string,
  kind: 'file' | 'folder'
): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch('/api/files/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, kind }),
    })
  )
}

export async function permanentlyDeleteTrashItem(id: string): Promise<{ ok: boolean }> {
  return parseJson(
    await fetch(`/api/files/trash/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  )
}

export async function extractArchiveFile(
  fileId: string
): Promise<{ extractedCount: number; rootFolderId: string; rootFolderName: string }> {
  return parseJson(
    await fetch(`/api/files/${encodeURIComponent(fileId)}/extract`, {
      method: 'POST',
    })
  )
}

export async function togglePinItem(
  resourceType: 'file' | 'folder',
  resourceId: string
): Promise<{ pinnedFileIds: string[]; pinnedFolderIds: string[] }> {
  return parseJson(
    await fetch('/api/pins/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resourceType, resourceId }),
    })
  )
}

export function triggerSingleFileDownload(fileId: string, filename: string): void {
  const anchor = document.createElement('a')
  anchor.href = `/api/files/${encodeURIComponent(fileId)}/raw?download=1`
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

export async function triggerArchiveDownload(selection: {
  fileIds?: string[]
  folderIds?: string[]
}): Promise<void> {
  const res = await fetch('/api/files/archive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(selection),
  })
  if (!res.ok) throw new Error('Failed to generate zip archive')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'sim-files-export.zip'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function fetchFileShare(fileId: string): Promise<{ share: ShareRecord | null }> {
  return parseJson(await fetch(`/api/shares/${encodeURIComponent(fileId)}`))
}

export async function upsertFileShare(
  fileId: string,
  payload: {
    isActive: boolean
    authType?: ShareAuthType
    password?: string
    allowedEmails?: string[]
  }
): Promise<{ share: ShareRecord }> {
  return parseJson(
    await fetch(`/api/shares/${encodeURIComponent(fileId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function fetchPublicShare(token: string): Promise<{
  requiresAuth: boolean
  authType?: ShareAuthType
  fileName?: string
  file?: WorkspaceFileRecord
  content?: string | null
}> {
  return parseJson(await fetch(`/api/public-share/${encodeURIComponent(token)}`))
}

export async function verifyPublicShare(
  token: string,
  payload: { password?: string; email?: string }
): Promise<{
  requiresAuth: boolean
  file: WorkspaceFileRecord
  content: string | null
}> {
  return parseJson(
    await fetch(`/api/public-share/${encodeURIComponent(token)}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}
