import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Database,
  Download,
  FileText,
  FileX,
  Loader2,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react'
import {
  bulkDocumentChunks,
  bulkKnowledgeDocuments,
  deleteKnowledgeBases,
  fetchDocumentChunks,
  fetchKnowledgeBaseDetail,
  triggerKnowledgeBaseExport,
  updateDocumentChunk,
  updateKnowledgeBase,
  updateKnowledgeDocument,
} from '@/src/api/knowledge-client'
import { FindBar } from '@/src/components/files/FindBar'
import {
  type BreadcrumbItem,
  FILTER_SECTION_LABEL_CLASS,
  FilterSection,
  Resource,
  type ResourceAction,
  type ResourceColumn,
  type ResourceRow,
  type SortOption,
} from '@/src/components/files/ResourceShell'
import { ChunkEditorView } from '@/src/components/knowledge/ChunkEditorView'
import { KbActionBar } from '@/src/components/knowledge/KbActionBar'
import {
  ChunkContextMenu,
  DocumentContextMenu,
} from '@/src/components/knowledge/KnowledgeContextMenus'
import {
  DocumentsEmptyState,
  KnowledgeNoResults,
} from '@/src/components/knowledge/KnowledgeEmptyStates'
import {
  AddConnectorModal,
  AddDocumentsModal,
  BaseTagsModal,
  CONNECTOR_META,
  ConnectorsModal,
  DeleteKnowledgeBaseModal,
  DocumentTagsModal,
  RenameDocumentModal,
} from '@/src/components/knowledge/KnowledgeModals'
import { Badge } from '@/src/components/ui/Badge'
import { Chip, chipContentLabelClass } from '@/src/components/ui/Chip'
import { ChipConfirmModal, useToast } from '@/src/components/ui/OverlayPrimitives'
import type { SortDirection } from '@/src/types/files'
import type {
  ChunkSortColumn,
  DocumentSortColumn,
  KnowledgeBaseData,
  KnowledgeChunkData,
  KnowledgeDocumentData,
  KnowledgeFolder,
} from '@/src/types/knowledge'
import {
  breadcrumbFolderChain,
  cn,
  formatExactTime,
  formatFileSize,
  getDocumentIcon,
} from '@/src/utils/file-utils'

const DOCUMENTS_PER_PAGE = 50
const CHUNKS_PER_PAGE = 50

const DOCUMENT_COLUMNS: ResourceColumn[] = [
  { id: 'name', header: 'Name', widthMultiplier: 0.8 },
  { id: 'size', header: 'Size', widthMultiplier: 0.75 },
  { id: 'tokens', header: 'Tokens', widthMultiplier: 0.75 },
  { id: 'chunks', header: 'Chunks', widthMultiplier: 0.75 },
  { id: 'uploaded', header: 'Uploaded' },
  { id: 'status', header: 'Status' },
  { id: 'tags', header: 'Tags' },
]

const DOCUMENT_SORT_OPTIONS: SortOption<DocumentSortColumn>[] = [
  { id: 'filename', label: 'Name' },
  { id: 'fileSize', label: 'Size' },
  { id: 'tokenCount', label: 'Tokens' },
  { id: 'chunkCount', label: 'Chunks' },
  { id: 'uploadedAt', label: 'Uploaded' },
  { id: 'enabled', label: 'Status' },
]

const CHUNK_COLUMNS: ResourceColumn[] = [
  { id: 'content', header: 'Content' },
  { id: 'index', header: 'Index', widthMultiplier: 0.6 },
  { id: 'tokens', header: 'Tokens', widthMultiplier: 0.6 },
  { id: 'status', header: 'Status', widthMultiplier: 0.75 },
]

const CHUNK_SORT_OPTIONS: SortOption<ChunkSortColumn>[] = [
  { id: 'chunkIndex', label: 'Index' },
  { id: 'tokenCount', label: 'Tokens' },
  { id: 'enabled', label: 'Status' },
]

function formatTokenCount(count: number): string {
  if (count > 1000) return `${(count / 1000).toFixed(1)}k`
  return count.toLocaleString()
}

function formatMonthDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const ProcessingLoader = ({ className }: { className?: string }) => (
  <Loader2 className={cn(className, 'animate-spin')} />
)

function getDocumentStatusBadge(doc: KnowledgeDocumentData) {
  switch (doc.processingStatus) {
    case 'pending':
      return (
        <Badge variant='gray' size='sm'>
          Pending
        </Badge>
      )
    case 'processing':
      return (
        <Badge variant='purple' size='sm' icon={ProcessingLoader}>
          Processing
        </Badge>
      )
    case 'failed':
      return doc.processingError ? (
        <span title={doc.processingError} className='cursor-help'>
          <Badge variant='red' size='sm' icon={CircleAlert}>
            Failed
          </Badge>
        </span>
      ) : (
        <Badge variant='red' size='sm'>
          Failed
        </Badge>
      )
    case 'completed':
    default:
      return doc.enabled ? (
        <Badge variant='green' size='sm'>
          Enabled
        </Badge>
      ) : (
        <Badge variant='gray' size='sm'>
          Disabled
        </Badge>
      )
  }
}

export function KnowledgeBaseDetailView({
  baseId,
  folders,
  docId,
  chunkId,
  onNavigateRoot,
  onNavigateFolder,
  onNavigateBase,
  onNavigateDoc,
  onNavigateChunk,
  onBaseDeleted,
  onRefreshList,
}: {
  baseId: string
  folders: KnowledgeFolder[]
  docId: string | null
  chunkId: string | null
  onNavigateRoot: () => void
  onNavigateFolder: (folderId: string) => void
  onNavigateBase: (baseId: string) => void
  onNavigateDoc: (docId: string | null) => void
  onNavigateChunk: (docId: string, chunkId: string | null) => void
  onBaseDeleted: () => void
  onRefreshList: () => void
}) {
  const toast = useToast()

  const [base, setBase] = useState<KnowledgeBaseData | null>(null)
  const [documents, setDocuments] = useState<KnowledgeDocumentData[]>([])
  const [loadingBase, setLoadingBase] = useState(true)

  const [activeDoc, setActiveDoc] = useState<KnowledgeDocumentData | null>(null)
  const [chunks, setChunks] = useState<KnowledgeChunkData[]>([])
  const [loadingChunks, setLoadingChunks] = useState(false)

  // Inline create / edit chunk editor state
  const [isCreatingNewChunk, setIsCreatingNewChunk] = useState(false)
  const [chunkDirty, setChunkDirty] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveChunkRef = useRef<(() => Promise<void>) | null>(null)
  const discardChunkRef = useRef<(() => void) | null>(null)
  const pendingNavRef = useRef<(() => void) | null>(null)
  const [showUnsavedModal, setShowUnsavedModal] = useState(false)

  // Search, Filter, Sort, Pagination (Documents)
  const [docSearch, setDocSearch] = useState('')
  const [docStatusFilter, setDocStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all')
  const [docTagFilters, setDocTagFilters] = useState<Record<string, string[]>>({})
  const [docSortCol, setDocSortCol] = useState<DocumentSortColumn | null>(null)
  const [docSortDir, setDocSortDir] = useState<SortDirection>('desc')
  const [docPage, setDocPage] = useState(1)
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(new Set())

  // Search, Filter, Sort, Pagination (Chunks)
  const [chunkSearch, setChunkSearch] = useState('')
  const [chunkStatusFilter, setChunkStatusFilter] = useState<string[]>([])
  const [chunkSortCol, setChunkSortCol] = useState<ChunkSortColumn>('chunkIndex')
  const [chunkSortDir, setChunkSortDir] = useState<SortDirection>('asc')
  const [chunkPage, setChunkPage] = useState(1)
  const [selectedChunkIds, setSelectedChunkIds] = useState<Set<string>>(new Set())

  // Find bar (Cmd/Ctrl+F)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const findInputRef = useRef<HTMLInputElement>(null)

  // Inline rename (base or doc)
  const [renamingTarget, setRenamingTarget] = useState<{
    kind: 'base' | 'doc'
    id: string
  } | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)

  // Modals & context menus
  const [addDocsOpen, setAddDocsOpen] = useState(false)
  const [baseTagsOpen, setBaseTagsOpen] = useState(false)
  const [connectorsOpen, setConnectorsOpen] = useState(false)
  const [addConnectorOpen, setAddConnectorOpen] = useState(false)
  const [renameDocTarget, setRenameDocTarget] = useState<KnowledgeDocumentData | null>(null)
  const [editingDocTags, setEditingDocTags] = useState<KnowledgeDocumentData | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)

  const [docCtxMenu, setDocCtxMenu] = useState<{
    open: boolean
    x: number
    y: number
    docId: string | null
  }>({ open: false, x: 0, y: 0, docId: null })

  const [chunkCtxMenu, setChunkCtxMenu] = useState<{
    open: boolean
    x: number
    y: number
    chunkId: string | null
  }>({ open: false, x: 0, y: 0, chunkId: null })

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'base' | 'docs' | 'chunks'
    ids: string[]
    name: string
  } | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadBaseDetail = useCallback(async () => {
    setLoadingBase(true)
    try {
      const res = await fetchKnowledgeBaseDetail(baseId)
      setBase(res.knowledgeBase)
      setDocuments(res.documents)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load knowledge base')
      onNavigateRoot()
    } finally {
      setLoadingBase(false)
    }
  }, [baseId, onNavigateRoot, toast])

  useEffect(() => {
    void loadBaseDetail()
    setSelectedDocIds(new Set())
    setSelectedChunkIds(new Set())
    setDocSearch('')
    setChunkSearch('')
    setDocPage(1)
    setChunkPage(1)
    setIsCreatingNewChunk(false)
  }, [loadBaseDetail])

  const loadChunks = useCallback(async () => {
    if (!docId) {
      setActiveDoc(null)
      setChunks([])
      setIsCreatingNewChunk(false)
      return
    }
    setLoadingChunks(true)
    try {
      const res = await fetchDocumentChunks(baseId, docId)
      setActiveDoc(res.document)
      setChunks(res.chunks)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load chunks')
      onNavigateDoc(null)
    } finally {
      setLoadingChunks(false)
    }
  }, [baseId, docId, onNavigateDoc, toast])

  useEffect(() => {
    void loadChunks()
    setSelectedChunkIds(new Set())
    setChunkPage(1)
    setIsCreatingNewChunk(false)
  }, [loadChunks])

  const guardedNavigate = useCallback(
    (action: () => void) => {
      if ((chunkId || isCreatingNewChunk) && chunkDirty) {
        pendingNavRef.current = action
        setShowUnsavedModal(true)
        return
      }
      setIsCreatingNewChunk(false)
      setChunkDirty(false)
      setSaveStatus('idle')
      action()
    },
    [chunkId, isCreatingNewChunk, chunkDirty]
  )

  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const docById = useMemo(() => new Map(documents.map((d) => [d.id, d])), [documents])
  const chunkById = useMemo(() => new Map(chunks.map((c) => [c.id, c])), [chunks])

  const submitRename = useCallback(async () => {
    if (!renamingTarget || renameSaving) return
    const trimmed = renameValue.trim()
    if (!trimmed) {
      setRenamingTarget(null)
      return
    }
    setRenameSaving(true)
    try {
      if (renamingTarget.kind === 'base' && base) {
        const res = await updateKnowledgeBase(base.id, { name: trimmed })
        setBase(res.knowledgeBase)
        onRefreshList()
      } else if (renamingTarget.kind === 'doc') {
        const res = await updateKnowledgeDocument(baseId, renamingTarget.id, {
          filename: trimmed,
        })
        setDocuments((prev) =>
          prev.map((d) => (d.id === res.document.id ? res.document : d))
        )
        if (activeDoc?.id === res.document.id) setActiveDoc(res.document)
      }
      setRenamingTarget(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rename failed')
    } finally {
      setRenameSaving(false)
    }
  }, [renamingTarget, renameSaving, renameValue, base, baseId, activeDoc, onRefreshList, toast])

  // Filtered & sorted documents
  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase()
    const list = documents.filter((doc) => {
      if (q && !doc.filename.toLowerCase().includes(q)) return false
      if (docStatusFilter === 'enabled' && !doc.enabled) return false
      if (docStatusFilter === 'disabled' && doc.enabled) return false
      for (const [slot, vals] of Object.entries(docTagFilters)) {
        if (vals.length > 0 && !vals.includes(doc.tags[slot] || '')) return false
      }
      return true
    })

    const col = docSortCol || 'uploadedAt'
    const dirMul = docSortDir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      if (col === 'filename') return a.filename.localeCompare(b.filename) * dirMul
      if (col === 'fileSize') return (a.fileSize - b.fileSize) * dirMul
      if (col === 'tokenCount') return (a.tokenCount - b.tokenCount) * dirMul
      if (col === 'chunkCount') return (a.chunkCount - b.chunkCount) * dirMul
      if (col === 'enabled') return (Number(a.enabled) - Number(b.enabled)) * dirMul
      return (new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime()) * dirMul
    })
  }, [documents, docSearch, docStatusFilter, docTagFilters, docSortCol, docSortDir])

  const docTotalPages = Math.max(1, Math.ceil(filteredDocs.length / DOCUMENTS_PER_PAGE))
  const safeDocPage = Math.min(docPage, docTotalPages)
  const paginatedDocs = useMemo(() => {
    const start = (safeDocPage - 1) * DOCUMENTS_PER_PAGE
    return filteredDocs.slice(start, start + DOCUMENTS_PER_PAGE)
  }, [filteredDocs, safeDocPage])

  // Filtered & sorted chunks
  const filteredChunks = useMemo(() => {
    const q = chunkSearch.trim().toLowerCase()
    const list = chunks.filter((c) => {
      if (q && !c.content.toLowerCase().includes(q)) return false
      if (chunkStatusFilter.length > 0) {
        const statusKey = c.enabled ? 'enabled' : 'disabled'
        if (!chunkStatusFilter.includes(statusKey)) return false
      }
      return true
    })

    const dirMul = chunkSortDir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      if (chunkSortCol === 'tokenCount') return (a.tokenCount - b.tokenCount) * dirMul
      if (chunkSortCol === 'enabled') return (Number(a.enabled) - Number(b.enabled)) * dirMul
      return (a.chunkIndex - b.chunkIndex) * dirMul
    })
  }, [chunks, chunkSearch, chunkStatusFilter, chunkSortCol, chunkSortDir])

  const chunkTotalPages = Math.max(1, Math.ceil(filteredChunks.length / CHUNKS_PER_PAGE))
  const safeChunkPage = Math.min(chunkPage, chunkTotalPages)
  const paginatedChunks = useMemo(() => {
    const start = (safeChunkPage - 1) * CHUNKS_PER_PAGE
    return filteredChunks.slice(start, start + CHUNKS_PER_PAGE)
  }, [filteredChunks, safeChunkPage])

  const isInChunkEditor = Boolean(chunkId || isCreatingNewChunk)
  const activeChunk = chunkId ? chunkById.get(chunkId) ?? null : null
  const currentChunkPos = chunkId ? filteredChunks.findIndex((c) => c.id === chunkId) : -1
  const canNavigatePrev = currentChunkPos > 0
  const canNavigateNext = currentChunkPos >= 0 && currentChunkPos < filteredChunks.length - 1

  // Find Bar support
  const findMatchIds = useMemo(() => {
    const q = findQuery.trim().toLowerCase()
    if (!findOpen || !q) return [] as string[]
    if (docId) {
      return paginatedChunks
        .filter((c) => c.content.toLowerCase().includes(q))
        .map((c) => c.id)
    }
    return paginatedDocs
      .filter((d) => d.filename.toLowerCase().includes(q))
      .map((d) => d.id)
  }, [findOpen, findQuery, docId, paginatedChunks, paginatedDocs])

  useEffect(() => {
    if (isInChunkEditor) return
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFindOpen(true)
        setTimeout(() => findInputRef.current?.focus(), 0)
      } else if (e.key === 'Escape' && findOpen) {
        setFindOpen(false)
        setFindQuery('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isInChunkEditor, findOpen])

  // Breadcrumbs (exact Sim Studio wording: Knowledge bases / ... / Base / Document / Chunk #N | New Chunk)
  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    if (!base) {
      return [
        { label: 'Knowledge bases', icon: Database, onClick: () => guardedNavigate(onNavigateRoot) },
        { label: '…' },
      ]
    }
    const folderChain = breadcrumbFolderChain(base.folderId, folderById)
    const baseCrumb: BreadcrumbItem = {
      label: base.name,
      editing:
        renamingTarget?.kind === 'base' && renamingTarget.id === base.id
          ? {
              isEditing: true,
              value: renameValue,
              onChange: setRenameValue,
              onSubmit: () => void submitRename(),
              onCancel: () => setRenamingTarget(null),
              disabled: renameSaving,
            }
          : undefined,
      onClick: docId ? () => guardedNavigate(() => onNavigateBase(base.id)) : undefined,
      dropdownItems: !docId
        ? [
            {
              label: 'Rename',
              icon: Pencil,
              onClick: () => {
                setRenamingTarget({ kind: 'base', id: base.id })
                setRenameValue(base.name)
              },
            },
            {
              label: 'Tags',
              icon: Tag,
              onClick: () => setBaseTagsOpen(true),
            },
            {
              label: 'Delete',
              icon: Trash2,
              onClick: () =>
                setDeleteTarget({
                  kind: 'base',
                  ids: [base.id],
                  name: base.name,
                }),
            },
          ]
        : undefined,
    }

    const items: BreadcrumbItem[] = [
      { label: 'Knowledge bases', icon: Database, onClick: () => guardedNavigate(onNavigateRoot) },
      ...folderChain.map((f) => ({
        label: f.name,
        onClick: () => guardedNavigate(() => onNavigateFolder(f.id)),
      })),
      baseCrumb,
    ]

    if (docId) {
      const docName = activeDoc?.filename || docById.get(docId)?.filename || '…'
      const currentDoc = activeDoc || docById.get(docId)
      items.push({
        label: docName,
        onClick: isInChunkEditor
          ? () => guardedNavigate(() => onNavigateChunk(docId, null))
          : undefined,
        editing:
          renamingTarget?.kind === 'doc' && renamingTarget.id === docId
            ? {
                isEditing: true,
                value: renameValue,
                onChange: setRenameValue,
                onSubmit: () => void submitRename(),
                onCancel: () => setRenamingTarget(null),
                disabled: renameSaving,
              }
            : undefined,
        dropdownItems:
          !isInChunkEditor && currentDoc
            ? [
                {
                  label: 'Rename',
                  icon: Pencil,
                  onClick: () => {
                    setRenamingTarget({ kind: 'doc', id: currentDoc.id })
                    setRenameValue(currentDoc.filename)
                  },
                },
                {
                  label: 'Tags',
                  icon: Tag,
                  onClick: () => setEditingDocTags(currentDoc),
                },
                {
                  label: 'Delete',
                  icon: Trash2,
                  onClick: () =>
                    setDeleteTarget({
                      kind: 'docs',
                      ids: [currentDoc.id],
                      name: currentDoc.filename,
                    }),
                },
              ]
            : undefined,
      })
    }

    if (docId && isCreatingNewChunk) {
      items.push({
        label: 'New Chunk',
        terminal: true,
      })
    } else if (docId && chunkId) {
      const ch = chunkById.get(chunkId)
      items.push({
        label: ch ? `Chunk #${ch.chunkIndex}` : 'Loading chunk…',
        terminal: true,
      })
    }

    return items
  }, [
    base,
    folderById,
    docId,
    chunkId,
    isCreatingNewChunk,
    isInChunkEditor,
    activeDoc,
    docById,
    chunkById,
    renamingTarget,
    renameValue,
    renameSaving,
    submitRename,
    guardedNavigate,
    onNavigateRoot,
    onNavigateFolder,
    onNavigateBase,
    onNavigateChunk,
  ])

  const isConnectorDoc = Boolean(activeDoc?.connectorId)

  const headerActions = useMemo<ResourceAction[]>(() => {
    if (!base) return []

    // Create chunk mode
    if (docId && isCreatingNewChunk) {
      return [
        {
          id: 'save',
          text:
            saveStatus === 'saving'
              ? 'Creating...'
              : saveStatus === 'saved'
                ? 'Created'
                : 'Create Chunk',
          variant: 'primary',
          onSelect: () => {
            void saveChunkRef.current?.()
          },
          disabled: !chunkDirty || saveStatus === 'saving',
        },
      ]
    }

    // Edit chunk mode
    if (docId && chunkId) {
      const saveLabel =
        saveStatus === 'saving'
          ? 'Saving...'
          : saveStatus === 'saved'
            ? 'Saved'
            : saveStatus === 'error'
              ? 'Error'
              : 'Save'
      return [
        {
          id: 'prev',
          icon: ChevronUp,
          text: 'Previous chunk',
          onSelect: () => {
            if (!canNavigatePrev) return
            const prevChunk = filteredChunks[currentChunkPos - 1]
            if (prevChunk) guardedNavigate(() => onNavigateChunk(docId, prevChunk.id))
          },
          disabled: !canNavigatePrev,
        },
        {
          id: 'next',
          icon: ChevronDown,
          text: 'Next chunk',
          onSelect: () => {
            if (!canNavigateNext) return
            const nextChunk = filteredChunks[currentChunkPos + 1]
            if (nextChunk) guardedNavigate(() => onNavigateChunk(docId, nextChunk.id))
          },
          disabled: !canNavigateNext,
        },
        {
          id: 'save',
          text: saveLabel,
          variant: 'primary',
          onSelect: () => {
            void saveChunkRef.current?.()
          },
          disabled: isConnectorDoc || !chunkDirty || saveStatus === 'saving',
        },
      ]
    }

    // Document chunk list
    if (docId) {
      return [
        {
          text: 'New chunk',
          icon: Plus,
          variant: 'primary',
          disabled: isConnectorDoc || activeDoc?.processingStatus === 'failed',
          onSelect: () => setIsCreatingNewChunk(true),
        },
      ]
    }

    // Base documents list
    return [
      {
        text: 'Export',
        icon: Download,
        onSelect: () => triggerKnowledgeBaseExport(base.id, base.name),
      },
      {
        text: 'New connector',
        icon: Plus,
        onSelect: () => setAddConnectorOpen(true),
      },
      {
        text: 'New documents',
        icon: Plus,
        variant: 'primary',
        onSelect: () => setAddDocsOpen(true),
      },
    ]
  }, [
    base,
    docId,
    chunkId,
    isCreatingNewChunk,
    saveStatus,
    chunkDirty,
    canNavigatePrev,
    canNavigateNext,
    filteredChunks,
    currentChunkPos,
    guardedNavigate,
    onNavigateChunk,
    isConnectorDoc,
    activeDoc?.processingStatus,
  ])

  const connectorAside = useMemo(() => {
    if (!base || docId || base.connectors.length === 0) return null
    return (
      <>
        {base.connectors.map((connector) => {
          const meta = CONNECTOR_META[connector.type]
          const ConnectorIcon = meta?.icon || Database
          const isSyncing = connector.status === 'syncing'
          return (
            <Chip
              key={connector.id}
              onClick={() => setConnectorsOpen(true)}
              className='max-w-[180px]'
              leftAdornment={
                <span className='relative flex size-[14px] shrink-0 items-center justify-center'>
                  {isSyncing ? (
                    <Loader2 className='size-[14px] animate-spin' />
                  ) : (
                    <ConnectorIcon className='size-[14px]' />
                  )}
                  {connector.status !== 'active' && !isSyncing && (
                    <span
                      className={cn(
                        '-right-0.5 -top-0.5 absolute size-1.5 rounded-xs border border-[var(--surface-2)]',
                        connector.status === 'error'
                          ? 'bg-[var(--text-error)]'
                          : connector.status === 'paused'
                            ? 'bg-[var(--caution)]'
                            : 'bg-[var(--text-muted)]'
                      )}
                    />
                  )}
                </span>
              }
            >
              {connector.name}
            </Chip>
          )
        })}
      </>
    )
  }, [base, docId])

  const docRows: ResourceRow[] = useMemo(() => {
    const matchSet = new Set(findMatchIds)
    const tagDefBySlot = new Map((base?.tagDefinitions || []).map((t) => [t.slot, t]))
    return paginatedDocs.map((doc) => {
      const Icon = getDocumentIcon(doc.mimeType, doc.filename)
      const isEditing = renamingTarget?.kind === 'doc' && renamingTarget.id === doc.id
      const tagEntries = Object.entries(doc.tags).filter(([, val]) => Boolean(val))
      const tagTitle = tagEntries
        .map(([slot, val]) => `${tagDefBySlot.get(slot)?.displayName || slot}: ${val}`)
        .join('\n')
      return {
        id: doc.id,
        cells: {
          name: {
            icon: <Icon />,
            label: doc.filename,
            highlight: matchSet.has(doc.id) ? findQuery : undefined,
            editing: isEditing
              ? {
                  value: renameValue,
                  onChange: setRenameValue,
                  onSubmit: () => void submitRename(),
                  onCancel: () => setRenamingTarget(null),
                  disabled: renameSaving,
                }
              : undefined,
          },
          size: { label: formatFileSize(doc.fileSize) },
          tokens: {
            label:
              doc.processingStatus === 'completed'
                ? formatTokenCount(doc.tokenCount)
                : null,
          },
          chunks: {
            label:
              doc.processingStatus === 'completed'
                ? doc.chunkCount.toLocaleString()
                : null,
          },
          uploaded: {
            content: (
              <span
                title={formatExactTime(doc.uploadedAt)}
                className='text-[var(--text-secondary)] text-sm'
              >
                {formatMonthDay(doc.uploadedAt)}
              </span>
            ),
          },
          status: {
            content: getDocumentStatusBadge(doc),
          },
          tags:
            tagEntries.length === 0
              ? { label: null }
              : {
                  content: (
                    <span
                      title={tagTitle}
                      className='block max-w-full truncate text-[var(--text-secondary)] text-caption'
                    >
                      {tagEntries.map(([, val]) => val).join(', ')}
                    </span>
                  ),
                },
        },
      }
    })
  }, [
    paginatedDocs,
    findMatchIds,
    findQuery,
    base?.tagDefinitions,
    renamingTarget,
    renameValue,
    renameSaving,
    submitRename,
  ])

  const chunkRows: ResourceRow[] = useMemo(() => {
    const matchSet = new Set(findMatchIds)
    return paginatedChunks.map((chunk) => ({
      id: chunk.id,
      cells: {
        content: {
          label: chunk.content.replace(/\s+/g, ' ').trim(),
          highlight:
            chunkSearch.trim() || (matchSet.has(chunk.id) ? findQuery : undefined),
        },
        index: {
          content: (
            <span className={cn('font-mono', chipContentLabelClass)}>
              {chunk.chunkIndex}
            </span>
          ),
        },
        tokens: {
          label: formatTokenCount(chunk.tokenCount),
        },
        status: {
          content: (
            <Badge variant={chunk.enabled ? 'green' : 'gray'} size='sm'>
              {chunk.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
          ),
        },
      },
    }))
  }, [paginatedChunks, findMatchIds, findQuery, chunkSearch])

  const handleBulkDocs = async (op: 'enable' | 'disable') => {
    if (selectedDocIds.size === 0 || bulkBusy) return
    setBulkBusy(true)
    try {
      await bulkKnowledgeDocuments(baseId, {
        operation: op,
        documentIds: Array.from(selectedDocIds),
      })
      setSelectedDocIds(new Set())
      await loadBaseDetail()
      onRefreshList()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk action failed')
    } finally {
      setBulkBusy(false)
    }
  }

  const handleBulkChunks = async (op: 'enable' | 'disable') => {
    if (!docId || selectedChunkIds.size === 0 || bulkBusy) return
    setBulkBusy(true)
    try {
      await bulkDocumentChunks(baseId, docId, {
        operation: op,
        chunkIds: Array.from(selectedChunkIds),
      })
      setSelectedChunkIds(new Set())
      await loadChunks()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk action failed')
    } finally {
      setBulkBusy(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      if (deleteTarget.kind === 'base') {
        await deleteKnowledgeBases({ baseIds: deleteTarget.ids, folderIds: [] })
        setDeleteTarget(null)
        onBaseDeleted()
      } else if (deleteTarget.kind === 'docs') {
        await bulkKnowledgeDocuments(baseId, {
          operation: 'delete',
          documentIds: deleteTarget.ids,
        })
        setDeleteTarget(null)
        setSelectedDocIds(new Set())
        await loadBaseDetail()
        onRefreshList()
        if (docId && deleteTarget.ids.includes(docId)) {
          onNavigateDoc(null)
        }
      } else if (deleteTarget.kind === 'chunks' && docId) {
        await bulkDocumentChunks(baseId, docId, {
          operation: 'delete',
          chunkIds: deleteTarget.ids,
        })
        setDeleteTarget(null)
        setSelectedChunkIds(new Set())
        await loadChunks()
        await loadBaseDetail()
        onRefreshList()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  const docTagFilterSections = useMemo(() => {
    if (!base) return []
    return base.tagDefinitions
      .map((def) => {
        const values = Array.from(
          new Set(documents.map((d) => d.tags[def.slot]).filter(Boolean))
        ).sort()
        return { def, values }
      })
      .filter((s) => s.values.length > 0)
  }, [base, documents])

  const docFilterTags = useMemo(() => {
    const tags: Array<{ label: string; onRemove: () => void }> = []
    if (docStatusFilter !== 'all') {
      tags.push({
        label: `Status: ${docStatusFilter === 'enabled' ? 'Enabled' : 'Disabled'}`,
        onRemove: () => setDocStatusFilter('all'),
      })
    }
    for (const [slot, vals] of Object.entries(docTagFilters)) {
      if (vals.length === 0) continue
      const name = base?.tagDefinitions.find((t) => t.slot === slot)?.displayName || slot
      tags.push({
        label: `${name}: ${vals.length === 1 ? vals[0] : vals.length}`,
        onRemove: () =>
          setDocTagFilters((prev) => {
            const next = { ...prev }
            delete next[slot]
            return next
          }),
      })
    }
    return tags
  }, [docStatusFilter, docTagFilters, base?.tagDefinitions])

  // Selection enabled/disabled counts for KbActionBar & ContextMenus
  const selectedDocsList = useMemo(
    () => documents.filter((d) => selectedDocIds.has(d.id)),
    [documents, selectedDocIds]
  )
  const docEnabledCount = selectedDocsList.filter((d) => d.enabled).length
  const docDisabledCount = selectedDocsList.filter((d) => !d.enabled).length

  const selectedChunksList = useMemo(
    () => chunks.filter((c) => selectedChunkIds.has(c.id)),
    [chunks, selectedChunkIds]
  )
  const chunkEnabledCount = selectedChunksList.filter((c) => c.enabled).length
  const chunkDisabledCount = selectedChunksList.filter((c) => !c.enabled).length

  const ctxDoc = docCtxMenu.docId ? docById.get(docCtxMenu.docId) ?? null : null
  const ctxChunk = chunkCtxMenu.chunkId ? chunkById.get(chunkCtxMenu.chunkId) ?? null : null

  return (
    <>
      <Resource
        onContextMenu={(e) => {
          if (isInChunkEditor || !base) return
          const target = e.target as HTMLElement
          if (
            target.closest('[data-resource-row]') ||
            target.closest('button, input, a, [role="button"]')
          ) {
            return
          }
          e.preventDefault()
          if (docId) {
            setChunkCtxMenu({ open: true, x: e.clientX, y: e.clientY, chunkId: null })
          } else {
            setDocCtxMenu({ open: true, x: e.clientX, y: e.clientY, docId: null })
          }
        }}
      >
        <Resource.Header
          icon={docId ? FileText : Database}
          breadcrumbs={breadcrumbs}
          actions={headerActions}
        />

        {loadingBase || !base ? (
          <div className='flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]'>
            Loading knowledge base…
          </div>
        ) : docId && isCreatingNewChunk ? (
          <ChunkEditorView
            key='new-chunk'
            mode='create'
            baseId={base.id}
            documentId={docId}
            canEdit
            maxChunkSize={base.chunkingConfig.maxChunkSize}
            onDirtyChange={setChunkDirty}
            onSaveStatusChange={setSaveStatus}
            saveRef={saveChunkRef}
            onCreated={(created) => {
              setIsCreatingNewChunk(false)
              setChunkDirty(false)
              setSaveStatus('idle')
              void loadChunks()
              void loadBaseDetail()
              onRefreshList()
              onNavigateChunk(docId, created.id)
            }}
          />
        ) : docId && chunkId ? (
          loadingChunks || !activeChunk ? (
            <div className='flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]'>
              Loading chunk…
            </div>
          ) : (
            <ChunkEditorView
              key={activeChunk.id}
              mode='edit'
              baseId={base.id}
              documentId={docId}
              chunk={activeChunk}
              canEdit
              isConnectorDocument={isConnectorDoc}
              maxChunkSize={base.chunkingConfig.maxChunkSize}
              onChunkUpdated={(updated) => {
                setChunks((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
                void loadBaseDetail()
                onRefreshList()
              }}
              onDirtyChange={setChunkDirty}
              onSaveStatusChange={setSaveStatus}
              saveRef={saveChunkRef}
              discardRef={discardChunkRef}
            />
          )
        ) : docId ? (
          <>
            <Resource.Options<ChunkSortColumn>
              search={{
                value: chunkSearch,
                onChange: (v) => {
                  setChunkSearch(v)
                  setChunkPage(1)
                },
                onClearAll: () => {
                  setChunkSearch('')
                  setChunkPage(1)
                },
                placeholder: 'Search chunk text...',
              }}
              filterTags={chunkStatusFilter.map((value) => ({
                label: `Status: ${value === 'enabled' ? 'Enabled' : 'Disabled'}`,
                onRemove: () =>
                  setChunkStatusFilter((prev) => prev.filter((x) => x !== value)),
              }))}
              filterActive={chunkStatusFilter.length > 0}
              filterContent={
                <div className='flex w-[220px] flex-col gap-2 p-2.5'>
                  <FilterSection
                    title='Status'
                    options={[
                      { value: 'enabled', label: 'Enabled' },
                      { value: 'disabled', label: 'Disabled' },
                    ]}
                    selected={chunkStatusFilter}
                    onToggle={(val) => {
                      setChunkStatusFilter((prev) =>
                        prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
                      )
                      setChunkPage(1)
                    }}
                  />
                  {chunkStatusFilter.length > 0 && (
                    <button
                      type='button'
                      onClick={() => {
                        setChunkStatusFilter([])
                        setChunkPage(1)
                      }}
                      className='flex h-[30px] w-full items-center justify-center rounded-md text-[var(--text-secondary)] text-caption transition-colors hover:bg-[var(--surface-active)]'
                    >
                      Clear all filters
                    </button>
                  )}
                </div>
              }
              sort={{
                options: CHUNK_SORT_OPTIONS,
                active: { column: chunkSortCol, direction: chunkSortDir },
                onSort: (col, dir) => {
                  setChunkSortCol(col)
                  setChunkSortDir(dir)
                  setChunkPage(1)
                },
                onClear: () => {
                  setChunkSortCol('chunkIndex')
                  setChunkSortDir('asc')
                  setChunkPage(1)
                },
              }}
            />

            <Resource.Table
              columns={CHUNK_COLUMNS}
              rows={chunkRows}
              selectable={{
                selectedIds: selectedChunkIds,
                onSelectRow: (id, checked) =>
                  setSelectedChunkIds((prev) => {
                    const next = new Set(prev)
                    if (checked) next.add(id)
                    else next.delete(id)
                    return next
                  }),
                onSelectAll: (checked) =>
                  setSelectedChunkIds(
                    checked ? new Set(paginatedChunks.map((c) => c.id)) : new Set()
                  ),
                isAllSelected:
                  paginatedChunks.length > 0 &&
                  paginatedChunks.every((c) => selectedChunkIds.has(c.id)),
              }}
              onRowClick={(id) => onNavigateChunk(docId, id)}
              onRowContextMenu={(e, id) => {
                if (!selectedChunkIds.has(id)) setSelectedChunkIds(new Set([id]))
                setChunkCtxMenu({ open: true, x: e.clientX, y: e.clientY, chunkId: id })
              }}
              pagination={
                chunkTotalPages > 1
                  ? {
                      currentPage: safeChunkPage,
                      totalPages: chunkTotalPages,
                      onPageChange: setChunkPage,
                    }
                  : undefined
              }
              emptyState={
                loadingChunks ? (
                  <span className='text-sm text-[var(--text-muted)]'>Loading chunks…</span>
                ) : chunkSearch || chunkStatusFilter.length > 0 ? (
                  <KnowledgeNoResults
                    label='chunks'
                    search={chunkSearch}
                    filterCount={chunkStatusFilter.length}
                    onClear={() => {
                      setChunkSearch('')
                      setChunkStatusFilter([])
                    }}
                  />
                ) : (
                  <div className='flex flex-col items-center gap-3 text-center'>
                    <FileX className='size-[24px] text-[var(--text-icon)]' />
                    <p className='text-[var(--text-primary)] text-sm font-medium'>
                      No chunks yet
                    </p>
                    <Chip
                      variant='primary'
                      leftIcon={Plus}
                      onClick={() => setIsCreatingNewChunk(true)}
                    >
                      New chunk
                    </Chip>
                  </div>
                )
              }
              overlay={
                <>
                  {findOpen && (
                    <FindBar
                      ariaLabel='Find in chunks'
                      query={findQuery}
                      onQueryChange={(q) => {
                        setFindQuery(q)
                        setFindIndex(0)
                      }}
                      onNext={() =>
                        findMatchIds.length > 0 &&
                        setFindIndex((i) => (i + 1) % findMatchIds.length)
                      }
                      onPrev={() =>
                        findMatchIds.length > 0 &&
                        setFindIndex(
                          (i) => (i - 1 + findMatchIds.length) % findMatchIds.length
                        )
                      }
                      onClose={() => {
                        setFindOpen(false)
                        setFindQuery('')
                      }}
                      count={findMatchIds.length}
                      currentIndex={findIndex}
                      inputRef={findInputRef}
                    />
                  )}
                  <KbActionBar
                    className={
                      chunkTotalPages > 1
                        ? 'bottom-[max(72px,env(safe-area-inset-bottom))]'
                        : undefined
                    }
                    selectedCount={selectedChunkIds.size}
                    enabledCount={chunkEnabledCount}
                    disabledCount={chunkDisabledCount}
                    onEnable={
                      !isConnectorDoc ? () => void handleBulkChunks('enable') : undefined
                    }
                    onDisable={
                      !isConnectorDoc ? () => void handleBulkChunks('disable') : undefined
                    }
                    onDelete={
                      !isConnectorDoc
                        ? () =>
                            setDeleteTarget({
                              kind: 'chunks',
                              ids: Array.from(selectedChunkIds),
                              name: `${selectedChunkIds.size} chunk${selectedChunkIds.size === 1 ? '' : 's'}`,
                            })
                        : undefined
                    }
                    isLoading={bulkBusy || deleting}
                  />
                </>
              }
            />
          </>
        ) : (
          <>
            <Resource.Options<DocumentSortColumn>
              search={{
                value: docSearch,
                onChange: (v) => {
                  setDocSearch(v)
                  setDocPage(1)
                },
                onClearAll: () => {
                  setDocSearch('')
                  setDocPage(1)
                },
                placeholder: 'Search documents...',
              }}
              aside={connectorAside}
              filterTags={docFilterTags}
              filterActive={docFilterTags.length > 0}
              filterContent={
                <div className='flex w-max min-w-[280px] max-w-[420px] flex-col p-3'>
                  <div className='flex flex-col gap-2'>
                    <div className='flex items-center justify-between'>
                      <span className={FILTER_SECTION_LABEL_CLASS}>Status</span>
                      {docStatusFilter !== 'all' && (
                        <Chip onClick={() => setDocStatusFilter('all')}>Clear</Chip>
                      )}
                    </div>
                    <select
                      value={docStatusFilter}
                      onChange={(e) => {
                        setDocStatusFilter(e.target.value as typeof docStatusFilter)
                        setDocPage(1)
                      }}
                      className='h-8 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-2.5 text-[var(--text-primary)] text-xs outline-hidden focus:border-[var(--brand-secondary)]'
                    >
                      <option value='all'>All</option>
                      <option value='enabled'>Enabled</option>
                      <option value='disabled'>Disabled</option>
                    </select>
                  </div>

                  {docTagFilterSections.length > 0 && (
                    <div className='mt-3 flex flex-col gap-2 border-[var(--border-1)] border-t pt-3'>
                      {docTagFilterSections.map(({ def, values }) => (
                        <FilterSection
                          key={def.id}
                          title={def.displayName}
                          options={values.map((v) => ({ value: v, label: v }))}
                          selected={docTagFilters[def.slot] || []}
                          onToggle={(val) => {
                            setDocTagFilters((prev) => {
                              const cur = prev[def.slot] || []
                              const nextVals = cur.includes(val)
                                ? cur.filter((x) => x !== val)
                                : [...cur, val]
                              return { ...prev, [def.slot]: nextVals }
                            })
                            setDocPage(1)
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              }
              sort={{
                options: DOCUMENT_SORT_OPTIONS,
                active: docSortCol
                  ? { column: docSortCol, direction: docSortDir }
                  : null,
                onSort: (col, dir) => {
                  setDocSortCol(col)
                  setDocSortDir(dir)
                  setDocPage(1)
                },
                onClear: () => {
                  setDocSortCol(null)
                  setDocPage(1)
                },
              }}
            />

            <Resource.Table
              columns={DOCUMENT_COLUMNS}
              rows={docRows}
              selectable={{
                selectedIds: selectedDocIds,
                onSelectRow: (id, checked) =>
                  setSelectedDocIds((prev) => {
                    const next = new Set(prev)
                    if (checked) next.add(id)
                    else next.delete(id)
                    return next
                  }),
                onSelectAll: (checked) =>
                  setSelectedDocIds(
                    checked ? new Set(paginatedDocs.map((d) => d.id)) : new Set()
                  ),
                isAllSelected:
                  paginatedDocs.length > 0 &&
                  paginatedDocs.every((d) => selectedDocIds.has(d.id)),
              }}
              onRowClick={(id) => {
                if (renamingTarget?.id === id) return
                const clickedDoc = docById.get(id)
                if (clickedDoc && clickedDoc.processingStatus !== 'completed') return
                onNavigateDoc(id)
              }}
              onRowContextMenu={(e, id) => {
                if (!selectedDocIds.has(id)) setSelectedDocIds(new Set([id]))
                setDocCtxMenu({ open: true, x: e.clientX, y: e.clientY, docId: id })
              }}
              pagination={
                docTotalPages > 1
                  ? {
                      currentPage: safeDocPage,
                      totalPages: docTotalPages,
                      onPageChange: setDocPage,
                    }
                  : undefined
              }
              emptyState={
                docSearch || docFilterTags.length > 0 ? (
                  <KnowledgeNoResults
                    label='documents'
                    search={docSearch}
                    filterCount={docFilterTags.length}
                    onClear={() => {
                      setDocSearch('')
                      setDocStatusFilter('all')
                      setDocTagFilters({})
                    }}
                  />
                ) : (
                  <DocumentsEmptyState onAddDocuments={() => setAddDocsOpen(true)} />
                )
              }
              overlay={
                <>
                  {findOpen && (
                    <FindBar
                      ariaLabel='Find in documents'
                      query={findQuery}
                      onQueryChange={(q) => {
                        setFindQuery(q)
                        setFindIndex(0)
                      }}
                      onNext={() =>
                        findMatchIds.length > 0 &&
                        setFindIndex((i) => (i + 1) % findMatchIds.length)
                      }
                      onPrev={() =>
                        findMatchIds.length > 0 &&
                        setFindIndex(
                          (i) => (i - 1 + findMatchIds.length) % findMatchIds.length
                        )
                      }
                      onClose={() => {
                        setFindOpen(false)
                        setFindQuery('')
                      }}
                      count={findMatchIds.length}
                      currentIndex={findIndex}
                      inputRef={findInputRef}
                    />
                  )}
                  <KbActionBar
                    className={
                      docTotalPages > 1
                        ? 'bottom-[max(72px,env(safe-area-inset-bottom))]'
                        : undefined
                    }
                    selectedCount={selectedDocIds.size}
                    enabledCount={docEnabledCount}
                    disabledCount={docDisabledCount}
                    onEnable={() => void handleBulkDocs('enable')}
                    onDisable={() => void handleBulkDocs('disable')}
                    onDelete={() =>
                      setDeleteTarget({
                        kind: 'docs',
                        ids: Array.from(selectedDocIds),
                        name:
                          selectedDocIds.size === 1
                            ? docById.get(Array.from(selectedDocIds)[0])?.filename ||
                              '1 document'
                            : `${selectedDocIds.size} documents`,
                      })
                    }
                    isLoading={bulkBusy || deleting}
                  />
                </>
              }
            />
          </>
        )}
      </Resource>

      {/* Context Menus */}
      <DocumentContextMenu
        isOpen={docCtxMenu.open}
        position={{ x: docCtxMenu.x, y: docCtxMenu.y }}
        onClose={() => setDocCtxMenu((s) => ({ ...s, open: false }))}
        hasDocument={ctxDoc !== null}
        enabled={ctxDoc?.enabled ?? true}
        isFailed={ctxDoc?.processingStatus === 'failed'}
        selectedCount={selectedDocIds.size}
        enabledCount={docEnabledCount}
        disabledCount={docDisabledCount}
        onOpenInNewTab={
          ctxDoc
            ? () => {
                setDocCtxMenu((s) => ({ ...s, open: false }))
                onNavigateDoc(ctxDoc.id)
              }
            : undefined
        }
        onRename={
          ctxDoc
            ? () => {
                setDocCtxMenu((s) => ({ ...s, open: false }))
                setRenameDocTarget(ctxDoc)
              }
            : undefined
        }
        onEditTags={
          ctxDoc
            ? () => {
                setDocCtxMenu((s) => ({ ...s, open: false }))
                setEditingDocTags(ctxDoc)
              }
            : undefined
        }
        onToggleEnabled={
          ctxDoc
            ? () => {
                setDocCtxMenu((s) => ({ ...s, open: false }))
                if (selectedDocIds.size > 1) {
                  void handleBulkDocs(docDisabledCount > 0 ? 'enable' : 'disable')
                } else {
                  void updateKnowledgeDocument(baseId, ctxDoc.id, {
                    enabled: !ctxDoc.enabled,
                  }).then(() => void loadBaseDetail())
                }
              }
            : undefined
        }
        onRetry={
          ctxDoc
            ? () => {
                setDocCtxMenu((s) => ({ ...s, open: false }))
                void updateKnowledgeDocument(baseId, ctxDoc.id, {
                  retryProcessing: true,
                }).then(() => void loadBaseDetail())
              }
            : undefined
        }
        onDelete={
          ctxDoc
            ? () => {
                setDocCtxMenu((s) => ({ ...s, open: false }))
                const ids =
                  selectedDocIds.size > 1 ? Array.from(selectedDocIds) : [ctxDoc.id]
                setDeleteTarget({
                  kind: 'docs',
                  ids,
                  name: ids.length === 1 ? ctxDoc.filename : `${ids.length} documents`,
                })
              }
            : undefined
        }
        onAddDocument={() => {
          setDocCtxMenu((s) => ({ ...s, open: false }))
          setAddDocsOpen(true)
        }}
      />

      {docId && (
        <ChunkContextMenu
          isOpen={chunkCtxMenu.open}
          position={{ x: chunkCtxMenu.x, y: chunkCtxMenu.y }}
          onClose={() => setChunkCtxMenu((s) => ({ ...s, open: false }))}
          hasChunk={ctxChunk !== null}
          enabled={ctxChunk?.enabled ?? true}
          isConnectorDocument={isConnectorDoc}
          selectedCount={selectedChunkIds.size}
          enabledCount={chunkEnabledCount}
          disabledCount={chunkDisabledCount}
          onOpenInNewTab={
            ctxChunk
              ? () => {
                  setChunkCtxMenu((s) => ({ ...s, open: false }))
                  onNavigateChunk(docId, ctxChunk.id)
                }
              : undefined
          }
          onEdit={
            ctxChunk
              ? () => {
                  setChunkCtxMenu((s) => ({ ...s, open: false }))
                  onNavigateChunk(docId, ctxChunk.id)
                }
              : undefined
          }
          onCopyContent={
            ctxChunk
              ? () => {
                  setChunkCtxMenu((s) => ({ ...s, open: false }))
                  void navigator.clipboard.writeText(ctxChunk.content)
                }
              : undefined
          }
          onToggleEnabled={
            ctxChunk && !isConnectorDoc
              ? () => {
                  setChunkCtxMenu((s) => ({ ...s, open: false }))
                  if (selectedChunkIds.size > 1) {
                    void handleBulkChunks(chunkDisabledCount > 0 ? 'enable' : 'disable')
                  } else {
                    void updateDocumentChunk(baseId, docId, ctxChunk.id, {
                      enabled: !ctxChunk.enabled,
                    }).then(() => void loadChunks())
                  }
                }
              : undefined
          }
          onDelete={
            ctxChunk && !isConnectorDoc
              ? () => {
                  setChunkCtxMenu((s) => ({ ...s, open: false }))
                  const ids =
                    selectedChunkIds.size > 1
                      ? Array.from(selectedChunkIds)
                      : [ctxChunk.id]
                  setDeleteTarget({
                    kind: 'chunks',
                    ids,
                    name:
                      ids.length === 1
                        ? `Chunk #${ctxChunk.chunkIndex}`
                        : `${ids.length} chunks`,
                  })
                }
              : undefined
          }
          onAddChunk={
            !isConnectorDoc && activeDoc?.processingStatus !== 'failed'
              ? () => {
                  setChunkCtxMenu((s) => ({ ...s, open: false }))
                  setIsCreatingNewChunk(true)
                }
              : undefined
          }
        />
      )}

      {/* Modals */}
      {base && (
        <>
          <AddDocumentsModal
            open={addDocsOpen}
            onOpenChange={setAddDocsOpen}
            baseId={base.id}
            onAdded={() => {
              void loadBaseDetail()
              onRefreshList()
            }}
          />

          <BaseTagsModal
            open={baseTagsOpen}
            onOpenChange={setBaseTagsOpen}
            base={base}
            documents={documents}
            onUpdated={(tagDefinitions) => {
              setBase((prev) => (prev ? { ...prev, tagDefinitions } : prev))
              void loadBaseDetail()
            }}
          />

          <AddConnectorModal
            open={addConnectorOpen}
            onOpenChange={setAddConnectorOpen}
            baseId={base.id}
            onAdded={(updated) => {
              setBase(updated)
              void loadBaseDetail()
              onRefreshList()
            }}
          />

          <ConnectorsModal
            open={connectorsOpen}
            onOpenChange={setConnectorsOpen}
            base={base}
            onBaseUpdated={(updated) => {
              setBase(updated)
              void loadBaseDetail()
              onRefreshList()
            }}
            onOpenAddConnector={() => setAddConnectorOpen(true)}
          />

          {renameDocTarget && (
            <RenameDocumentModal
              open={Boolean(renameDocTarget)}
              onOpenChange={(open) => !open && setRenameDocTarget(null)}
              documentId={renameDocTarget.id}
              initialName={renameDocTarget.filename}
              onSave={async (dId, newName) => {
                const res = await updateKnowledgeDocument(base.id, dId, {
                  filename: newName,
                })
                setDocuments((prev) =>
                  prev.map((d) => (d.id === res.document.id ? res.document : d))
                )
                if (activeDoc?.id === res.document.id) setActiveDoc(res.document)
              }}
            />
          )}

          {editingDocTags && (
            <DocumentTagsModal
              open={Boolean(editingDocTags)}
              onOpenChange={(open) => !open && setEditingDocTags(null)}
              base={base}
              document={editingDocTags}
              onManageSchema={() => setBaseTagsOpen(true)}
              onSaved={(updated) => {
                setDocuments((prev) =>
                  prev.map((d) => (d.id === updated.id ? updated : d))
                )
                if (activeDoc?.id === updated.id) setActiveDoc(updated)
              }}
            />
          )}
        </>
      )}

      {deleteTarget?.kind === 'base' ? (
        <DeleteKnowledgeBaseModal
          open
          onOpenChange={(open) => !open && setDeleteTarget(null)}
          knowledgeBaseName={deleteTarget.name}
          isDeleting={deleting}
          onConfirm={() => void handleConfirmDelete()}
        />
      ) : (
        <ChipConfirmModal
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => !open && setDeleteTarget(null)}
          srTitle={deleteTarget?.kind === 'chunks' ? 'Delete Chunk' : 'Delete Document'}
          title={deleteTarget?.kind === 'chunks' ? 'Delete Chunk' : 'Delete Document'}
          text={[
            'Are you sure you want to delete ',
            { text: deleteTarget?.name || '', bold: true },
            '? ',
            {
              text:
                deleteTarget?.kind === 'chunks'
                  ? 'This chunk will be permanently deleted.'
                  : 'All chunks inside the selected document(s) will be removed.',
              error: true,
            },
            ' This action cannot be undone.',
          ]}
          confirm={{
            label: 'Delete',
            onClick: () => void handleConfirmDelete(),
            pending: deleting,
            pendingLabel: 'Deleting...',
          }}
        />
      )}

      <ChipConfirmModal
        open={showUnsavedModal}
        onOpenChange={setShowUnsavedModal}
        srTitle='Unsaved Changes'
        title='Unsaved Changes'
        text={['You have unsaved changes. Are you sure you want to discard them?']}
        dismissLabel='Keep editing'
        confirm={{
          label: 'Discard Changes',
          onClick: () => {
            discardChunkRef.current?.()
            setShowUnsavedModal(false)
            setChunkDirty(false)
            setIsCreatingNewChunk(false)
            setSaveStatus('idle')
            const fn = pendingNavRef.current
            pendingNavRef.current = null
            fn?.()
          },
        }}
      />
    </>
  )
}
