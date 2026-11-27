import {
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Database,
  Folder,
  FolderPlus,
  Plus,
} from 'lucide-react'
import {
  createKnowledgeFolder,
  deleteKnowledgeBases,
  fetchKnowledgeList,
  moveKnowledgeItems,
  renameKnowledgeFolder,
  toggleKnowledgePin,
  triggerKnowledgeBaseExport,
  updateKnowledgeBase,
} from '@/src/api/knowledge-client'
import { FindBar } from '@/src/components/files/FindBar'
import {
  type BreadcrumbItem,
  EMPTY_CELL_PLACEHOLDER,
  FILTER_SECTION_LABEL_CLASS,
  Resource,
  ResourceActionBar,
  type ResourceColumn,
  type ResourceRow,
  type SortOption,
} from '@/src/components/files/ResourceShell'
import { KnowledgeBaseDetailView } from '@/src/components/knowledge/KnowledgeBaseDetailView'
import {
  KnowledgeBaseContextMenu,
  KnowledgeListContextMenu,
} from '@/src/components/knowledge/KnowledgeContextMenus'
import {
  KnowledgeEmptyState,
  KnowledgeNoResults,
} from '@/src/components/knowledge/KnowledgeEmptyStates'
import {
  BaseTagsModal,
  CONNECTOR_META,
  CreateBaseModal,
  DeleteKnowledgeBaseModal,
  EditKnowledgeBaseModal,
} from '@/src/components/knowledge/KnowledgeModals'
import { ChipConfirmModal, useToast } from '@/src/components/ui/OverlayPrimitives'
import type { SortDirection, WorkspaceMember } from '@/src/types/files'
import type {
  KnowledgeBaseData,
  KnowledgeFolder,
  KnowledgeSortColumn,
} from '@/src/types/knowledge'
import {
  breadcrumbFolderChain,
  buildDescendantIndex,
  buildMoveOptionsExcludingSubtrees,
  folderLocationLabel,
  folderRowId,
  formatExactTime,
  formatRelativeTime,
  parseFolderedRowId,
  parseMoveOptionValue,
  selectionLabel,
} from '@/src/utils/file-utils'

const KB_ROW_DRAG_MIME = 'application/x-sim-workspace-knowledge-rows'
const ROOT_BREADCRUMB_LABEL = 'Knowledge bases'

const KB_COLUMNS: ResourceColumn[] = [
  { id: 'name', header: 'Name' },
  { id: 'documents', header: 'Documents', widthMultiplier: 0.6 },
  { id: 'tokens', header: 'Tokens', widthMultiplier: 0.6 },
  { id: 'connectors', header: 'Connectors', widthMultiplier: 0.7 },
  { id: 'created', header: 'Created' },
  { id: 'owner', header: 'Owner' },
  { id: 'updated', header: 'Last Updated' },
]

const KB_SEARCH_COLUMNS: ResourceColumn[] = [
  ...KB_COLUMNS,
  { id: 'location', header: 'Location' },
]

const KB_SORT_OPTIONS: SortOption<KnowledgeSortColumn>[] = [
  { id: 'name', label: 'Name' },
  { id: 'documents', label: 'Documents' },
  { id: 'tokens', label: 'Tokens' },
  { id: 'created', label: 'Created' },
  { id: 'owner', label: 'Owner' },
  { id: 'updated', label: 'Last Updated' },
]

function formatTokenCount(count: number): string {
  if (count > 1000) return `${(count / 1000).toFixed(1)}k`
  return count.toLocaleString()
}

export interface KnowledgeNavigationState {
  folderId: string | null
  kbId: string | null
  docId: string | null
  chunkId: string | null
}

export function KnowledgeWorkspace({
  members,
  route,
  onNavigate,
  onSummaryChange,
}: {
  members: WorkspaceMember[]
  route: KnowledgeNavigationState
  onNavigate: (next: KnowledgeNavigationState) => void
  onSummaryChange?: (summary: {
    folders: KnowledgeFolder[]
    bases: KnowledgeBaseData[]
    pinnedBaseIds: Set<string>
    pinnedFolderIds: Set<string>
  }) => void
}) {
  const toast = useToast()

  const [folders, setFolders] = useState<KnowledgeFolder[]>([])
  const [bases, setBases] = useState<KnowledgeBaseData[]>([])
  const [pinnedBaseIds, setPinnedBaseIds] = useState<Set<string>>(new Set())
  const [pinnedFolderIds, setPinnedFolderIds] = useState<Set<string>>(new Set())
  const [loadingList, setLoadingList] = useState(true)

  // Search, filter, sort
  const [searchTerm, setSearchTerm] = useState('')
  const [connectorFilter, setConnectorFilter] = useState<'all' | 'connected' | 'unconnected'>('all')
  const [contentFilter, setContentFilter] = useState<'all' | 'has-docs' | 'empty'>('all')
  const [ownerFilter, setOwnerFilter] = useState<string[]>([])
  const [sortColumn, setSortColumn] = useState<KnowledgeSortColumn | null>(null)
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

  // Selection & Find
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set())
  const lastClickedRowRef = useRef<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const findInputRef = useRef<HTMLInputElement>(null)

  // Inline rename
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)

  // Drag & drop
  const [draggedRowIds, setDraggedRowIds] = useState<Set<string>>(new Set())
  const [activeDropFolderRowId, setActiveDropFolderRowId] = useState<string | null>(null)
  const [activeBreadcrumbDropIdx, setActiveBreadcrumbDropIdx] = useState<number | null>(null)
  const [isBodyDropActive, setIsBodyDropActive] = useState(false)
  const springTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Context menus & modals
  const [rowContextMenu, setRowContextMenu] = useState<{
    open: boolean
    x: number
    y: number
    rowId: string | null
  }>({ open: false, x: 0, y: 0, rowId: null })
  const [listContextMenu, setListContextMenu] = useState<{
    open: boolean
    x: number
    y: number
  }>({ open: false, x: 0, y: 0 })

  const [createBaseOpen, setCreateBaseOpen] = useState(false)
  const [editingBase, setEditingBase] = useState<KnowledgeBaseData | null>(null)
  const [tagsTargetBase, setTagsTargetBase] = useState<KnowledgeBaseData | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'base' | 'folder' | 'bulk'
    baseIds: string[]
    folderIds: string[]
    name: string
  } | null>(null)
  const [deleting, setDeleting] = useState(false)

  const refreshKnowledge = useCallback(async () => {
    try {
      const res = await fetchKnowledgeList()
      const pb = new Set(res.pinnedBaseIds)
      const pf = new Set(res.pinnedFolderIds)
      setFolders(res.folders)
      setBases(res.knowledgeBases)
      setPinnedBaseIds(pb)
      setPinnedFolderIds(pf)
      onSummaryChange?.({
        folders: res.folders,
        bases: res.knowledgeBases,
        pinnedBaseIds: pb,
        pinnedFolderIds: pf,
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load knowledge bases')
    } finally {
      setLoadingList(false)
    }
  }, [onSummaryChange, toast])

  useEffect(() => {
    void refreshKnowledge()
  }, [refreshKnowledge])

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const baseById = useMemo(() => new Map(bases.map((b) => [b.id, b])), [bases])
  const descendantIndex = useMemo(() => buildDescendantIndex(folders), [folders])

  const isSearching =
    searchTerm.trim().length > 0 ||
    connectorFilter !== 'all' ||
    contentFilter !== 'all' ||
    ownerFilter.length > 0

  const sortedEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    const visibleFolders = folders.filter((folder) => {
      if (!isSearching) return (folder.parentId ?? null) === route.folderId
      if (connectorFilter !== 'all' || contentFilter !== 'all') return false
      if (ownerFilter.length > 0 && !ownerFilter.includes(folder.userId)) return false
      if (q && !folder.name.toLowerCase().includes(q)) return false
      return true
    })

    const visibleBases = bases.filter((base) => {
      if (!isSearching) return (base.folderId ?? null) === route.folderId
      if (
        q &&
        !base.name.toLowerCase().includes(q) &&
        !base.description.toLowerCase().includes(q)
      ) {
        return false
      }
      if (connectorFilter === 'connected' && base.connectors.length === 0) return false
      if (connectorFilter === 'unconnected' && base.connectors.length > 0) return false
      if (contentFilter === 'has-docs' && base.documentCount === 0) return false
      if (contentFilter === 'empty' && base.documentCount > 0) return false
      if (ownerFilter.length > 0 && !ownerFilter.includes(base.userId)) return false
      return true
    })

    type Entry =
      | { kind: 'folder'; id: string; pinned: boolean; folder: KnowledgeFolder }
      | { kind: 'base'; id: string; pinned: boolean; base: KnowledgeBaseData }

    const entries: Entry[] = [
      ...visibleFolders.map((folder) => ({
        kind: 'folder' as const,
        id: folderRowId(folder.id),
        pinned: pinnedFolderIds.has(folder.id),
        folder,
      })),
      ...visibleBases.map((base) => ({
        kind: 'base' as const,
        id: base.id,
        pinned: pinnedBaseIds.has(base.id),
        base,
      })),
    ]

    const dirMul = sortDirection === 'asc' ? 1 : -1

    entries.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (!sortColumn && a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1

      const col = sortColumn || 'name'
      if (col === 'documents') {
        if (a.kind === 'folder' && b.kind !== 'folder') return 1
        if (b.kind === 'folder' && a.kind !== 'folder') return -1
        const av = a.kind === 'folder' ? 0 : a.base.documentCount
        const bv = b.kind === 'folder' ? 0 : b.base.documentCount
        return (av - bv) * dirMul
      }
      if (col === 'tokens') {
        if (a.kind === 'folder' && b.kind !== 'folder') return 1
        if (b.kind === 'folder' && a.kind !== 'folder') return -1
        const av = a.kind === 'folder' ? 0 : a.base.totalTokens
        const bv = b.kind === 'folder' ? 0 : b.base.totalTokens
        return (av - bv) * dirMul
      }
      if (col === 'created') {
        const av = new Date(a.kind === 'folder' ? a.folder.createdAt : a.base.createdAt).getTime()
        const bv = new Date(b.kind === 'folder' ? b.folder.createdAt : b.base.createdAt).getTime()
        return (av - bv) * dirMul
      }
      if (col === 'updated') {
        const av = new Date(a.kind === 'folder' ? a.folder.updatedAt : a.base.updatedAt).getTime()
        const bv = new Date(b.kind === 'folder' ? b.folder.updatedAt : b.base.updatedAt).getTime()
        return (av - bv) * dirMul
      }
      if (col === 'owner') {
        const av =
          membersById.get(a.kind === 'folder' ? a.folder.userId : a.base.userId)?.name || ''
        const bv =
          membersById.get(b.kind === 'folder' ? b.folder.userId : b.base.userId)?.name || ''
        return av.localeCompare(bv) * dirMul
      }
      const an = a.kind === 'folder' ? a.folder.name : a.base.name
      const bn = b.kind === 'folder' ? b.folder.name : b.base.name
      return an.localeCompare(bn) * dirMul
    })

    return entries
  }, [
    folders,
    bases,
    route.folderId,
    isSearching,
    searchTerm,
    connectorFilter,
    contentFilter,
    ownerFilter,
    pinnedFolderIds,
    pinnedBaseIds,
    sortColumn,
    sortDirection,
    membersById,
  ])

  const submitRename = useCallback(async () => {
    if (!renamingId || renameSaving) return
    const trimmed = renameValue.trim()
    if (!trimmed) {
      setRenamingId(null)
      return
    }
    setRenameSaving(true)
    try {
      const parsed = parseFolderedRowId(renamingId)
      if (parsed.kind === 'folder') {
        await renameKnowledgeFolder(parsed.id, trimmed)
      } else {
        await updateKnowledgeBase(parsed.id, { name: trimmed })
      }
      await refreshKnowledge()
      setRenamingId(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rename failed')
    } finally {
      setRenameSaving(false)
    }
  }, [renamingId, renameSaving, renameValue, refreshKnowledge, toast])

  const findMatchIds = useMemo(() => {
    const q = findQuery.trim().toLowerCase()
    if (!findOpen || !q) return [] as string[]
    return sortedEntries
      .filter((e) =>
        (e.kind === 'folder' ? e.folder.name : e.base.name).toLowerCase().includes(q)
      )
      .map((e) => e.id)
  }, [sortedEntries, findOpen, findQuery])

  const rows: ResourceRow[] = useMemo(() => {
    const matchSet = new Set(findMatchIds)

    const makeOwnerCell = (userId: string) => {
      const m = membersById.get(userId)
      if (!m) return { label: 'Member' }
      return {
        label: m.name,
        content: (
          <span className='flex min-w-0 items-center gap-2'>
            <span
              style={{ backgroundColor: m.color }}
              className='flex size-[18px] shrink-0 items-center justify-center rounded-full text-[9.5px] font-semibold text-white'
            >
              {m.initials}
            </span>
            <span className='truncate text-[var(--text-body)] text-sm'>{m.name}</span>
          </span>
        ),
      }
    }

    const makeTimeCell = (iso: string) => ({
      label: formatRelativeTime(iso),
      content: (
        <span
          title={formatExactTime(iso)}
          className='truncate text-[var(--text-secondary)] text-sm'
        >
          {formatRelativeTime(iso)}
        </span>
      ),
    })

    return sortedEntries.map((entry) => {
      const isEditing = renamingId === entry.id
      const highlight = matchSet.has(entry.id) ? findQuery : undefined

      if (entry.kind === 'folder') {
        const { folder } = entry
        return {
          id: entry.id,
          cells: {
            name: {
              icon: <Folder />,
              label: folder.name,
              pinned: entry.pinned,
              highlight,
              editing: isEditing
                ? {
                    value: renameValue,
                    onChange: setRenameValue,
                    onSubmit: () => void submitRename(),
                    onCancel: () => setRenamingId(null),
                    disabled: renameSaving,
                  }
                : undefined,
            },
            documents: { label: EMPTY_CELL_PLACEHOLDER },
            tokens: { label: EMPTY_CELL_PLACEHOLDER },
            connectors: { label: EMPTY_CELL_PLACEHOLDER },
            created: makeTimeCell(folder.createdAt),
            owner: makeOwnerCell(folder.userId),
            updated: makeTimeCell(folder.updatedAt),
            location: isSearching
              ? { label: folderLocationLabel(folder.parentId, folderById, ROOT_BREADCRUMB_LABEL) }
              : { label: '' },
          },
        }
      }

      const { base } = entry
      const visibleConnectors = base.connectors.slice(0, 3)
      const hiddenConnectors = base.connectors.slice(3)

      return {
        id: entry.id,
        cells: {
          name: {
            icon: <Database />,
            label: base.name,
            pinned: entry.pinned,
            highlight,
            editing: isEditing
              ? {
                  value: renameValue,
                  onChange: setRenameValue,
                  onSubmit: () => void submitRename(),
                  onCancel: () => setRenamingId(null),
                  disabled: renameSaving,
                }
              : undefined,
          },
          documents: {
            label: String(base.documentCount || 0),
          },
          tokens: {
            label: base.totalTokens ? formatTokenCount(base.totalTokens) : '0',
          },
          connectors:
            base.connectors.length === 0
              ? { label: EMPTY_CELL_PLACEHOLDER }
              : {
                  content: (
                    <div className='flex items-center gap-1'>
                      {visibleConnectors.map((c) => {
                        const meta = CONNECTOR_META[c.type]
                        const Icon = meta?.icon || Database
                        return (
                          <span
                            key={c.id}
                            title={meta?.name || c.name}
                            className='flex size-5 shrink-0 items-center justify-center rounded-md bg-[var(--surface-4)] text-[var(--text-icon)]'
                          >
                            <Icon className='size-[13px]' />
                          </span>
                        )
                      })}
                      {hiddenConnectors.length > 0 && (
                        <span
                          title={hiddenConnectors.map((c) => c.name).join(', ')}
                          className='flex size-5 shrink-0 items-center justify-center rounded-md bg-[var(--surface-4)] font-medium text-[var(--text-muted)] text-micro'
                        >
                          +{hiddenConnectors.length}
                        </span>
                      )}
                    </div>
                  ),
                },
          created: makeTimeCell(base.createdAt),
          owner: makeOwnerCell(base.userId),
          updated: makeTimeCell(base.updatedAt),
          location: isSearching
            ? { label: folderLocationLabel(base.folderId, folderById, ROOT_BREADCRUMB_LABEL) }
            : { label: '' },
        },
      }
    })
  }, [
    sortedEntries,
    findMatchIds,
    findQuery,
    membersById,
    renamingId,
    renameValue,
    renameSaving,
    submitRename,
    isSearching,
    folderById,
  ])

  const visibleRowIds = useMemo(() => rows.map((r) => r.id), [rows])

  const handleSelectRow = useCallback(
    (id: string, checked: boolean, shiftKey?: boolean) => {
      setSelectedRowIds((prev) => {
        const next = new Set(prev)
        if (shiftKey && lastClickedRowRef.current) {
          const a = visibleRowIds.indexOf(lastClickedRowRef.current)
          const b = visibleRowIds.indexOf(id)
          if (a !== -1 && b !== -1) {
            const [lo, hi] = a < b ? [a, b] : [b, a]
            for (let i = lo; i <= hi; i++) {
              if (checked) next.add(visibleRowIds[i])
              else next.delete(visibleRowIds[i])
            }
            return next
          }
        }
        if (checked) next.add(id)
        else next.delete(id)
        return next
      })
      lastClickedRowRef.current = id
    },
    [visibleRowIds]
  )

  const { selectedBaseIds, selectedFolderIds } = useMemo(() => {
    const bIds: string[] = []
    const fldIds: string[] = []
    for (const rId of selectedRowIds) {
      const parsed = parseFolderedRowId(rId)
      if (parsed.kind === 'folder') fldIds.push(parsed.id)
      else bIds.push(parsed.id)
    }
    return { selectedBaseIds: bIds, selectedFolderIds: fldIds }
  }, [selectedRowIds])

  const moveOptions = useMemo(
    () =>
      buildMoveOptionsExcludingSubtrees(
        folders,
        selectedFolderIds,
        descendantIndex,
        ROOT_BREADCRUMB_LABEL
      ),
    [folders, selectedFolderIds, descendantIndex]
  )

  const handleCreateFolder = useCallback(async () => {
    try {
      const res = await createKnowledgeFolder({
        name: 'New folder',
        parentId: route.folderId,
      })
      await refreshKnowledge()
      setRenamingId(folderRowId(res.folder.id))
      setRenameValue(res.folder.name)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create folder')
    }
  }, [route.folderId, refreshKnowledge, toast])

  const handleMoveTarget = useCallback(
    async (optionValue: string, explicitIds?: Set<string>) => {
      const targetFolderId = parseMoveOptionValue(optionValue)
      const ids = explicitIds || selectedRowIds
      const bIds: string[] = []
      const fldIds: string[] = []
      for (const rId of ids) {
        const p = parseFolderedRowId(rId)
        if (p.kind === 'folder') fldIds.push(p.id)
        else bIds.push(p.id)
      }
      if (bIds.length === 0 && fldIds.length === 0) return
      try {
        await moveKnowledgeItems({ baseIds: bIds, folderIds: fldIds, targetFolderId })
        setSelectedRowIds(new Set())
        await refreshKnowledge()
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Move failed')
      }
    },
    [selectedRowIds, refreshKnowledge, toast]
  )

  const handleBulkDelete = useCallback(() => {
    if (selectedBaseIds.length === 0 && selectedFolderIds.length === 0) return
    setDeleteTarget({
      kind: 'bulk',
      baseIds: selectedBaseIds,
      folderIds: selectedFolderIds,
      name: selectionLabel(
        selectedBaseIds.length + selectedFolderIds.length,
        baseById.get(selectedBaseIds[0])?.name ?? folderById.get(selectedFolderIds[0])?.name
      ),
    })
  }, [selectedBaseIds, selectedFolderIds, baseById, folderById])

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await deleteKnowledgeBases({
        baseIds: deleteTarget.baseIds,
        folderIds: deleteTarget.folderIds,
      })
      setDeleteTarget(null)
      setSelectedRowIds(new Set())
      await refreshKnowledge()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  // Keyboard shortcuts
  useEffect(() => {
    if (route.kbId) return
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement
      const isTyping =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable)

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFindOpen(true)
        setTimeout(() => findInputRef.current?.focus(), 0)
        return
      }
      if (isTyping || renamingId) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRowIds.size > 0) {
        e.preventDefault()
        handleBulkDelete()
        return
      }
      if (e.key === 'Escape') {
        if (findOpen) {
          setFindOpen(false)
          setFindQuery('')
        } else if (selectedRowIds.size > 0) {
          setSelectedRowIds(new Set())
        }
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && visibleRowIds.length > 0) {
        e.preventDefault()
        setSelectedRowIds(new Set(visibleRowIds))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [route.kbId, renamingId, selectedRowIds, findOpen, visibleRowIds, handleBulkDelete])

  // Internal row drag & drop
  const clearSpringTimer = () => {
    if (springTimerRef.current) {
      clearTimeout(springTimerRef.current)
      springTimerRef.current = null
    }
  }

  const rowDragDrop = useMemo(
    () => ({
      activeDropTargetId: activeDropFolderRowId,
      draggedRowIds,
      isAnyDragActive: draggedRowIds.size > 0,
      isRowDraggable: (rowId: string) => !renamingId && rowId.length > 0,
      isRowDropTarget: (rowId: string) => {
        const parsed = parseFolderedRowId(rowId)
        return parsed.kind === 'folder' && !draggedRowIds.has(rowId)
      },
      onDragStart: (e: DragEvent<HTMLDivElement>, rowId: string) => {
        const next = selectedRowIds.has(rowId) ? new Set(selectedRowIds) : new Set([rowId])
        setDraggedRowIds(next)
        e.dataTransfer.setData(KB_ROW_DRAG_MIME, JSON.stringify(Array.from(next)))
        e.dataTransfer.effectAllowed = 'move'
      },
      onDragOver: (e: DragEvent<HTMLDivElement>, rowId: string) => {
        if (!e.dataTransfer.types.includes(KB_ROW_DRAG_MIME)) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'move'
        if (activeDropFolderRowId !== rowId) {
          setActiveDropFolderRowId(rowId)
          clearSpringTimer()
          const parsed = parseFolderedRowId(rowId)
          if (parsed.kind === 'folder') {
            springTimerRef.current = setTimeout(() => {
              onNavigate({ folderId: parsed.id, kbId: null, docId: null, chunkId: null })
              setActiveDropFolderRowId(null)
            }, 650)
          }
        }
      },
      onDragLeave: (_e: DragEvent<HTMLDivElement>, rowId: string) => {
        if (activeDropFolderRowId === rowId) {
          setActiveDropFolderRowId(null)
          clearSpringTimer()
        }
      },
      onDrop: (e: DragEvent<HTMLDivElement>, rowId: string) => {
        if (!e.dataTransfer.types.includes(KB_ROW_DRAG_MIME)) return
        e.preventDefault()
        e.stopPropagation()
        clearSpringTimer()
        setActiveDropFolderRowId(null)
        const parsed = parseFolderedRowId(rowId)
        if (parsed.kind === 'folder') {
          void handleMoveTarget(`folder:${parsed.id}`, draggedRowIds)
        }
        setDraggedRowIds(new Set())
      },
      onDragEnd: () => {
        clearSpringTimer()
        setDraggedRowIds(new Set())
        setActiveDropFolderRowId(null)
        setActiveBreadcrumbDropIdx(null)
        setIsBodyDropActive(false)
      },
      body: {
        isActive: isBodyDropActive,
        onDragOver: (e: DragEvent<HTMLDivElement>) => {
          if (!e.dataTransfer.types.includes(KB_ROW_DRAG_MIME)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          setIsBodyDropActive(true)
        },
        onDragLeave: () => setIsBodyDropActive(false),
        onDrop: (e: DragEvent<HTMLDivElement>) => {
          if (!e.dataTransfer.types.includes(KB_ROW_DRAG_MIME)) return
          e.preventDefault()
          setIsBodyDropActive(false)
          void handleMoveTarget(
            route.folderId ? `folder:${route.folderId}` : '__root__',
            draggedRowIds
          )
          setDraggedRowIds(new Set())
        },
      },
      breadcrumb: {
        activeIndex: activeBreadcrumbDropIdx,
        onDragOver: (e: DragEvent<HTMLElement>, _fid: string | null, idx: number) => {
          if (!e.dataTransfer.types.includes(KB_ROW_DRAG_MIME)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          setActiveBreadcrumbDropIdx(idx)
        },
        onDragLeave: (_e: DragEvent<HTMLElement>, idx: number) => {
          if (activeBreadcrumbDropIdx === idx) setActiveBreadcrumbDropIdx(null)
        },
        onDrop: (e: DragEvent<HTMLElement>, fid: string | null) => {
          if (!e.dataTransfer.types.includes(KB_ROW_DRAG_MIME)) return
          e.preventDefault()
          setActiveBreadcrumbDropIdx(null)
          void handleMoveTarget(fid ? `folder:${fid}` : '__root__', draggedRowIds)
          setDraggedRowIds(new Set())
        },
      },
    }),
    [
      activeDropFolderRowId,
      draggedRowIds,
      renamingId,
      selectedRowIds,
      isBodyDropActive,
      activeBreadcrumbDropIdx,
      route.folderId,
      handleMoveTarget,
      onNavigate,
    ]
  )

  const listBreadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const chain = breadcrumbFolderChain(route.folderId, folderById)
    return [
      {
        label: ROOT_BREADCRUMB_LABEL,
        folderId: null,
        icon: Database,
        onClick:
          route.folderId !== null
            ? () => onNavigate({ folderId: null, kbId: null, docId: null, chunkId: null })
            : undefined,
      },
      ...chain.map((f, idx) => ({
        label: f.name,
        folderId: f.id,
        onClick:
          idx < chain.length - 1
            ? () => onNavigate({ folderId: f.id, kbId: null, docId: null, chunkId: null })
            : undefined,
      })),
    ]
  }, [route.folderId, folderById, onNavigate])

  const filterTags = useMemo(() => {
    const tags: Array<{ label: string; onRemove: () => void }> = []
    if (connectorFilter !== 'all') {
      tags.push({
        label: `Connectors: ${connectorFilter === 'connected' ? 'With connectors' : 'Without connectors'}`,
        onRemove: () => setConnectorFilter('all'),
      })
    }
    if (contentFilter !== 'all') {
      tags.push({
        label: `Content: ${contentFilter === 'has-docs' ? 'Has documents' : 'Empty'}`,
        onRemove: () => setContentFilter('all'),
      })
    }
    if (ownerFilter.length > 0) {
      tags.push({
        label:
          ownerFilter.length === 1
            ? `Owner: ${membersById.get(ownerFilter[0])?.name || '1 member'}`
            : `Owner: ${ownerFilter.length} members`,
        onRemove: () => setOwnerFilter([]),
      })
    }
    return tags
  }, [connectorFilter, contentFilter, ownerFilter, membersById])

  // Detail View (Documents & Chunks)
  if (route.kbId) {
    return (
      <KnowledgeBaseDetailView
        baseId={route.kbId}
        folders={folders}
        docId={route.docId}
        chunkId={route.chunkId}
        onNavigateRoot={() =>
          onNavigate({ folderId: null, kbId: null, docId: null, chunkId: null })
        }
        onNavigateFolder={(folderId) =>
          onNavigate({ folderId, kbId: null, docId: null, chunkId: null })
        }
        onNavigateBase={(kbId) =>
          onNavigate({ folderId: route.folderId, kbId, docId: null, chunkId: null })
        }
        onNavigateDoc={(docId) =>
          onNavigate({ folderId: route.folderId, kbId: route.kbId, docId, chunkId: null })
        }
        onNavigateChunk={(docId, chunkId) =>
          onNavigate({ folderId: route.folderId, kbId: route.kbId, docId, chunkId })
        }
        onBaseDeleted={() => {
          void refreshKnowledge()
          onNavigate({ folderId: route.folderId, kbId: null, docId: null, chunkId: null })
        }}
        onRefreshList={() => void refreshKnowledge()}
      />
    )
  }

  const contextMenuItem = rowContextMenu.rowId
    ? (() => {
        const parsed = parseFolderedRowId(rowContextMenu.rowId)
        if (parsed.kind === 'folder') {
          const folder = folderById.get(parsed.id)
          return folder ? { kind: 'folder' as const, id: folder.id, folder } : null
        }
        const base = baseById.get(parsed.id)
        return base ? { kind: 'knowledge_base' as const, id: base.id, base } : null
      })()
    : null

  return (
    <>
      <Resource
        onContextMenu={(e) => {
          const target = e.target as HTMLElement
          if (
            target.closest('[data-resource-row]') ||
            target.closest('button, input, a, [role="button"]')
          ) {
            return
          }
          e.preventDefault()
          setListContextMenu({ open: true, x: e.clientX, y: e.clientY })
        }}
      >
        <Resource.Header
          icon={Database}
          title={ROOT_BREADCRUMB_LABEL}
          breadcrumbs={listBreadcrumbs}
          breadcrumbDrop={rowDragDrop.breadcrumb}
          actions={[
            {
              text: 'New folder',
              icon: FolderPlus,
              onSelect: () => void handleCreateFolder(),
            },
            {
              text: 'New base',
              icon: Plus,
              variant: 'primary',
              onSelect: () => setCreateBaseOpen(true),
            },
          ]}
        />

        <Resource.Options<KnowledgeSortColumn>
          search={{
            value: searchTerm,
            onChange: setSearchTerm,
            onClearAll: () => setSearchTerm(''),
            placeholder: 'Search knowledge bases...',
          }}
          filterTags={filterTags}
          filterActive={filterTags.length > 0}
          filterContent={
            <div className='flex w-[260px] flex-col gap-3 p-3'>
              <div className='flex flex-col gap-2'>
                <div className='flex h-5 items-center justify-between'>
                  <span className={FILTER_SECTION_LABEL_CLASS}>Connectors</span>
                  {connectorFilter !== 'all' && (
                    <button
                      type='button'
                      onClick={() => setConnectorFilter('all')}
                      className='-mr-1 px-1 py-0.5 text-[var(--text-muted)] text-xs hover:text-[var(--text-secondary)]'
                    >
                      Clear
                    </button>
                  )}
                </div>
                <select
                  value={connectorFilter}
                  onChange={(e) => setConnectorFilter(e.target.value as typeof connectorFilter)}
                  className='h-8 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-2.5 text-[var(--text-primary)] text-xs outline-hidden focus:border-[var(--brand-secondary)]'
                >
                  <option value='all'>All</option>
                  <option value='connected'>With connectors</option>
                  <option value='unconnected'>Without connectors</option>
                </select>
              </div>

              <div className='flex flex-col gap-2'>
                <div className='flex h-5 items-center justify-between'>
                  <span className={FILTER_SECTION_LABEL_CLASS}>Content</span>
                  {contentFilter !== 'all' && (
                    <button
                      type='button'
                      onClick={() => setContentFilter('all')}
                      className='-mr-1 px-1 py-0.5 text-[var(--text-muted)] text-xs hover:text-[var(--text-secondary)]'
                    >
                      Clear
                    </button>
                  )}
                </div>
                <select
                  value={contentFilter}
                  onChange={(e) => setContentFilter(e.target.value as typeof contentFilter)}
                  className='h-8 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-2.5 text-[var(--text-primary)] text-xs outline-hidden focus:border-[var(--brand-secondary)]'
                >
                  <option value='all'>All</option>
                  <option value='has-docs'>Has documents</option>
                  <option value='empty'>Empty</option>
                </select>
              </div>

              {members.length > 0 && (
                <div className='flex flex-col gap-2'>
                  <div className='flex h-5 items-center justify-between'>
                    <span className={FILTER_SECTION_LABEL_CLASS}>Owner</span>
                    {ownerFilter.length > 0 && (
                      <button
                        type='button'
                        onClick={() => setOwnerFilter([])}
                        className='-mr-1 px-1 py-0.5 text-[var(--text-muted)] text-xs hover:text-[var(--text-secondary)]'
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className='flex flex-col gap-0.5'>
                    {members.map((m) => {
                      const active = ownerFilter.includes(m.id)
                      return (
                        <button
                          key={m.id}
                          type='button'
                          onClick={() =>
                            setOwnerFilter((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((x) => x !== m.id)
                                : [...prev, m.id]
                            )
                          }
                          className='flex w-full items-center justify-between rounded-sm px-2 py-1 text-left text-caption text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                        >
                          <span className='truncate'>{m.name}</span>
                          {active && (
                            <span className='size-1.5 rounded-full bg-[var(--brand-secondary)]' />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          }
          sort={{
            options: KB_SORT_OPTIONS,
            active: sortColumn ? { column: sortColumn, direction: sortDirection } : null,
            onSort: (col, dir) => {
              setSortColumn(col)
              setSortDirection(dir)
            },
            onClear: () => setSortColumn(null),
          }}
        />

        <Resource.Table
          columns={isSearching ? KB_SEARCH_COLUMNS : KB_COLUMNS}
          rows={rows}
          selectable={{
            selectedIds: selectedRowIds,
            onSelectRow: handleSelectRow,
            onSelectAll: (checked) =>
              setSelectedRowIds(checked ? new Set(visibleRowIds) : new Set()),
            isAllSelected:
              visibleRowIds.length > 0 &&
              visibleRowIds.every((id) => selectedRowIds.has(id)),
          }}
          rowDragDrop={rowDragDrop}
          onRowClick={(rowId) => {
            if (renamingId === rowId) return
            const parsed = parseFolderedRowId(rowId)
            if (parsed.kind === 'folder') {
              onNavigate({ folderId: parsed.id, kbId: null, docId: null, chunkId: null })
              return
            }
            onNavigate({ folderId: route.folderId, kbId: parsed.id, docId: null, chunkId: null })
          }}
          onRowContextMenu={(e, rowId) => {
            if (!selectedRowIds.has(rowId)) setSelectedRowIds(new Set([rowId]))
            setRowContextMenu({ open: true, x: e.clientX, y: e.clientY, rowId })
          }}
          emptyState={
            loadingList ? (
              <span className='text-sm text-[var(--text-muted)]'>
                Loading knowledge bases…
              </span>
            ) : isSearching ? (
              <KnowledgeNoResults
                label='knowledge bases'
                search={searchTerm}
                filterCount={filterTags.length}
                onClear={() => {
                  setSearchTerm('')
                  setConnectorFilter('all')
                  setContentFilter('all')
                  setOwnerFilter([])
                }}
              />
            ) : (
              <KnowledgeEmptyState
                isFolder={route.folderId !== null}
                onCreateBase={() => setCreateBaseOpen(true)}
              />
            )
          }
          overlay={
            <>
              {findOpen && (
                <FindBar
                  ariaLabel='Find in knowledge'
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

              <ResourceActionBar
                selectedCount={selectedRowIds.size}
                onMove={(val) => void handleMoveTarget(val)}
                moveOptions={moveOptions}
                onDelete={handleBulkDelete}
                isLoading={deleting}
              />
            </>
          }
        />
      </Resource>

      {contextMenuItem && (
        <KnowledgeBaseContextMenu
          isOpen={rowContextMenu.open}
          position={{ x: rowContextMenu.x, y: rowContextMenu.y }}
          onClose={() => setRowContextMenu((s) => ({ ...s, open: false }))}
          isBase={contextMenuItem.kind === 'knowledge_base'}
          selectedCount={selectedRowIds.size}
          pinned={
            contextMenuItem.kind === 'folder'
              ? pinnedFolderIds.has(contextMenuItem.id)
              : pinnedBaseIds.has(contextMenuItem.id)
          }
          moveOptions={moveOptions}
          onOpenInNewTab={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            if (contextMenuItem.kind === 'folder') {
              onNavigate({
                folderId: contextMenuItem.folder.id,
                kbId: null,
                docId: null,
                chunkId: null,
              })
            } else {
              onNavigate({
                folderId: route.folderId,
                kbId: contextMenuItem.base.id,
                docId: null,
                chunkId: null,
              })
            }
          }}
          onViewTags={
            contextMenuItem.kind === 'knowledge_base'
              ? () => {
                  setRowContextMenu((s) => ({ ...s, open: false }))
                  setTagsTargetBase(contextMenuItem.base)
                }
              : undefined
          }
          onCopyId={
            contextMenuItem.kind === 'knowledge_base'
              ? () => {
                  setRowContextMenu((s) => ({ ...s, open: false }))
                  void navigator.clipboard.writeText(contextMenuItem.base.id)
                }
              : undefined
          }
          onExport={
            contextMenuItem.kind === 'knowledge_base'
              ? () => {
                  setRowContextMenu((s) => ({ ...s, open: false }))
                  triggerKnowledgeBaseExport(
                    contextMenuItem.base.id,
                    contextMenuItem.base.name
                  )
                }
              : undefined
          }
          onTogglePin={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            void toggleKnowledgePin(contextMenuItem.kind, contextMenuItem.id).then(() =>
              void refreshKnowledge()
            )
          }}
          onEditOrRename={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            if (contextMenuItem.kind === 'folder') {
              setRenamingId(folderRowId(contextMenuItem.folder.id))
              setRenameValue(contextMenuItem.folder.name)
            } else {
              setEditingBase(contextMenuItem.base)
            }
          }}
          onMove={(val) => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            void handleMoveTarget(val)
          }}
          onDelete={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            if (selectedRowIds.size > 1) {
              handleBulkDelete()
            } else if (contextMenuItem.kind === 'folder') {
              setDeleteTarget({
                kind: 'folder',
                baseIds: [],
                folderIds: [contextMenuItem.folder.id],
                name: contextMenuItem.folder.name,
              })
            } else {
              setDeleteTarget({
                kind: 'base',
                baseIds: [contextMenuItem.base.id],
                folderIds: [],
                name: contextMenuItem.base.name,
              })
            }
          }}
        />
      )}

      <KnowledgeListContextMenu
        isOpen={listContextMenu.open}
        position={{ x: listContextMenu.x, y: listContextMenu.y }}
        onClose={() => setListContextMenu((s) => ({ ...s, open: false }))}
        onCreateFolder={() => {
          setListContextMenu((s) => ({ ...s, open: false }))
          void handleCreateFolder()
        }}
        onCreateBase={() => {
          setListContextMenu((s) => ({ ...s, open: false }))
          setCreateBaseOpen(true)
        }}
      />

      <CreateBaseModal
        open={createBaseOpen}
        onOpenChange={setCreateBaseOpen}
        folderId={route.folderId}
        onCreated={(created) => {
          void refreshKnowledge()
          onNavigate({
            folderId: route.folderId,
            kbId: created.id,
            docId: null,
            chunkId: null,
          })
        }}
      />

      {editingBase && (
        <EditKnowledgeBaseModal
          open={Boolean(editingBase)}
          onOpenChange={(open) => !open && setEditingBase(null)}
          base={editingBase}
          onSaved={() => void refreshKnowledge()}
        />
      )}

      {tagsTargetBase && (
        <BaseTagsModal
          open={Boolean(tagsTargetBase)}
          onOpenChange={(open) => !open && setTagsTargetBase(null)}
          base={tagsTargetBase}
          onUpdated={() => void refreshKnowledge()}
        />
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
          srTitle={deleteTarget?.kind === 'folder' ? 'Delete Folder' : 'Delete Selected'}
          title={deleteTarget?.kind === 'folder' ? 'Delete Folder' : 'Delete Selected'}
          text={[
            'Are you sure you want to delete ',
            { text: deleteTarget?.name || '', bold: true },
            deleteTarget?.kind === 'folder' || (deleteTarget?.folderIds.length ?? 0) > 0
              ? '? This also deletes the knowledge bases and folders inside it. You can restore them from Recently Deleted in Settings.'
              : '? You can restore them from Recently Deleted in Settings.',
          ]}
          confirm={{
            label: 'Delete',
            onClick: () => void handleConfirmDelete(),
            pending: deleting,
            pendingLabel: 'Deleting...',
          }}
        />
      )}
    </>
  )
}
