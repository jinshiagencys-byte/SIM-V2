import {
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Activity,
  Blocks,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Columns2,
  Database,
  Download,
  Eye,
  File as FileIcon,
  Folder,
  FolderPlus,
  HardDrive,
  HelpCircle,
  Home,
  LayoutTemplate,
  Link,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  Rocket,
  Search,
  Send,
  Settings,
  Sun,
  Table2,
  Trash2,
  Type,
  Upload,
  User,
  Workflow,
  X,
} from 'lucide-react'
import {
  createFile,
  createFolder,
  deleteItems,
  extractArchiveFile,
  fetchFileDetail,
  fetchFileList,
  fetchWorkspaceBootstrap,
  moveItems,
  patchFile,
  permanentlyDeleteTrashItem,
  renameFolder,
  restoreTrashItem,
  togglePinItem,
  triggerArchiveDownload,
  triggerSingleFileDownload,
  uploadFileWithProgress,
} from '@/src/api/files-client'
import {
  createWorkflow,
  createWorkflowFolder,
  deleteChatThread,
  fetchChats,
  fetchExecutionLogs,
  fetchIntegrations,
  fetchSkills,
  fetchTablesList,
  fetchTemplates,
  fetchWorkflowsList,
} from '@/src/api/sim-client'
import { DeploymentsWorkspace } from '@/src/components/deployments/DeploymentsWorkspace'
import { FileRowContextMenu, FilesListContextMenu } from '@/src/components/files/ContextMenus'
import { FilesEmptyState, ResourceNoResults } from '@/src/components/files/FilesEmptyState'
import { FindBar } from '@/src/components/files/FindBar'
import {
  DeleteConfirmModal,
  ExtractZipModal,
  ShareModal,
  TrashModal,
  UnsavedChangesModal,
} from '@/src/components/files/Modals'
import { PublicShareView } from '@/src/components/files/PublicShareView'
import {
  type BreadcrumbItem,
  FilterSection,
  Resource,
  ResourceActionBar,
  type ResourceAction,
  type ResourceColumn,
  type ResourceRow,
  type SortOption,
} from '@/src/components/files/ResourceShell'
import { CommandPaletteModal, WorkspaceHelpModal } from '@/src/components/files/WorkspaceDialogs'
import { FileViewer } from '@/src/components/files/viewer/FileViewer'
import { HomeWorkspace } from '@/src/components/home/HomeWorkspace'
import { IntegrationsWorkspace } from '@/src/components/integrations/IntegrationsWorkspace'
import {
  type KnowledgeNavigationState,
  KnowledgeWorkspace,
} from '@/src/components/knowledge/KnowledgeWorkspace'
import { fetchKnowledgeList } from '@/src/api/knowledge-client'
import { LogsWorkspace } from '@/src/components/logs/LogsWorkspace'
import { SettingsWorkspace } from '@/src/components/settings/SettingsWorkspace'
import { TablesWorkspace } from '@/src/components/tables/TablesWorkspace'
import { TemplatesWorkspace } from '@/src/components/templates/TemplatesWorkspace'
import { FloatingMenu, MenuItem, MenuSeparator, Modal, useToast } from '@/src/components/ui/OverlayPrimitives'
import { WorkflowsWorkspace } from '@/src/components/workflows/WorkflowsWorkspace'
import type { KnowledgeBaseData, KnowledgeFolder } from '@/src/types/knowledge'
import type {
  AgentSkill,
  ChatThread,
  ExecutionLog,
  IntegrationItem,
  SimWorkspaceSection,
  TableFolder,
  WorkflowFolder,
  WorkflowRecord,
  WorkflowTemplate,
  WorkspaceTable,
} from '@/src/types/sim'
import type {
  PreviewMode,
  RecentlyDeletedItem,
  SaveStatus,
  ShareRecord,
  SortColumn,
  SortDirection,
  WorkspaceFileRecord,
  WorkspaceFolder,
  WorkspaceMember,
} from '@/src/types/files'
import {
  breadcrumbFolderChain,
  buildDescendantIndex,
  buildMoveOptionsExcludingSubtrees,
  cn,
  DEFAULT_UNTITLED_NAME,
  deriveMarkdownFileName,
  fileBrowserTypeLabel,
  folderLocationLabel,
  folderRowId,
  formatExactTime,
  formatFileSize,
  formatRelativeTime,
  getDocumentIcon,
  isArchiveFileName,
  isMarkdownFile,
  isPreviewable,
  isTextEditable,
  isUntitledName,
  parseFolderedRowId,
  parseMoveOptionValue,
  selectionLabel,
} from '@/src/utils/file-utils'

const FILE_ROW_DRAG_MIME = 'application/x-sim-workspace-file-rows'
const FOLDER_TYPE_LABEL = 'Folder'

const COLUMNS: ResourceColumn[] = [
  { id: 'name', header: 'Name', widthMultiplier: 1.15 },
  { id: 'size', header: 'Size', widthMultiplier: 0.85 },
  { id: 'type', header: 'Type', widthMultiplier: 1.0 },
  { id: 'created', header: 'Created' },
  { id: 'owner', header: 'Owner' },
  { id: 'updated', header: 'Last Updated' },
]

const SEARCH_COLUMNS: ResourceColumn[] = [
  ...COLUMNS,
  { id: 'location', header: 'Location' },
]

const SORT_OPTIONS: SortOption[] = [
  { id: 'name', label: 'Name', icon: Type },
  { id: 'size', label: 'Size', icon: HardDrive },
  { id: 'type', label: 'Type', icon: FileIcon },
  { id: 'created', label: 'Created', icon: Calendar },
  { id: 'owner', label: 'Owner', icon: User },
  { id: 'updated', label: 'Last Updated', icon: Clock },
]

type SizeBucket = 'small' | 'medium' | 'large'
const SIZE_LABELS: Record<SizeBucket, string> = {
  small: '< 10 KB',
  medium: '10 KB – 1 MB',
  large: '> 1 MB',
}

function matchesSizeBucket(bytes: number, buckets: SizeBucket[]): boolean {
  if (buckets.length === 0) return true
  return buckets.some((b) => {
    if (b === 'small') return bytes < 10 * 1024
    if (b === 'medium') return bytes >= 10 * 1024 && bytes <= 1024 * 1024
    return bytes > 1024 * 1024
  })
}

type WorkspaceSection = SimWorkspaceSection

const VALID_SECTIONS = new Set<WorkspaceSection>([
  'chat',
  'integrations',
  'home',
  'workflows',
  'tables',
  'knowledge',
  'files',
  'logs',
  'templates',
  'deployments',
  'settings',
])

function readUrlRoute(): {
  view: WorkspaceSection
  folderId: string | null
  fileId: string | null
  wfId: string | null
  shareToken: string | null
  kb: KnowledgeNavigationState
} {
  if (typeof window === 'undefined') {
    return {
      view: 'chat',
      folderId: null,
      fileId: null,
      wfId: null,
      shareToken: null,
      kb: { folderId: null, kbId: null, docId: null, chunkId: null },
    }
  }
  const params = new URLSearchParams(window.location.search)
  const rawView = params.get('view') as WorkspaceSection | null
  let view: WorkspaceSection = 'chat'
  if (rawView && VALID_SECTIONS.has(rawView)) {
    view = rawView === 'home' ? 'chat' : rawView
  } else if (params.has('kbId') || params.has('kbFolderId')) {
    view = 'knowledge'
  } else if (params.has('folderId') || params.has('fileId')) {
    view = 'files'
  } else if (params.has('wfId')) {
    view = 'workflows'
  }
  return {
    view,
    folderId: params.get('folderId'),
    fileId: params.get('fileId'),
    wfId: params.get('wfId'),
    shareToken: params.get('share'),
    kb: {
      folderId: params.get('kbFolderId'),
      kbId: params.get('kbId'),
      docId: params.get('docId'),
      chunkId: params.get('chunkId'),
    },
  }
}

function writeUrlRoute(next: {
  view?: WorkspaceSection
  folderId?: string | null
  fileId?: string | null
  wfId?: string | null
  shareToken?: string | null
  kb?: KnowledgeNavigationState
}) {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams()
  if (next.shareToken) {
    params.set('share', next.shareToken)
  } else if (next.view === 'knowledge') {
    params.set('view', 'knowledge')
    if (next.kb?.folderId) params.set('kbFolderId', next.kb.folderId)
    if (next.kb?.kbId) params.set('kbId', next.kb.kbId)
    if (next.kb?.docId) params.set('docId', next.kb.docId)
    if (next.kb?.chunkId) params.set('chunkId', next.kb.chunkId)
  } else if (next.view === 'files' || next.folderId || next.fileId) {
    params.set('view', 'files')
    if (next.folderId) params.set('folderId', next.folderId)
    if (next.fileId) params.set('fileId', next.fileId)
  } else if (next.view === 'workflows') {
    params.set('view', 'workflows')
    if (next.wfId) params.set('wfId', next.wfId)
  } else if (next.view && next.view !== 'chat') {
    params.set('view', next.view)
  }
  const qs = params.toString()
  const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname
  window.history.pushState({}, '', url)
}

export function FilesWorkspace() {
  const toast = useToast()

  // Theme state (Dark-first matching Sim Studio, with Light toggle)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'dark'
    return (localStorage.getItem('sim-files-theme') as 'light' | 'dark') || 'dark'
  })

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') root.classList.add('dark')
    else root.classList.remove('dark')
    localStorage.setItem('sim-files-theme', theme)
  }, [theme])

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
  const [workflowsMenuOpen, setWorkflowsMenuOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [newWfFolderOpen, setNewWfFolderOpen] = useState(false)
  const [newWfFolderName, setNewWfFolderName] = useState('')
  const workspaceMenuBtnRef = useRef<HTMLButtonElement>(null)
  const workflowsMenuBtnRef = useRef<HTMLButtonElement>(null)
  const profileMenuBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const handleSidebarShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarCollapsed((prev) => !prev)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleSidebarShortcut)
    return () => window.removeEventListener('keydown', handleSidebarShortcut)
  }, [])

  // Route state
  const initialRoute = useMemo(() => readUrlRoute(), [])
  const [activeSection, setActiveSection] = useState<WorkspaceSection>(initialRoute.view)
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(initialRoute.folderId)
  const [selectedFileId, setSelectedFileId] = useState<string | null>(initialRoute.fileId)
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(initialRoute.wfId)
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null)
  const [activeChatId, setActiveChatId] = useState<string | null>(null)
  const [chatDraftPrompt, setChatDraftPrompt] = useState<string>('')
  const [focusIntegrationId, setFocusIntegrationId] = useState<string | null>(null)
  const [sharePreviewToken, setSharePreviewToken] = useState<string | null>(
    initialRoute.shareToken
  )
  const [kbRoute, setKbRoute] = useState<KnowledgeNavigationState>(initialRoute.kb)

  useEffect(() => {
    const onPopState = () => {
      const r = readUrlRoute()
      setActiveSection(r.view)
      setCurrentFolderId(r.folderId)
      setSelectedFileId(r.fileId)
      setActiveWorkflowId(r.wfId)
      setSharePreviewToken(r.shareToken)
      setKbRoute(r.kb)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Workspace data
  const [workspaceName, setWorkspaceName] = useState('Sim Studio')
  const [members, setMembers] = useState<WorkspaceMember[]>([])
  const [folders, setFolders] = useState<WorkspaceFolder[]>([])
  const [files, setFiles] = useState<WorkspaceFileRecord[]>([])
  const [folderSizes, setFolderSizes] = useState<
    Record<string, { sizeBytes: number; fileCount: number }>
  >({})
  const [pinnedFileIds, setPinnedFileIds] = useState<Set<string>>(new Set())
  const [pinnedFolderIds, setPinnedFolderIds] = useState<Set<string>>(new Set())
  const [trashItems, setTrashItems] = useState<RecentlyDeletedItem[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [kbSummary, setKbSummary] = useState<{
    folders: KnowledgeFolder[]
    bases: KnowledgeBaseData[]
    pinnedBaseIds: Set<string>
    pinnedFolderIds: Set<string>
  }>({
    folders: [],
    bases: [],
    pinnedBaseIds: new Set(),
    pinnedFolderIds: new Set(),
  })
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([])
  const [workflowFolders, setWorkflowFolders] = useState<WorkflowFolder[]>([])
  const [tables, setTables] = useState<WorkspaceTable[]>([])
  const [tableFolders, setTableFolders] = useState<TableFolder[]>([])
  const [logs, setLogs] = useState<ExecutionLog[]>([])
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([])
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([])
  const [skills, setSkills] = useState<AgentSkill[]>([])
  const [chats, setChats] = useState<ChatThread[]>([])

  // Detail state
  const [selectedFileDetail, setSelectedFileDetail] = useState<{
    file: WorkspaceFileRecord
    content: string | null
  } | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [previewMode, setPreviewMode] = useState<PreviewMode>('editor')
  const [isDirty, setIsDirty] = useState(false)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [justCreatedFileId, setJustCreatedFileId] = useState<string | null>(null)

  const saveRef = useRef<(() => Promise<void>) | null>(null)
  const discardRef = useRef<(() => void) | null>(null)
  const pendingNavRef = useRef<(() => void) | null>(null)
  const [showUnsavedModal, setShowUnsavedModal] = useState(false)

  // Search, filter, sort
  const [searchTerm, setSearchTerm] = useState('')
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [sizeFilter, setSizeFilter] = useState<SizeBucket[]>([])
  const [ownerFilter, setOwnerFilter] = useState<string[]>([])
  const [sortColumn, setSortColumn] = useState<SortColumn | null>(null)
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

  // Upload state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({ completed: 0, total: 0, pct: 0 })
  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const dragDepthRef = useRef(0)

  // Internal row drag & drop
  const [draggedRowIds, setDraggedRowIds] = useState<Set<string>>(new Set())
  const [activeDropFolderRowId, setActiveDropFolderRowId] = useState<string | null>(null)
  const [activeBreadcrumbDropIdx, setActiveBreadcrumbDropIdx] = useState<number | null>(null)
  const [isBodyDropActive, setIsBodyDropActive] = useState(false)
  const springTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Modals & context menus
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
  const [deleteTarget, setDeleteTarget] = useState<{
    fileIds: string[]
    folderIds: string[]
    name?: string
  } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [shareFileId, setShareFileId] = useState<string | null>(null)
  const [extractTarget, setExtractTarget] = useState<WorkspaceFileRecord | null>(null)
  const [extracting, setExtracting] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [isDownloadingArchive, setIsDownloadingArchive] = useState(false)

  const refreshWorkspace = useCallback(async () => {
    try {
      const [boot, list] = await Promise.all([fetchWorkspaceBootstrap(), fetchFileList()])
      setWorkspaceName(boot.workspaceName)
      setMembers(boot.members)
      setPinnedFileIds(new Set(boot.pinnedFileIds))
      setPinnedFolderIds(new Set(boot.pinnedFolderIds))
      setTrashItems(boot.trash)
      setFolders(list.folders)
      setFiles(list.files)
      setFolderSizes(list.folderSizes)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load workspace files')
    } finally {
      setLoadingList(false)
    }
  }, [toast])

  const refreshWorkflows = useCallback(async () => {
    try {
      const res = await fetchWorkflowsList()
      setWorkflowFolders(res.folders)
      setWorkflows(res.workflows)
    } catch {
      // ignore initial
    }
  }, [])

  const refreshTables = useCallback(async () => {
    try {
      const res = await fetchTablesList()
      setTables(res.tables)
      setTableFolders(res.folders || [])
    } catch {
      // ignore
    }
  }, [])

  const refreshLogs = useCallback(async () => {
    try {
      const res = await fetchExecutionLogs()
      setLogs(res.logs)
    } catch {
      // ignore
    }
  }, [])

  const refreshIntegrations = useCallback(async () => {
    try {
      const res = await fetchIntegrations()
      setIntegrations(res.integrations)
    } catch {
      // ignore
    }
  }, [])

  const refreshSkills = useCallback(async () => {
    try {
      const res = await fetchSkills()
      setSkills(res.skills)
    } catch {
      // ignore
    }
  }, [])

  const refreshChats = useCallback(async () => {
    try {
      const res = await fetchChats()
      setChats(res.chats)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    void refreshWorkspace()
    void refreshWorkflows()
    void refreshTables()
    void refreshLogs()
    void refreshIntegrations()
    void refreshSkills()
    void refreshChats()
    void fetchTemplates().then((r) => setTemplates(r.templates)).catch(() => undefined)
    void fetchKnowledgeList()
      .then((res) =>
        setKbSummary({
          folders: res.folders,
          bases: res.knowledgeBases,
          pinnedBaseIds: new Set(res.pinnedBaseIds),
          pinnedFolderIds: new Set(res.pinnedFolderIds),
        })
      )
      .catch(() => undefined)
  }, [
    refreshWorkspace,
    refreshWorkflows,
    refreshTables,
    refreshLogs,
    refreshIntegrations,
    refreshSkills,
    refreshChats,
  ])

  // Load selected file detail
  useEffect(() => {
    if (!selectedFileId) {
      setSelectedFileDetail(null)
      setIsDirty(false)
      setSaveStatus('idle')
      return
    }
    setLoadingDetail(true)
    void fetchFileDetail(selectedFileId)
      .then((res) => {
        setSelectedFileDetail(res)
        const isJustCreated = justCreatedFileId === res.file.id
        if (isJustCreated) setJustCreatedFileId(null)
        setPreviewMode(!isJustCreated && isPreviewable(res.file) ? 'preview' : 'editor')
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Could not load file')
        setSelectedFileId(null)
        writeUrlRoute({ folderId: currentFolderId })
      })
      .finally(() => setLoadingDetail(false))
  }, [selectedFileId])

  const membersById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  )
  const folderById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  )
  const fileById = useMemo(
    () => new Map(files.map((f) => [f.id, f])),
    [files]
  )
  const descendantIndex = useMemo(() => buildDescendantIndex(folders), [folders])

  const navigateToFolder = useCallback(
    (folderId: string | null) => {
      const go = () => {
        setActiveSection('files')
        setSelectedFileId(null)
        setCurrentFolderId(folderId)
        setSelectedRowIds(new Set())
        setIsDirty(false)
        setSaveStatus('idle')
        writeUrlRoute({ view: 'files', folderId })
      }
      if (selectedFileId && isDirty) {
        pendingNavRef.current = go
        setShowUnsavedModal(true)
        return
      }
      go()
    },
    [selectedFileId, isDirty]
  )

  const navigateToSection = useCallback(
    (section: WorkspaceSection, wfId?: string | null) => {
      const go = () => {
        setActiveSection(section)
        if (section === 'workflows' && wfId) {
          setActiveWorkflowId(wfId)
        }
        writeUrlRoute({
          view: section,
          wfId: wfId ?? activeWorkflowId,
          folderId: section === 'files' ? currentFolderId : null,
          kb: section === 'knowledge' ? kbRoute : undefined,
        })
      }
      if (selectedFileId && isDirty) {
        pendingNavRef.current = go
        setShowUnsavedModal(true)
        return
      }
      go()
    },
    [selectedFileId, isDirty, activeWorkflowId, currentFolderId, kbRoute]
  )

  const navigateToKnowledge = useCallback(
    (next: KnowledgeNavigationState) => {
      const go = () => {
        setActiveSection('knowledge')
        setKbRoute(next)
        writeUrlRoute({ view: 'knowledge', kb: next })
      }
      if (activeSection === 'files' && selectedFileId && isDirty) {
        pendingNavRef.current = go
        setShowUnsavedModal(true)
        return
      }
      go()
    },
    [activeSection, selectedFileId, isDirty]
  )

  const openFile = useCallback(
    (file: WorkspaceFileRecord) => {
      if (isArchiveFileName(file.name)) {
        setExtractTarget(file)
        return
      }
      setActiveSection('files')
      setSelectedFileId(file.id)
      writeUrlRoute({ view: 'files', folderId: file.folderId, fileId: file.id })
    },
    []
  )

  const isSearching =
    searchTerm.trim().length > 0 ||
    typeFilter.length > 0 ||
    sizeFilter.length > 0 ||
    ownerFilter.length > 0

  const availableTypeOptions = useMemo(() => {
    const labels = new Set<string>()
    for (const f of files) labels.add(fileBrowserTypeLabel(f.type, f.name))
    return Array.from(labels)
      .sort()
      .map((label) => ({ value: label, label }))
  }, [files])

  const sortedEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()

    const visibleFolders = folders.filter((folder) => {
      if (!isSearching) {
        return (folder.parentId ?? null) === currentFolderId
      }
      if (typeFilter.length > 0 || sizeFilter.length > 0) return false
      if (ownerFilter.length > 0 && !ownerFilter.includes(folder.userId)) return false
      if (q && !folder.name.toLowerCase().includes(q)) return false
      return true
    })

    const visibleFiles = files.filter((file) => {
      if (!isSearching) {
        return (file.folderId ?? null) === currentFolderId
      }
      if (q && !file.name.toLowerCase().includes(q)) return false
      if (typeFilter.length > 0 && !typeFilter.includes(fileBrowserTypeLabel(file.type, file.name))) {
        return false
      }
      if (!matchesSizeBucket(file.size, sizeFilter)) return false
      if (ownerFilter.length > 0 && !ownerFilter.includes(file.uploadedBy)) return false
      return true
    })

    type Entry =
      | { kind: 'folder'; id: string; pinned: boolean; folder: WorkspaceFolder }
      | { kind: 'file'; id: string; pinned: boolean; file: WorkspaceFileRecord }

    const entries: Entry[] = [
      ...visibleFolders.map((folder) => ({
        kind: 'folder' as const,
        id: folderRowId(folder.id),
        pinned: pinnedFolderIds.has(folder.id),
        folder,
      })),
      ...visibleFiles.map((file) => ({
        kind: 'file' as const,
        id: file.id,
        pinned: pinnedFileIds.has(file.id),
        file,
      })),
    ]

    const dirMul = sortDirection === 'asc' ? 1 : -1

    entries.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (!sortColumn && a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1

      const col = sortColumn || 'name'
      if (col === 'size') {
        const av = a.kind === 'folder' ? (folderSizes[a.folder.id]?.sizeBytes ?? 0) : a.file.size
        const bv = b.kind === 'folder' ? (folderSizes[b.folder.id]?.sizeBytes ?? 0) : b.file.size
        return (av - bv) * dirMul
      }
      if (col === 'created') {
        const av = new Date(a.kind === 'folder' ? a.folder.createdAt : a.file.uploadedAt).getTime()
        const bv = new Date(b.kind === 'folder' ? b.folder.createdAt : b.file.uploadedAt).getTime()
        return (av - bv) * dirMul
      }
      if (col === 'updated') {
        const av = new Date(a.kind === 'folder' ? a.folder.updatedAt : a.file.updatedAt).getTime()
        const bv = new Date(b.kind === 'folder' ? b.folder.updatedAt : b.file.updatedAt).getTime()
        return (av - bv) * dirMul
      }
      if (col === 'type') {
        const av =
          a.kind === 'folder'
            ? FOLDER_TYPE_LABEL
            : fileBrowserTypeLabel(a.file.type, a.file.name)
        const bv =
          b.kind === 'folder'
            ? FOLDER_TYPE_LABEL
            : fileBrowserTypeLabel(b.file.type, b.file.name)
        return av.localeCompare(bv) * dirMul
      }
      if (col === 'owner') {
        const av =
          membersById.get(a.kind === 'folder' ? a.folder.userId : a.file.uploadedBy)?.name || ''
        const bv =
          membersById.get(b.kind === 'folder' ? b.folder.userId : b.file.uploadedBy)?.name || ''
        return av.localeCompare(bv) * dirMul
      }
      const an = a.kind === 'folder' ? a.folder.name : a.file.name
      const bn = b.kind === 'folder' ? b.folder.name : b.file.name
      return an.localeCompare(bn) * dirMul
    })

    return entries
  }, [
    folders,
    files,
    currentFolderId,
    isSearching,
    searchTerm,
    typeFilter,
    sizeFilter,
    ownerFilter,
    pinnedFolderIds,
    pinnedFileIds,
    sortColumn,
    sortDirection,
    folderSizes,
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
        await renameFolder(parsed.id, trimmed)
      } else {
        const res = await patchFile(parsed.id, { name: trimmed })
        if (selectedFileDetail && selectedFileDetail.file.id === res.file.id) {
          setSelectedFileDetail((prev) => (prev ? { ...prev, file: res.file } : prev))
        }
      }
      await refreshWorkspace()
      setRenamingId(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rename failed')
    } finally {
      setRenameSaving(false)
    }
  }, [renamingId, renameValue, renameSaving, selectedFileDetail, refreshWorkspace, toast])

  const findMatchIds = useMemo(() => {
    const q = findQuery.trim().toLowerCase()
    if (!findOpen || !q) return [] as string[]
    return sortedEntries
      .filter((e) =>
        (e.kind === 'folder' ? e.folder.name : e.file.name).toLowerCase().includes(q)
      )
      .map((e) => e.id)
  }, [sortedEntries, findOpen, findQuery])

  const rows: ResourceRow[] = useMemo(() => {
    const matchSet = new Set(findMatchIds)
    return sortedEntries.map((entry) => {
      const isEditing = renamingId === entry.id
      const highlight = matchSet.has(entry.id) ? findQuery : undefined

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
              <span className='truncate text-[var(--text-body)] text-[13px]'>{m.name}</span>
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

      if (entry.kind === 'folder') {
        const { folder } = entry
        const totalSize = folderSizes[folder.id]?.sizeBytes ?? 0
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
            size: {
              label: totalSize > 0 ? formatFileSize(totalSize) : '—',
            },
            type: {
              icon: <Folder />,
              label: FOLDER_TYPE_LABEL,
            },
            created: makeTimeCell(folder.createdAt),
            owner: makeOwnerCell(folder.userId),
            updated: makeTimeCell(folder.updatedAt),
            location: isSearching
              ? { label: folderLocationLabel(folder.parentId, folderById, 'Files') }
              : { label: '' },
          },
        }
      }

      const { file } = entry
      const DocIcon = getDocumentIcon(file.type, file.name)
      return {
        id: entry.id,
        cells: {
          name: {
            icon: <DocIcon />,
            label: file.name,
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
          size: {
            label: formatFileSize(file.size),
          },
          type: {
            icon: <DocIcon />,
            label: fileBrowserTypeLabel(file.type, file.name),
          },
          created: makeTimeCell(file.uploadedAt),
          owner: makeOwnerCell(file.uploadedBy),
          updated: makeTimeCell(file.updatedAt),
          location: isSearching
            ? { label: folderLocationLabel(file.folderId, folderById, 'Files') }
            : { label: '' },
        },
      }
    })
  }, [
    sortedEntries,
    findMatchIds,
    findQuery,
    renamingId,
    renameValue,
    renameSaving,
    submitRename,
    membersById,
    folderSizes,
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

  const { selectedFileIds, selectedFolderIds } = useMemo(() => {
    const fIds: string[] = []
    const fldIds: string[] = []
    for (const rowId of selectedRowIds) {
      const parsed = parseFolderedRowId(rowId)
      if (parsed.kind === 'folder') fldIds.push(parsed.id)
      else fIds.push(parsed.id)
    }
    return { selectedFileIds: fIds, selectedFolderIds: fldIds }
  }, [selectedRowIds])

  const moveOptions = useMemo(
    () =>
      buildMoveOptionsExcludingSubtrees(
        folders,
        selectedFolderIds,
        descendantIndex,
        'Files'
      ),
    [folders, selectedFolderIds, descendantIndex]
  )

  const handleUploadFiles = useCallback(
    async (fileList: File[], targetFolderId: string | null = currentFolderId) => {
      if (fileList.length === 0 || uploading) return
      setUploading(true)
      setUploadProgress({ completed: 0, total: fileList.length, pct: 0 })
      let completed = 0
      try {
        for (const f of fileList) {
          await uploadFileWithProgress(f, targetFolderId, (pct) => {
            setUploadProgress({ completed, total: fileList.length, pct })
          })
          completed++
          setUploadProgress({ completed, total: fileList.length, pct: 100 })
        }
        await refreshWorkspace()
        toast.success(
          fileList.length === 1
            ? `Uploaded "${fileList[0].name}"`
            : `Uploaded ${fileList.length} files`
        )
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Upload failed')
      } finally {
        setUploading(false)
      }
    },
    [currentFolderId, uploading, refreshWorkspace, toast]
  )

  const handleCreateFile = useCallback(async () => {
    try {
      const res = await createFile({
        name: DEFAULT_UNTITLED_NAME,
        contentType: 'text/markdown',
        folderId: currentFolderId,
        content: '',
      })
      setJustCreatedFileId(res.file.id)
      await refreshWorkspace()
      setSelectedFileId(res.file.id)
      writeUrlRoute({ folderId: currentFolderId, fileId: res.file.id })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create file')
    }
  }, [currentFolderId, refreshWorkspace, toast])

  const handleCreateFolder = useCallback(async () => {
    try {
      const res = await createFolder({ name: 'New folder', parentId: currentFolderId })
      await refreshWorkspace()
      setRenamingId(folderRowId(res.folder.id))
      setRenameValue(res.folder.name)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create folder')
    }
  }, [currentFolderId, refreshWorkspace, toast])

  const handleBulkDelete = useCallback(() => {
    if (selectedFileIds.length === 0 && selectedFolderIds.length === 0) return
    setDeleteTarget({
      fileIds: selectedFileIds,
      folderIds: selectedFolderIds,
      name: selectionLabel(
        selectedFileIds.length + selectedFolderIds.length,
        fileById.get(selectedFileIds[0])?.name ?? folderById.get(selectedFolderIds[0])?.name
      ),
    })
  }, [selectedFileIds, selectedFolderIds, fileById, folderById])

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await deleteItems({
        fileIds: deleteTarget.fileIds,
        folderIds: deleteTarget.folderIds,
      })
      const deletedOpenFile =
        selectedFileId && deleteTarget.fileIds.includes(selectedFileId)
      setDeleteTarget(null)
      setSelectedRowIds(new Set())
      await refreshWorkspace()
      toast.success('Moved to Recently Deleted')
      if (deletedOpenFile) {
        setIsDirty(false)
        setSelectedFileId(null)
        writeUrlRoute({ folderId: currentFolderId })
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  const handleBulkDownload = useCallback(async () => {
    if (selectedFileIds.length === 1 && selectedFolderIds.length === 0) {
      const f = fileById.get(selectedFileIds[0])
      if (f) triggerSingleFileDownload(f.id, f.name)
      return
    }
    if (selectedFileIds.length === 0 && selectedFolderIds.length === 0) return
    setIsDownloadingArchive(true)
    try {
      await triggerArchiveDownload({
        fileIds: selectedFileIds,
        folderIds: selectedFolderIds,
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to download zip')
    } finally {
      setIsDownloadingArchive(false)
    }
  }, [selectedFileIds, selectedFolderIds, fileById, toast])

  const handleMoveTarget = useCallback(
    async (optionValue: string, explicitRowIds?: Set<string>) => {
      const targetFolderId = parseMoveOptionValue(optionValue)
      const idsToMove = explicitRowIds || selectedRowIds
      const fIds: string[] = []
      const fldIds: string[] = []
      for (const rId of idsToMove) {
        const p = parseFolderedRowId(rId)
        if (p.kind === 'folder') fldIds.push(p.id)
        else fIds.push(p.id)
      }
      if (fIds.length === 0 && fldIds.length === 0) return
      try {
        await moveItems({ fileIds: fIds, folderIds: fldIds, targetFolderId })
        setSelectedRowIds(new Set())
        await refreshWorkspace()
        const destName = targetFolderId ? folderById.get(targetFolderId)?.name : 'Files'
        toast.success(`Moved to ${destName || 'folder'}`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to move items')
      }
    },
    [selectedRowIds, refreshWorkspace, folderById, toast]
  )

  const handleDeriveTitle = useCallback(
    async (fileId: string, headingText: string) => {
      const target = fileById.get(fileId)
      if (!target || !isUntitledName(target.name)) return
      const derived = deriveMarkdownFileName(headingText)
      if (!derived) return
      try {
        const res = await patchFile(fileId, { name: derived })
        setSelectedFileDetail((prev) => (prev ? { ...prev, file: res.file } : prev))
        await refreshWorkspace()
      } catch {
        // ignore duplicate naming conflict during auto-derive
      }
    },
    [fileById, refreshWorkspace]
  )

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (sharePreviewToken || activeSection !== 'files') return
      if (selectedFileId) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void saveRef.current?.()
        }
        return
      }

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
  }, [
    sharePreviewToken,
    activeSection,
    selectedFileId,
    renamingId,
    selectedRowIds,
    findOpen,
    visibleRowIds,
    handleBulkDelete,
  ])

  // Drag-and-drop external files onto the list
  const handleExternalDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current++
    setIsDraggingOver(true)
  }

  const handleExternalDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setIsDraggingOver(false)
  }

  const handleExternalDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleExternalDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current = 0
    setIsDraggingOver(false)
    const dropped = Array.from(e.dataTransfer.files)
    if (dropped.length > 0) void handleUploadFiles(dropped)
  }

  // Internal row drag-and-drop onto folder rows and breadcrumbs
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
        if (parsed.kind !== 'folder') return false
        return !draggedRowIds.has(rowId)
      },
      onDragStart: (e: DragEvent<HTMLDivElement>, rowId: string) => {
        const nextDragged = selectedRowIds.has(rowId)
          ? new Set(selectedRowIds)
          : new Set([rowId])
        setDraggedRowIds(nextDragged)
        e.dataTransfer.setData(FILE_ROW_DRAG_MIME, JSON.stringify(Array.from(nextDragged)))
        e.dataTransfer.effectAllowed = 'move'
      },
      onDragOver: (e: DragEvent<HTMLDivElement>, rowId: string) => {
        if (!e.dataTransfer.types.includes(FILE_ROW_DRAG_MIME)) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'move'
        if (activeDropFolderRowId !== rowId) {
          setActiveDropFolderRowId(rowId)
          clearSpringTimer()
          const parsed = parseFolderedRowId(rowId)
          if (parsed.kind === 'folder') {
            springTimerRef.current = setTimeout(() => {
              navigateToFolder(parsed.id)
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
        if (!e.dataTransfer.types.includes(FILE_ROW_DRAG_MIME)) return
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
          if (!e.dataTransfer.types.includes(FILE_ROW_DRAG_MIME)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          setIsBodyDropActive(true)
        },
        onDragLeave: () => setIsBodyDropActive(false),
        onDrop: (e: DragEvent<HTMLDivElement>) => {
          if (!e.dataTransfer.types.includes(FILE_ROW_DRAG_MIME)) return
          e.preventDefault()
          setIsBodyDropActive(false)
          void handleMoveTarget(
            currentFolderId ? `folder:${currentFolderId}` : '__root__',
            draggedRowIds
          )
          setDraggedRowIds(new Set())
        },
      },
      breadcrumb: {
        activeIndex: activeBreadcrumbDropIdx,
        onDragOver: (e: DragEvent<HTMLElement>, _folderId: string | null, idx: number) => {
          if (!e.dataTransfer.types.includes(FILE_ROW_DRAG_MIME)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          setActiveBreadcrumbDropIdx(idx)
        },
        onDragLeave: (_e: DragEvent<HTMLElement>, idx: number) => {
          if (activeBreadcrumbDropIdx === idx) setActiveBreadcrumbDropIdx(null)
        },
        onDrop: (e: DragEvent<HTMLElement>, folderId: string | null) => {
          if (!e.dataTransfer.types.includes(FILE_ROW_DRAG_MIME)) return
          e.preventDefault()
          setActiveBreadcrumbDropIdx(null)
          void handleMoveTarget(folderId ? `folder:${folderId}` : '__root__', draggedRowIds)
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
      currentFolderId,
      handleMoveTarget,
      navigateToFolder,
    ]
  )

  const listFolderChain = useMemo(
    () => breadcrumbFolderChain(currentFolderId, folderById),
    [currentFolderId, folderById]
  )

  const listBreadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    return [
      {
        label: 'Files',
        folderId: null,
        icon: Folder,
        onClick: currentFolderId !== null ? () => navigateToFolder(null) : undefined,
      },
      ...listFolderChain.map((f, idx) => ({
        label: f.name,
        folderId: f.id,
        onClick:
          idx < listFolderChain.length - 1 ? () => navigateToFolder(f.id) : undefined,
      })),
    ]
  }, [currentFolderId, listFolderChain, navigateToFolder])

  const activeFile = selectedFileDetail?.file ?? null

  const fileDetailBreadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    if (!activeFile) return []
    const chain = breadcrumbFolderChain(activeFile.folderId, folderById)
    return [
      {
        label: 'Files',
        folderId: null,
        icon: Folder,
        onClick: () => navigateToFolder(null),
      },
      ...chain.map((f) => ({
        label: f.name,
        folderId: f.id,
        onClick: () => navigateToFolder(f.id),
      })),
      {
        label: activeFile.name,
        editing:
          renamingId === activeFile.id
            ? {
                isEditing: true,
                value: renameValue,
                onChange: setRenameValue,
                onSubmit: () => void submitRename(),
                onCancel: () => setRenamingId(null),
                disabled: renameSaving,
              }
            : undefined,
        dropdownItems: [
          {
            label: 'Download',
            icon: Download,
            onClick: () => triggerSingleFileDownload(activeFile.id, activeFile.name),
          },
          {
            label: 'Rename',
            icon: Pencil,
            onClick: () => {
              setRenamingId(activeFile.id)
              setRenameValue(activeFile.name)
            },
          },
          {
            label: 'Share',
            icon: Send,
            onClick: () => setShareFileId(activeFile.id),
          },
          {
            label: 'Delete',
            icon: Trash2,
            onClick: () =>
              setDeleteTarget({
                fileIds: [activeFile.id],
                folderIds: [],
                name: activeFile.name,
              }),
          },
        ],
      },
    ]
  }, [
    activeFile,
    folderById,
    navigateToFolder,
    renamingId,
    renameValue,
    renameSaving,
    submitRename,
  ])

  const fileHeaderActions = useMemo<ResourceAction[]>(() => {
    if (!activeFile) return []
    const canEditText = isTextEditable(activeFile)
    const canPreview = isPreviewable(activeFile)
    const isInlineMd = isMarkdownFile(activeFile)
    const hasSplitView = canEditText && canPreview && !isInlineMd
    const showPreviewToggle = canPreview && !isInlineMd

    const nextLabel =
      previewMode === 'editor' ? 'Split' : previewMode === 'split' ? 'Preview' : 'Edit'
    const nextIcon =
      previewMode === 'editor' ? Columns2 : previewMode === 'split' ? Eye : Pencil

    return [
      ...(hasSplitView
        ? [
            {
              text: nextLabel,
              icon: nextIcon,
              onSelect: () =>
                setPreviewMode((p) =>
                  p === 'editor' ? 'split' : p === 'split' ? 'preview' : 'editor'
                ),
            },
          ]
        : showPreviewToggle
          ? [
              {
                text: previewMode === 'preview' ? 'Edit' : 'Preview',
                icon: previewMode === 'preview' ? Pencil : Eye,
                onSelect: () =>
                  setPreviewMode((p) => (p === 'preview' ? 'editor' : 'preview')),
              },
            ]
          : []),
      {
        id: 'copy-link',
        text: copiedLink ? 'Copied!' : 'Copy Link',
        icon: copiedLink ? Check : Link,
        onSelect: () => {
          const url = `${window.location.origin}/?${
            activeFile.folderId ? `folderId=${activeFile.folderId}&` : ''
          }fileId=${activeFile.id}`
          void navigator.clipboard.writeText(url).then(() => {
            setCopiedLink(true)
            toast.success('Copied link to clipboard')
            setTimeout(() => setCopiedLink(false), 1600)
          })
        },
      },
      {
        text: 'Download',
        icon: Download,
        onSelect: () => triggerSingleFileDownload(activeFile.id, activeFile.name),
      },
      {
        text: 'Share',
        icon: Send,
        onSelect: () => setShareFileId(activeFile.id),
      },
      {
        id: 'delete',
        text: 'Delete',
        icon: Trash2,
        onSelect: () =>
          setDeleteTarget({
            fileIds: [activeFile.id],
            folderIds: [],
            name: activeFile.name,
          }),
      },
    ]
  }, [activeFile, previewMode, copiedLink, toast])

  const filterTags = useMemo(() => {
    const tags: Array<{ label: string; onRemove: () => void }> = []
    if (typeFilter.length > 0) {
      tags.push({
        label:
          typeFilter.length === 1 ? `Type: ${typeFilter[0]}` : `Type: ${typeFilter.length}`,
        onRemove: () => setTypeFilter([]),
      })
    }
    if (sizeFilter.length > 0) {
      tags.push({
        label:
          sizeFilter.length === 1
            ? `Size: ${SIZE_LABELS[sizeFilter[0]]}`
            : `Size: ${sizeFilter.length} selected`,
        onRemove: () => setSizeFilter([]),
      })
    }
    if (ownerFilter.length > 0) {
      tags.push({
        label:
          ownerFilter.length === 1
            ? `Uploaded by: ${membersById.get(ownerFilter[0])?.name || 'Member'}`
            : `Uploaded by: ${ownerFilter.length} members`,
        onRemove: () => setOwnerFilter([]),
      })
    }
    return tags
  }, [typeFilter, sizeFilter, ownerFilter, membersById])

  const pinnedListItems = useMemo(() => {
    const out: Array<{ kind: 'folder' | 'file'; id: string; label: string }> = []
    for (const fId of pinnedFolderIds) {
      const fld = folderById.get(fId)
      if (fld) out.push({ kind: 'folder', id: fld.id, label: fld.name })
    }
    for (const id of pinnedFileIds) {
      const fl = fileById.get(id)
      if (fl) out.push({ kind: 'file', id: fl.id, label: fl.name })
    }
    return out
  }, [pinnedFolderIds, pinnedFileIds, folderById, fileById])

  if (sharePreviewToken) {
    return (
      <PublicShareView
        token={sharePreviewToken}
        onExitShare={() => {
          setSharePreviewToken(null)
          writeUrlRoute({ folderId: currentFolderId, fileId: selectedFileId })
        }}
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
        const file = fileById.get(parsed.id)
        return file ? { kind: 'file' as const, id: file.id, file } : null
      })()
    : null

  const shareTargetFile = shareFileId ? fileById.get(shareFileId) ?? activeFile : null

  return (
    <div className='flex h-full w-full overflow-hidden bg-[var(--bg)]'>
      {/* Hidden multi-file input */}
      <input
        ref={fileInputRef}
        type='file'
        multiple
        className='hidden'
        onChange={(e) => {
          const list = Array.from(e.target.files || [])
          if (list.length > 0) void handleUploadFiles(list)
          e.target.value = ''
        }}
      />

      {/* Sim Studio Workspace Sidebar */}
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-[var(--border)] border-r bg-[var(--surface-1)] transition-[width] duration-150 md:flex',
          sidebarCollapsed ? 'w-[52px]' : 'w-[228px]'
        )}
      >
        {/* Top Workspace Selector Header */}
        <div
          className={cn(
            'flex min-h-[48px] items-center px-2.5',
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          )}
        >
          {!sidebarCollapsed && (
            <button
              ref={workspaceMenuBtnRef}
              type='button'
              onClick={() => setWorkspaceMenuOpen((o) => !o)}
              className='flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-[var(--surface-hover)]'
            >
              <span className='flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-[var(--surface-4)] text-[11px] font-semibold text-[var(--text-primary)]'>
                {workspaceName.slice(0, 1).toUpperCase() || 'S'}
              </span>
              <span className='min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--text-primary)]'>
                {workspaceName}
              </span>
              <ChevronDown className='size-3.5 shrink-0 text-[var(--text-icon)]' />
            </button>
          )}
          <div className='flex shrink-0 items-center gap-0.5'>
            {!sidebarCollapsed && (
              <button
                type='button'
                aria-label='Quick search'
                title='Quick search (⌘K)'
                onClick={() => setCommandOpen(true)}
                className='flex size-7 items-center justify-center rounded-lg text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              >
                <Search className='size-[14px]' />
              </button>
            )}
            <button
              type='button'
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'}
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              className='flex size-7 items-center justify-center rounded-lg text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
            >
              <PanelLeft className='size-[14px]' />
            </button>
          </div>
        </div>

        <nav className='flex flex-1 flex-col gap-4 overflow-y-auto px-2 py-1.5'>
          {/* Primary Chat & Integrations */}
          <div className='flex flex-col gap-0.5'>
            <button
              type='button'
              title={sidebarCollapsed ? 'New chat' : undefined}
              onClick={() => {
                setActiveChatId(null)
                setChatDraftPrompt('')
                navigateToSection('chat')
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors',
                sidebarCollapsed && 'justify-center px-0',
                (activeSection === 'chat' || activeSection === 'home') && !activeChatId
                  ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
              )}
            >
              <Home className='size-[14px] shrink-0 text-[var(--text-icon)]' />
              {!sidebarCollapsed && <span className='truncate'>New chat</span>}
            </button>
            <button
              type='button'
              title={sidebarCollapsed ? 'Integrations' : undefined}
              onClick={() => {
                setFocusIntegrationId(null)
                navigateToSection('integrations')
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors',
                sidebarCollapsed && 'justify-center px-0',
                activeSection === 'integrations'
                  ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
              )}
            >
              <Blocks className='size-[14px] shrink-0 text-[var(--text-icon)]' />
              {!sidebarCollapsed && <span className='truncate'>Integrations</span>}
            </button>
          </div>

          {/* Chats History */}
          {!sidebarCollapsed && (
            <div className='flex flex-col gap-1'>
              <div className='px-2.5 text-[11px] font-medium text-[var(--text-muted)]'>
                Chats
              </div>
              {chats.length === 0 ? (
                <div className='px-2.5 py-1 text-[12px] text-[var(--text-muted)]'>
                  No chats yet
                </div>
              ) : (
                <div className='flex flex-col gap-0.5'>
                  {chats.slice(0, 10).map((chat) => {
                    const active = activeSection === 'chat' && activeChatId === chat.id
                    return (
                      <div
                        key={chat.id}
                        className={cn(
                          'group flex items-center justify-between gap-1 rounded-lg px-2.5 py-1 text-[12.5px] transition-colors',
                          active
                            ? 'bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                        )}
                      >
                        <button
                          type='button'
                          onClick={() => {
                            setActiveChatId(chat.id)
                            navigateToSection('chat')
                          }}
                          className='min-w-0 flex-1 truncate text-left'
                        >
                          {chat.title}
                        </button>
                        <button
                          type='button'
                          title='Delete chat'
                          onClick={async (e) => {
                            e.stopPropagation()
                            await deleteChatThread(chat.id)
                            if (activeChatId === chat.id) setActiveChatId(null)
                            await refreshChats()
                          }}
                          className='hidden size-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-red-500 group-hover:flex'
                        >
                          <X className='size-3' />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Workspace Section */}
          <div className='flex flex-col gap-0.5'>
            {!sidebarCollapsed && (
              <div className='mb-0.5 px-2.5 text-[11px] font-medium text-[var(--text-muted)]'>
                Workspace
              </div>
            )}
            {[
              {
                id: 'tables' as const,
                label: 'Tables',
                icon: Table2,
                onClick: () => {
                  setSelectedTableId(null)
                  navigateToSection('tables')
                },
              },
              {
                id: 'files' as const,
                label: 'Files',
                icon: Folder,
                onClick: () => navigateToFolder(null),
              },
              {
                id: 'knowledge' as const,
                label: 'Knowledge bases',
                icon: Database,
                onClick: () =>
                  navigateToKnowledge({ folderId: null, kbId: null, docId: null, chunkId: null }),
              },
              {
                id: 'logs' as const,
                label: 'Logs',
                icon: Activity,
                onClick: () => navigateToSection('logs'),
              },
            ].map((item) => {
              const Icon = item.icon
              const isActive = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type='button'
                  title={sidebarCollapsed ? item.label : undefined}
                  onClick={item.onClick}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors',
                    sidebarCollapsed && 'justify-center px-0',
                    isActive
                      ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  <Icon className='size-[14px] shrink-0 text-[var(--text-icon)]' />
                  {!sidebarCollapsed && <span className='truncate'>{item.label}</span>}
                </button>
              )
            })}
          </div>

          {/* Workflows Section */}
          {!sidebarCollapsed && (
            <div className='flex flex-col gap-0.5'>
              <div className='mb-0.5 flex items-center justify-between px-2.5'>
                <span className='text-[11px] font-medium text-[var(--text-muted)]'>
                  Workflows
                </span>
                <div className='flex items-center gap-0.5'>
                  <button
                    ref={workflowsMenuBtnRef}
                    type='button'
                    title='Workflow options'
                    onClick={() => setWorkflowsMenuOpen((o) => !o)}
                    className='flex size-5 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  >
                    <MoreHorizontal className='size-3.5' />
                  </button>
                  <button
                    type='button'
                    title='New Workflow'
                    onClick={async () => {
                      const { workflow } = await createWorkflow({ name: 'Untitled Workflow' })
                      await refreshWorkflows()
                      navigateToSection('workflows', workflow.id)
                    }}
                    className='flex size-5 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  >
                    <Plus className='size-3.5' />
                  </button>
                </div>
              </div>

              <div className='flex flex-col gap-0.5'>
                {workflowFolders.map((fld) => (
                  <div key={fld.id} className='mb-0.5'>
                    <div className='flex items-center gap-2 px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-muted)]'>
                      <Folder className='size-3 shrink-0' />
                      <span className='truncate'>{fld.name}</span>
                    </div>
                    {workflows
                      .filter((w) => w.folderId === fld.id)
                      .map((wf) => (
                        <button
                          key={wf.id}
                          type='button'
                          onClick={() => navigateToSection('workflows', wf.id)}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-lg py-1.5 pr-2.5 pl-6 text-left text-[12.5px] transition-colors',
                            activeSection === 'workflows' &&
                              (activeWorkflowId || workflows[0]?.id) === wf.id
                              ? 'bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                          )}
                        >
                          <span
                            style={{ backgroundColor: wf.color }}
                            className='size-2 shrink-0 rounded-[2px]'
                          />
                          <span className='min-w-0 flex-1 truncate'>{wf.name}</span>
                        </button>
                      ))}
                  </div>
                ))}
                {workflows
                  .filter((w) => !w.folderId)
                  .map((wf) => (
                    <button
                      key={wf.id}
                      type='button'
                      onClick={() => navigateToSection('workflows', wf.id)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors',
                        activeSection === 'workflows' &&
                          (activeWorkflowId || workflows[0]?.id) === wf.id
                          ? 'bg-[var(--surface-active)] font-medium text-[var(--text-primary)]'
                          : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      <span
                        style={{ backgroundColor: wf.color }}
                        className='size-2 shrink-0 rounded-[2px]'
                      />
                      <span className='min-w-0 flex-1 truncate'>{wf.name}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </nav>

        {/* Bottom Profile & Help Footer */}
        <div
          className={cn(
            'flex items-center border-t border-[var(--border)]/60 px-2.5 py-2',
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          )}
        >
          {!sidebarCollapsed && (
            <button
              ref={profileMenuBtnRef}
              type='button'
              onClick={() => setProfileMenuOpen((o) => !o)}
              className='flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-[var(--surface-hover)]'
            >
              <span className='flex size-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#36C5F0] via-[#ECB22E] to-[#E01E5A] text-[9px] font-bold text-white'>
                {(members[0]?.initials || 'AJ').slice(0, 2)}
              </span>
              <span className='min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--text-primary)]'>
                {members[0]?.name || 'Agency Workspace'}
              </span>
            </button>
          )}
          <button
            type='button'
            title='Help & Shortcuts'
            onClick={() => setHelpOpen(true)}
            className='flex size-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          >
            <HelpCircle className='size-[14px]' />
          </button>
        </div>

        {/* Workspace Dropdown Menu */}
        <FloatingMenu
          open={workspaceMenuOpen}
          onOpenChange={setWorkspaceMenuOpen}
          anchorRef={workspaceMenuBtnRef}
          className='w-52'
        >
          <MenuItem
            icon={<Settings />}
            onSelect={() => {
              setWorkspaceMenuOpen(false)
              navigateToSection('settings')
            }}
          >
            Workspace Settings
          </MenuItem>
          <MenuItem
            icon={<LayoutTemplate />}
            onSelect={() => {
              setWorkspaceMenuOpen(false)
              navigateToSection('templates')
            }}
          >
            Templates
          </MenuItem>
          <MenuItem
            icon={<Rocket />}
            onSelect={() => {
              setWorkspaceMenuOpen(false)
              navigateToSection('deployments')
            }}
          >
            Deployments
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            icon={theme === 'dark' ? <Sun /> : <Moon />}
            onSelect={() => {
              setWorkspaceMenuOpen(false)
              setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
            }}
          >
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </MenuItem>
        </FloatingMenu>

        {/* Workflows ··· Menu */}
        <FloatingMenu
          open={workflowsMenuOpen}
          onOpenChange={setWorkflowsMenuOpen}
          anchorRef={workflowsMenuBtnRef}
          className='w-48'
        >
          <MenuItem
            icon={<FolderPlus />}
            onSelect={() => {
              setWorkflowsMenuOpen(false)
              setNewWfFolderOpen(true)
            }}
          >
            New folder
          </MenuItem>
          <MenuItem
            icon={<LayoutTemplate />}
            onSelect={() => {
              setWorkflowsMenuOpen(false)
              navigateToSection('templates')
            }}
          >
            Templates
          </MenuItem>
          <MenuItem
            icon={<Rocket />}
            onSelect={() => {
              setWorkflowsMenuOpen(false)
              navigateToSection('deployments')
            }}
          >
            Deployments
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            icon={<Trash2 />}
            onSelect={() => {
              setWorkflowsMenuOpen(false)
              setTrashOpen(true)
            }}
          >
            Recently Deleted
          </MenuItem>
        </FloatingMenu>

        {/* Profile Footer Menu */}
        <FloatingMenu
          open={profileMenuOpen}
          onOpenChange={setProfileMenuOpen}
          anchorRef={profileMenuBtnRef}
          className='w-48'
        >
          <MenuItem
            icon={<Settings />}
            onSelect={() => {
              setProfileMenuOpen(false)
              navigateToSection('settings')
            }}
          >
            Settings & API Keys
          </MenuItem>
          <MenuItem
            icon={<Trash2 />}
            onSelect={() => {
              setProfileMenuOpen(false)
              setTrashOpen(true)
            }}
          >
            Recently Deleted
          </MenuItem>
          <MenuItem
            icon={theme === 'dark' ? <Sun /> : <Moon />}
            onSelect={() => {
              setProfileMenuOpen(false)
              setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
            }}
          >
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </MenuItem>
        </FloatingMenu>
      </aside>

      {/* Main Resource Area */}
      <main className='relative flex min-w-0 flex-1 flex-col overflow-hidden'>
        {/* Mobile section switcher */}
        <div className='flex items-center justify-between gap-2 overflow-x-auto border-[var(--border)] border-b bg-[var(--surface-1)] px-3 py-1.5 md:hidden'>
          <div className='flex items-center gap-1'>
            {[
              { id: 'chat' as const, label: 'Chat' },
              { id: 'integrations' as const, label: 'Integrations' },
              { id: 'tables' as const, label: 'Tables' },
              { id: 'files' as const, label: 'Files' },
              { id: 'knowledge' as const, label: 'KB' },
              { id: 'logs' as const, label: 'Logs' },
              { id: 'workflows' as const, label: 'Workflows' },
            ].map((tab) => (
              <button
                key={tab.id}
                type='button'
                onClick={() => {
                  if (tab.id === 'files') navigateToFolder(null)
                  else if (tab.id === 'knowledge')
                    navigateToKnowledge({ folderId: null, kbId: null, docId: null, chunkId: null })
                  else navigateToSection(tab.id)
                }}
                className={cn(
                  'rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0',
                  activeSection === tab.id
                    ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-body)]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type='button'
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className='flex size-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
          >
            {theme === 'dark' ? <Sun className='size-[14px]' /> : <Moon className='size-[14px]' />}
          </button>
        </div>

        {activeSection === 'chat' || activeSection === 'home' ? (
          <HomeWorkspace
            ownerDisplayName={members[0]?.name || workspaceName}
            activeChat={chats.find((c) => c.id === activeChatId) || null}
            initialDraft={chatDraftPrompt}
            workflows={workflows}
            tables={tables}
            knowledgeBases={kbSummary.bases}
            files={files}
            onChatUpdated={(updatedChat) => {
              setChats((prev) => {
                const exists = prev.some((c) => c.id === updatedChat.id)
                if (exists) return prev.map((c) => (c.id === updatedChat.id ? updatedChat : c))
                return [updatedChat, ...prev]
              })
            }}
            onSelectChat={(chatId) => {
              setActiveChatId(chatId)
              if (chatId === null) setChatDraftPrompt('')
            }}
            onOpenWorkflow={(wfId) => navigateToSection('workflows', wfId)}
            onOpenTable={(tblId) => {
              setSelectedTableId(tblId)
              navigateToSection('tables')
            }}
            onOpenIntegration={(intId) => {
              setFocusIntegrationId(intId)
              navigateToSection('integrations')
            }}
            onNavigateSection={(sec) => {
              if (sec === 'files') navigateToFolder(null)
              else if (sec === 'knowledge')
                navigateToKnowledge({ folderId: null, kbId: null, docId: null, chunkId: null })
              else navigateToSection(sec)
            }}
            onWorkspaceDataChanged={async () => {
              await Promise.all([refreshWorkflows(), refreshTables(), refreshWorkspace()])
            }}
          />
        ) : activeSection === 'integrations' ? (
          <IntegrationsWorkspace
            integrations={integrations}
            skills={skills}
            initialFocusId={focusIntegrationId}
            onClearFocusId={() => setFocusIntegrationId(null)}
            onIntegrationsChanged={refreshIntegrations}
            onSkillsChanged={refreshSkills}
            onExploreInChat={(seedPrompt) => {
              setActiveChatId(null)
              setChatDraftPrompt(seedPrompt || '')
              navigateToSection('chat')
            }}
            onOpenWorkflow={(wfId) => navigateToSection('workflows', wfId)}
            onWorkflowsChanged={refreshWorkflows}
          />
        ) : activeSection === 'workflows' ? (
          <WorkflowsWorkspace
            workflows={workflows}
            activeWorkflowId={activeWorkflowId}
            knowledgeBases={kbSummary.bases}
            tables={tables}
            files={files}
            onSelectWorkflow={(wfId) => navigateToSection('workflows', wfId)}
            onCreateWorkflow={async () => {
              const { workflow } = await createWorkflow({ name: 'Untitled Workflow' })
              await refreshWorkflows()
              navigateToSection('workflows', workflow.id)
            }}
            onWorkflowsChanged={async () => {
              await refreshWorkflows()
              await refreshTables()
              await refreshWorkspace()
            }}
            onLogCreated={(log) => setLogs((prev) => [log, ...prev])}
          />
        ) : activeSection === 'tables' ? (
          <TablesWorkspace
            tables={tables}
            tableFolders={tableFolders}
            members={members}
            selectedTableId={selectedTableId}
            onSelectTable={setSelectedTableId}
            onTablesChanged={refreshTables}
          />
        ) : activeSection === 'logs' ? (
          <LogsWorkspace logs={logs} onRefreshLogs={refreshLogs} />
        ) : activeSection === 'templates' ? (
          <TemplatesWorkspace
            templates={templates}
            onClonedWorkflow={async (wfId) => {
              await refreshWorkflows()
              navigateToSection('workflows', wfId)
            }}
          />
        ) : activeSection === 'deployments' ? (
          <DeploymentsWorkspace
            workflows={workflows}
            onOpenWorkflow={(wfId) => navigateToSection('workflows', wfId)}
            onWorkflowsChanged={refreshWorkflows}
            onLogCreated={(log) => setLogs((prev) => [log, ...prev])}
          />
        ) : activeSection === 'settings' ? (
          <SettingsWorkspace
            theme={theme}
            onSetTheme={setTheme}
            members={members}
            onWorkspaceNameUpdated={(nextName) => setWorkspaceName(nextName)}
          />
        ) : activeSection === 'knowledge' ? (
          <KnowledgeWorkspace
            members={members}
            route={kbRoute}
            onNavigate={navigateToKnowledge}
            onSummaryChange={setKbSummary}
          />
        ) : selectedFileId ? (
          <Resource>
            <Resource.Header
              icon={Folder}
              breadcrumbs={
                activeFile
                  ? fileDetailBreadcrumbs
                  : [
                      {
                        label: 'Files',
                        icon: Folder,
                        onClick: () => navigateToFolder(null),
                      },
                      { label: 'Loading...', terminal: true },
                    ]
              }
              aside={
                saveStatus !== 'idle' ? (
                  <span className='mr-1 hidden text-xs text-[var(--text-muted)] sm:inline'>
                    {saveStatus === 'saving'
                      ? 'Saving...'
                      : saveStatus === 'saved'
                        ? 'Saved'
                        : 'Save failed'}
                  </span>
                ) : null
              }
              actions={fileHeaderActions}
            />

            {loadingDetail || !selectedFileDetail ? (
              <div className='flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]'>
                Loading file...
              </div>
            ) : (
              <FileViewer
                file={selectedFileDetail.file}
                content={selectedFileDetail.content}
                canEdit
                previewMode={previewMode}
                autoFocus={justCreatedFileId === selectedFileDetail.file.id}
                onDirtyChange={setIsDirty}
                onSaveStatusChange={(st) => setSaveStatus(st)}
                onFileUpdated={(updated) => {
                  setSelectedFileDetail((prev) =>
                    prev ? { ...prev, file: updated } : prev
                  )
                  setFiles((prev) =>
                    prev.map((f) => (f.id === updated.id ? updated : f))
                  )
                }}
                onDeriveTitleFromHeading={(id, title) => void handleDeriveTitle(id, title)}
                onDownload={() =>
                  triggerSingleFileDownload(
                    selectedFileDetail.file.id,
                    selectedFileDetail.file.name
                  )
                }
                saveRef={saveRef}
                discardRef={discardRef}
                enableFind
              />
            )}
          </Resource>
        ) : (
          <div
            className='relative flex h-full flex-col overflow-hidden'
            onDragEnter={handleExternalDragEnter}
            onDragLeave={handleExternalDragLeave}
            onDragOver={handleExternalDragOver}
            onDrop={handleExternalDrop}
          >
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
                icon={Folder}
                title='Files'
                breadcrumbs={listBreadcrumbs}
                breadcrumbDrop={rowDragDrop.breadcrumb}
                actions={[
                  {
                    text: uploading
                      ? `${uploadProgress.completed}/${uploadProgress.total} · ${uploadProgress.pct}%`
                      : 'Upload',
                    icon: Upload,
                    onSelect: () => fileInputRef.current?.click(),
                    disabled: uploading,
                  },
                  {
                    text: 'New folder',
                    icon: FolderPlus,
                    onSelect: () => void handleCreateFolder(),
                  },
                  {
                    text: 'New file',
                    icon: Plus,
                    variant: 'primary',
                    onSelect: () => void handleCreateFile(),
                  },
                ]}
              />

              <Resource.Options
                search={{
                  value: searchTerm,
                  onChange: setSearchTerm,
                  onClearAll: () => setSearchTerm(''),
                  placeholder: 'Search files...',
                }}
                filterTags={filterTags}
                filterActive={
                  typeFilter.length > 0 || sizeFilter.length > 0 || ownerFilter.length > 0
                }
                filterContent={
                  <div className='flex w-[260px] flex-col divide-y divide-[var(--border)]/60 p-2'>
                    <FilterSection
                      title='Type'
                      options={availableTypeOptions}
                      selected={typeFilter}
                      onToggle={(val) =>
                        setTypeFilter((prev) =>
                          prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
                        )
                      }
                    />
                    <FilterSection
                      title='Size'
                      options={[
                        { value: 'small', label: '< 10 KB' },
                        { value: 'medium', label: '10 KB – 1 MB' },
                        { value: 'large', label: '> 1 MB' },
                      ]}
                      selected={sizeFilter}
                      onToggle={(val) =>
                        setSizeFilter((prev) =>
                          prev.includes(val as SizeBucket)
                            ? prev.filter((x) => x !== val)
                            : [...prev, val as SizeBucket]
                        )
                      }
                    />
                    <FilterSection
                      title='Uploaded by'
                      options={members.map((m) => ({ value: m.id, label: m.name }))}
                      selected={ownerFilter}
                      onToggle={(val) =>
                        setOwnerFilter((prev) =>
                          prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
                        )
                      }
                    />
                  </div>
                }
                sort={{
                  options: SORT_OPTIONS,
                  active: sortColumn
                    ? { column: sortColumn, direction: sortDirection }
                    : null,
                  onSort: (col, dir) => {
                    setSortColumn(col)
                    setSortDirection(dir)
                  },
                  onClear: () => setSortColumn(null),
                }}
              />

              <Resource.Table
                columns={isSearching ? SEARCH_COLUMNS : COLUMNS}
                rows={rows}
                selectable={{
                  selectedIds: selectedRowIds,
                  onSelectRow: handleSelectRow,
                  onSelectAll: (checked) => {
                    setSelectedRowIds(checked ? new Set(visibleRowIds) : new Set())
                  },
                  isAllSelected:
                    visibleRowIds.length > 0 &&
                    visibleRowIds.every((id) => selectedRowIds.has(id)),
                }}
                rowDragDrop={rowDragDrop}
                onRowClick={(rowId) => {
                  if (renamingId === rowId) return
                  const parsed = parseFolderedRowId(rowId)
                  if (parsed.kind === 'folder') {
                    navigateToFolder(parsed.id)
                    return
                  }
                  const file = fileById.get(parsed.id)
                  if (file) openFile(file)
                }}
                onRowContextMenu={(e, rowId) => {
                  if (!selectedRowIds.has(rowId)) {
                    setSelectedRowIds(new Set([rowId]))
                  }
                  setRowContextMenu({ open: true, x: e.clientX, y: e.clientY, rowId })
                }}
                emptyState={
                  loadingList ? (
                    <span className='text-sm text-[var(--text-muted)]'>Loading files...</span>
                  ) : isSearching ? (
                    <ResourceNoResults
                      search={searchTerm}
                      filterCount={filterTags.length}
                      onClear={() => {
                        setSearchTerm('')
                        setTypeFilter([])
                        setSizeFilter([])
                        setOwnerFilter([])
                      }}
                    />
                  ) : (
                    <FilesEmptyState
                      onUpload={() => fileInputRef.current?.click()}
                      uploadDisabled={uploading}
                      isFolder={currentFolderId !== null}
                    />
                  )
                }
                overlay={
                  <>
                    {findOpen && (
                      <FindBar
                        ariaLabel='Find in files'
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
                      onDownload={() => void handleBulkDownload()}
                      onMove={(val) => void handleMoveTarget(val)}
                      moveOptions={moveOptions}
                      onDelete={handleBulkDelete}
                      isLoading={deleting || isDownloadingArchive}
                    />

                    {isDraggingOver && (
                      <div className='pointer-events-none absolute inset-0 z-[var(--z-dropdown)] flex flex-col items-center justify-center gap-2 border border-[var(--brand-secondary)] border-dashed bg-[var(--bg)]/95'>
                        <Upload className='size-5 text-[var(--brand-secondary)]' />
                        <div className='flex flex-col gap-0.5 text-center'>
                          <p className='text-[var(--brand-secondary)] text-sm font-medium'>
                            Drop to upload
                          </p>
                          <p className='text-[var(--text-tertiary)] text-xs'>
                            Release files here to add them to this workspace
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                }
              />
            </Resource>
          </div>
        )}
      </main>

      {/* Row Context Menu */}
      {contextMenuItem && (
        <FileRowContextMenu
          isOpen={rowContextMenu.open}
          position={{ x: rowContextMenu.x, y: rowContextMenu.y }}
          onClose={() => setRowContextMenu((s) => ({ ...s, open: false }))}
          isFile={contextMenuItem.kind === 'file'}
          selectedCount={selectedRowIds.size}
          pinned={
            contextMenuItem.kind === 'folder'
              ? pinnedFolderIds.has(contextMenuItem.id)
              : pinnedFileIds.has(contextMenuItem.id)
          }
          moveOptions={moveOptions}
          onOpen={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            if (contextMenuItem.kind === 'folder') navigateToFolder(contextMenuItem.folder.id)
            else openFile(contextMenuItem.file)
          }}
          onCopyLink={
            contextMenuItem.kind === 'file'
              ? () => {
                  const fl = contextMenuItem.file
                  const url = `${window.location.origin}/?${
                    fl.folderId ? `folderId=${fl.folderId}&` : ''
                  }fileId=${fl.id}`
                  void navigator.clipboard.writeText(url).then(() => {
                    toast.success('Copied link to clipboard')
                  })
                  setRowContextMenu((s) => ({ ...s, open: false }))
                }
              : undefined
          }
          onDownload={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            if (selectedRowIds.size > 1) {
              void handleBulkDownload()
            } else if (contextMenuItem.kind === 'folder') {
              void triggerArchiveDownload({ folderIds: [contextMenuItem.folder.id] })
            } else {
              triggerSingleFileDownload(contextMenuItem.file.id, contextMenuItem.file.name)
            }
          }}
          onTogglePin={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            void togglePinItem(contextMenuItem.kind, contextMenuItem.id).then((res) => {
              setPinnedFileIds(new Set(res.pinnedFileIds))
              setPinnedFolderIds(new Set(res.pinnedFolderIds))
            })
          }}
          onRename={() => {
            setRowContextMenu((s) => ({ ...s, open: false }))
            if (contextMenuItem.kind === 'folder') {
              setRenamingId(folderRowId(contextMenuItem.folder.id))
              setRenameValue(contextMenuItem.folder.name)
            } else {
              setRenamingId(contextMenuItem.file.id)
              setRenameValue(contextMenuItem.file.name)
            }
          }}
          onShare={
            contextMenuItem.kind === 'file'
              ? () => {
                  setRowContextMenu((s) => ({ ...s, open: false }))
                  setShareFileId(contextMenuItem.file.id)
                }
              : undefined
          }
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
                fileIds: [],
                folderIds: [contextMenuItem.folder.id],
                name: contextMenuItem.folder.name,
              })
            } else {
              setDeleteTarget({
                fileIds: [contextMenuItem.file.id],
                folderIds: [],
                name: contextMenuItem.file.name,
              })
            }
          }}
        />
      )}

      {/* List Canvas Context Menu */}
      <FilesListContextMenu
        isOpen={listContextMenu.open}
        position={{ x: listContextMenu.x, y: listContextMenu.y }}
        onClose={() => setListContextMenu((s) => ({ ...s, open: false }))}
        onUploadFile={() => {
          setListContextMenu((s) => ({ ...s, open: false }))
          fileInputRef.current?.click()
        }}
        onCreateFolder={() => {
          setListContextMenu((s) => ({ ...s, open: false }))
          void handleCreateFolder()
        }}
        onCreateFile={() => {
          setListContextMenu((s) => ({ ...s, open: false }))
          void handleCreateFile()
        }}
        disableUpload={uploading}
      />

      {/* Modals */}
      <DeleteConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        fileName={deleteTarget?.name}
        fileCount={deleteTarget?.fileIds.length ?? 0}
        folderCount={deleteTarget?.folderIds.length ?? 0}
        onDelete={() => void handleConfirmDelete()}
        isPending={deleting}
      />

      {shareTargetFile && (
        <ShareModal
          open={Boolean(shareFileId)}
          onOpenChange={(open) => !open && setShareFileId(null)}
          fileId={shareTargetFile.id}
          fileName={shareTargetFile.name}
          initialShare={shareTargetFile.share}
          onShareUpdated={(share: ShareRecord) => {
            setFiles((prev) =>
              prev.map((f) => (f.id === share.fileId ? { ...f, share } : f))
            )
            if (selectedFileDetail?.file.id === share.fileId) {
              setSelectedFileDetail((prev) =>
                prev ? { ...prev, file: { ...prev.file, share } } : prev
              )
            }
          }}
          onOpenSharedPreview={(token) => {
            setSharePreviewToken(token)
            writeUrlRoute({ shareToken: token })
          }}
        />
      )}

      <ExtractZipModal
        open={Boolean(extractTarget)}
        onOpenChange={(open) => !open && setExtractTarget(null)}
        fileName={extractTarget?.name}
        isPending={extracting}
        onExtract={async () => {
          if (!extractTarget || extracting) return
          setExtracting(true)
          try {
            const res = await extractArchiveFile(extractTarget.id)
            setExtractTarget(null)
            await refreshWorkspace()
            toast.success(`Extracted ${res.extractedCount} files into "${res.rootFolderName}"`)
            navigateToFolder(res.rootFolderId)
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to extract archive')
          } finally {
            setExtracting(false)
          }
        }}
      />

      <UnsavedChangesModal
        open={showUnsavedModal}
        onOpenChange={setShowUnsavedModal}
        onDiscard={() => {
          discardRef.current?.()
          setShowUnsavedModal(false)
          setIsDirty(false)
          const fn = pendingNavRef.current
          pendingNavRef.current = null
          fn?.()
        }}
      />

      <TrashModal
        open={trashOpen}
        onOpenChange={setTrashOpen}
        items={trashItems}
        onRestore={async (item) => {
          await restoreTrashItem(item.id, item.kind)
          await refreshWorkspace()
          toast.success(`Restored "${item.name}"`)
        }}
        onPermanentDelete={async (item) => {
          await permanentlyDeleteTrashItem(item.id)
          await refreshWorkspace()
          toast.success(`Permanently deleted "${item.name}"`)
        }}
      />

      <CommandPaletteModal
        open={commandOpen}
        onOpenChange={setCommandOpen}
        workflows={workflows}
        tables={tables}
        files={files}
        knowledgeBases={kbSummary.bases}
        integrations={integrations}
        chats={chats}
        onNavigateSection={(sec, wfId) => navigateToSection(sec, wfId)}
        onSelectChat={(chatId) => {
          setActiveChatId(chatId)
          navigateToSection('chat')
        }}
        onSelectTable={(tblId) => {
          setSelectedTableId(tblId)
          navigateToSection('tables')
        }}
        onSelectFile={(fl) => openFile(fl)}
        onSelectKb={(kb) =>
          navigateToKnowledge({ folderId: kb.folderId, kbId: kb.id, docId: null, chunkId: null })
        }
        onSelectIntegration={(intId) => {
          setFocusIntegrationId(intId)
          navigateToSection('integrations')
        }}
      />

      <WorkspaceHelpModal
        open={helpOpen}
        onOpenChange={setHelpOpen}
        onOpenTemplates={() => navigateToSection('templates')}
        onOpenSettings={() => navigateToSection('settings')}
      />

      <Modal
        open={newWfFolderOpen}
        onOpenChange={setNewWfFolderOpen}
        title='New Workflow Folder'
        footer={
          <div className='flex justify-end gap-2'>
            <button
              type='button'
              onClick={() => setNewWfFolderOpen(false)}
              className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)]'
            >
              Cancel
            </button>
            <button
              type='button'
              disabled={!newWfFolderName.trim()}
              onClick={async () => {
                if (!newWfFolderName.trim()) return
                await createWorkflowFolder(newWfFolderName.trim())
                setNewWfFolderName('')
                setNewWfFolderOpen(false)
                await refreshWorkflows()
                toast.success('Created workflow folder')
              }}
              className='rounded-lg bg-[var(--text-primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] disabled:opacity-45 dark:bg-white dark:text-[var(--bg)]'
            >
              Create folder
            </button>
          </div>
        }
      >
        <input
          type='text'
          value={newWfFolderName}
          onChange={(e) => setNewWfFolderName(e.target.value)}
          placeholder='e.g. Support Automation'
          className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none'
        />
      </Modal>
    </div>
  )
}
