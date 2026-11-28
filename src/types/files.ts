export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export type PreviewMode = 'editor' | 'split' | 'preview'

export type ShareAuthType = 'public' | 'password' | 'email'

export type SortColumn = 'name' | 'size' | 'type' | 'created' | 'owner' | 'updated'
export type SortDirection = 'asc' | 'desc'

export interface WorkspaceMember {
  id: string
  name: string
  email: string
  initials: string
  color: string
}

export interface ShareRecord {
  fileId: string
  token: string
  isActive: boolean
  authType: ShareAuthType
  hasPassword: boolean
  allowedEmails: string[]
  updatedAt: string
}

export interface WorkspaceFileRecord {
  id: string
  name: string
  type: string
  size: number
  folderId: string | null
  uploadedBy: string
  uploadedAt: string
  updatedAt: string
  isBinary: boolean
  share: ShareRecord | null
}

export interface WorkspaceFolder {
  id: string
  name: string
  parentId: string | null
  userId: string
  createdAt: string
  updatedAt: string
}

export interface RecentlyDeletedItem {
  id: string
  kind: 'file' | 'folder'
  name: string
  type?: string
  size?: number
  deletedAt: string
  originalParentId: string | null
}

export interface FolderSizeSummary {
  sizeBytes: number
  fileCount: number
}

export interface WorkspaceBootstrapPayload {
  workspaceId: string
  workspaceName: string
  members: WorkspaceMember[]
  pinnedFileIds: string[]
  pinnedFolderIds: string[]
  trash: RecentlyDeletedItem[]
}

export interface FileListResponse {
  folders: WorkspaceFolder[]
  files: WorkspaceFileRecord[]
  folderSizes: Record<string, FolderSizeSummary>
  totalCount: number
}

export type FileCategory =
  | 'text-editable'
  | 'iframe-previewable'
  | 'docx-previewable'
  | 'image-previewable'
  | 'audio-previewable'
  | 'video-previewable'
  | 'unsupported'
