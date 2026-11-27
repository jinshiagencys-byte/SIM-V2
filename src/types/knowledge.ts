import type { SortDirection } from '@/src/types/files'

export type ChunkingStrategy = 'auto' | 'text' | 'recursive' | 'sentence' | 'token' | 'regex'

export type TagFieldType = 'text' | 'number' | 'date' | 'boolean'

export type ConnectorType = 'workspace_files' | 'github' | 'notion' | 'web_crawler'

export type DocumentProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed'

export type KnowledgeSortColumn =
  | 'name'
  | 'documents'
  | 'tokens'
  | 'created'
  | 'owner'
  | 'updated'

export type DocumentSortColumn =
  | 'filename'
  | 'fileSize'
  | 'tokenCount'
  | 'chunkCount'
  | 'uploadedAt'
  | 'enabled'

export type ChunkSortColumn = 'chunkIndex' | 'tokenCount' | 'enabled'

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
  fieldType: TagFieldType
}

export interface KnowledgeConnector {
  id: string
  type: ConnectorType
  name: string
  status: 'active' | 'syncing' | 'paused' | 'error'
  lastSyncedAt: string | null
  itemCount: number
  configSummary: string
}

export interface KnowledgeFolder {
  id: string
  name: string
  parentId: string | null
  userId: string
  createdAt: string
  updatedAt: string
}

export interface KnowledgeBaseData {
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
  documentCount: number
  totalTokens: number
}

export interface KnowledgeDocumentData {
  id: string
  knowledgeBaseId: string
  filename: string
  mimeType: string
  fileSize: number
  tokenCount: number
  chunkCount: number
  enabled: boolean
  processingStatus: DocumentProcessingStatus
  processingError: string | null
  uploadedAt: string
  updatedAt: string
  connectorId: string | null
  tags: Record<string, string>
}

export interface KnowledgeChunkData {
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

export interface KnowledgeListResponse {
  folders: KnowledgeFolder[]
  knowledgeBases: KnowledgeBaseData[]
  pinnedBaseIds: string[]
  pinnedFolderIds: string[]
}

export interface KnowledgeBaseDetailResponse {
  knowledgeBase: KnowledgeBaseData
  documents: KnowledgeDocumentData[]
}

export interface QueryMatchResult {
  chunkId: string
  documentId: string
  documentName: string
  chunkIndex: number
  content: string
  tokenCount: number
  score: number
  tags: Record<string, string>
}

export type KbSortState = {
  column: KnowledgeSortColumn
  direction: SortDirection
} | null
