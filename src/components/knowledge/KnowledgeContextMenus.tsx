import type { ReactNode } from 'react'
import {
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  Folder,
  FolderInput,
  FolderPlus,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
} from 'lucide-react'
import {
  FloatingMenu,
  MenuItem,
  MenuSeparator,
  MenuSub,
} from '@/src/components/ui/OverlayPrimitives'
import { type MoveOptionNode, selectionActionLabel } from '@/src/utils/file-utils'

function renderMoveTree(
  nodes: MoveOptionNode[],
  onMove: (value: string) => void
): ReactNode {
  return nodes.map((node) => {
    if (node.children.length > 0) {
      return (
        <MenuSub key={node.value} icon={<Folder />} label={node.label}>
          <MenuItem icon={<Folder />} onSelect={() => onMove(node.value)}>
            Move into {node.label}
          </MenuItem>
          <MenuSeparator />
          {renderMoveTree(node.children, onMove)}
        </MenuSub>
      )
    }
    return (
      <MenuItem key={node.value} icon={<Folder />} onSelect={() => onMove(node.value)}>
        {node.label}
      </MenuItem>
    )
  })
}

function selectionToggleActionLabel({
  selectedCount,
  enabledCount,
  disabledCount,
  isSelectedItemEnabled,
}: {
  selectedCount: number
  enabledCount: number
  disabledCount: number
  isSelectedItemEnabled: boolean
}): string {
  if (selectedCount <= 1) {
    return isSelectedItemEnabled ? 'Disable' : 'Enable'
  }
  if (enabledCount > 0 && disabledCount === 0) return `Disable (${enabledCount})`
  if (disabledCount > 0 && enabledCount === 0) return `Enable (${disabledCount})`
  return 'Disable'
}

export function KnowledgeBaseContextMenu({
  isOpen,
  position,
  onClose,
  isBase,
  selectedCount,
  pinned,
  moveOptions,
  onOpenInNewTab,
  onViewTags,
  onCopyId,
  onExport,
  onTogglePin,
  onEditOrRename,
  onMove,
  onDelete,
}: {
  isOpen: boolean
  position: { x: number; y: number }
  onClose: () => void
  isBase: boolean
  selectedCount: number
  pinned: boolean
  moveOptions: MoveOptionNode[]
  onOpenInNewTab?: () => void
  onViewTags?: () => void
  onCopyId?: () => void
  onExport?: () => void
  onTogglePin?: () => void
  onEditOrRename?: () => void
  onMove?: (optionValue: string) => void
  onDelete: () => void
}) {
  const isMulti = selectedCount > 1

  return (
    <FloatingMenu
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      anchorPoint={position}
    >
      {!isMulti && onOpenInNewTab && (
        <MenuItem icon={<ExternalLink />} onSelect={onOpenInNewTab}>
          Open in new tab
        </MenuItem>
      )}
      {!isMulti && isBase && onViewTags && (
        <MenuItem icon={<Tag />} onSelect={onViewTags}>
          View tags
        </MenuItem>
      )}
      {!isMulti && isBase && onCopyId && (
        <MenuItem icon={<Copy />} onSelect={onCopyId}>
          Copy ID
        </MenuItem>
      )}
      {!isMulti && isBase && onExport && (
        <MenuItem icon={<Download />} onSelect={onExport}>
          Export
        </MenuItem>
      )}
      {!isMulti && onTogglePin && (
        <MenuItem icon={<Pin />} onSelect={onTogglePin}>
          {pinned ? 'Unpin' : 'Pin'}
        </MenuItem>
      )}
      {!isMulti && onEditOrRename && (
        <MenuItem icon={<Pencil />} onSelect={onEditOrRename}>
          {isBase ? 'Edit' : 'Rename'}
        </MenuItem>
      )}
      {onMove && moveOptions.length > 0 && (
        <MenuSub
          icon={<FolderInput />}
          label={selectionActionLabel('Move', selectedCount, 'Move to')}
        >
          <MenuItem icon={<Database />} onSelect={() => onMove(moveOptions[0].value)}>
            {moveOptions[0].label}
          </MenuItem>
          {moveOptions.length > 1 && <MenuSeparator />}
          {renderMoveTree(moveOptions.slice(1), onMove)}
        </MenuSub>
      )}
      <MenuSeparator />
      <MenuItem icon={<Trash2 />} destructive onSelect={onDelete}>
        {selectionActionLabel('Delete', selectedCount)}
      </MenuItem>
    </FloatingMenu>
  )
}

export function KnowledgeListContextMenu({
  isOpen,
  position,
  onClose,
  onCreateFolder,
  onCreateBase,
}: {
  isOpen: boolean
  position: { x: number; y: number }
  onClose: () => void
  onCreateFolder: () => void
  onCreateBase: () => void
}) {
  return (
    <FloatingMenu
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      anchorPoint={position}
    >
      <MenuItem icon={<FolderPlus />} onSelect={onCreateFolder}>
        New folder
      </MenuItem>
      <MenuItem icon={<Plus />} onSelect={onCreateBase}>
        New base
      </MenuItem>
    </FloatingMenu>
  )
}

export function DocumentContextMenu({
  isOpen,
  position,
  onClose,
  hasDocument,
  enabled,
  isFailed,
  selectedCount,
  enabledCount = 0,
  disabledCount = 0,
  onOpenInNewTab,
  onRename,
  onEditTags,
  onToggleEnabled,
  onRetry,
  onDelete,
  onAddDocument,
}: {
  isOpen: boolean
  position: { x: number; y: number }
  onClose: () => void
  hasDocument: boolean
  enabled: boolean
  isFailed: boolean
  selectedCount: number
  enabledCount?: number
  disabledCount?: number
  onOpenInNewTab?: () => void
  onRename?: () => void
  onEditTags?: () => void
  onToggleEnabled?: () => void
  onRetry?: () => void
  onDelete?: () => void
  onAddDocument?: () => void
}) {
  const isMulti = selectedCount > 1
  const toggleLabel = selectionToggleActionLabel({
    selectedCount,
    enabledCount,
    disabledCount,
    isSelectedItemEnabled: enabled,
  })

  return (
    <FloatingMenu
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      anchorPoint={position}
    >
      {hasDocument ? (
        <>
          {!isMulti && onOpenInNewTab && (
            <MenuItem icon={<ExternalLink />} onSelect={onOpenInNewTab}>
              Open in new tab
            </MenuItem>
          )}
          {!isMulti && onRename && (
            <MenuItem icon={<Pencil />} onSelect={onRename}>
              Rename
            </MenuItem>
          )}
          {!isMulti && onEditTags && (
            <MenuItem icon={<Tag />} onSelect={onEditTags}>
              Tags
            </MenuItem>
          )}
          {onToggleEnabled && (
            <MenuItem icon={<Eye />} onSelect={onToggleEnabled}>
              {toggleLabel}
            </MenuItem>
          )}
          {!isMulti && isFailed && onRetry && (
            <MenuItem icon={<RefreshCw />} onSelect={onRetry}>
              Retry
            </MenuItem>
          )}
          {onDelete && <MenuSeparator />}
          {onDelete && (
            <MenuItem icon={<Trash2 />} destructive onSelect={onDelete}>
              {selectionActionLabel('Delete', selectedCount)}
            </MenuItem>
          )}
        </>
      ) : (
        onAddDocument && (
          <MenuItem icon={<Plus />} onSelect={onAddDocument}>
            New documents
          </MenuItem>
        )
      )}
    </FloatingMenu>
  )
}

export function ChunkContextMenu({
  isOpen,
  position,
  onClose,
  hasChunk,
  enabled,
  isConnectorDocument = false,
  selectedCount,
  enabledCount = 0,
  disabledCount = 0,
  onOpenInNewTab,
  onEdit,
  onCopyContent,
  onToggleEnabled,
  onDelete,
  onAddChunk,
}: {
  isOpen: boolean
  position: { x: number; y: number }
  onClose: () => void
  hasChunk: boolean
  enabled: boolean
  isConnectorDocument?: boolean
  selectedCount: number
  enabledCount?: number
  disabledCount?: number
  onOpenInNewTab?: () => void
  onEdit?: () => void
  onCopyContent?: () => void
  onToggleEnabled?: () => void
  onDelete?: () => void
  onAddChunk?: () => void
}) {
  const isMulti = selectedCount > 1
  const toggleLabel = selectionToggleActionLabel({
    selectedCount,
    enabledCount,
    disabledCount,
    isSelectedItemEnabled: enabled,
  })

  return (
    <FloatingMenu
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      anchorPoint={position}
    >
      {hasChunk ? (
        <>
          {!isMulti && onOpenInNewTab && (
            <MenuItem icon={<ExternalLink />} onSelect={onOpenInNewTab}>
              Open in new tab
            </MenuItem>
          )}
          {!isMulti && onEdit && (
            <MenuItem icon={<Pencil />} onSelect={onEdit}>
              {isConnectorDocument ? 'View' : 'Edit'}
            </MenuItem>
          )}
          {!isMulti && onCopyContent && (
            <MenuItem icon={<Copy />} onSelect={onCopyContent}>
              Copy content
            </MenuItem>
          )}
          {onToggleEnabled && (
            <MenuItem icon={<Eye />} onSelect={onToggleEnabled}>
              {toggleLabel}
            </MenuItem>
          )}
          {onDelete && <MenuSeparator />}
          {onDelete && (
            <MenuItem icon={<Trash2 />} destructive onSelect={onDelete}>
              {selectionActionLabel('Delete', selectedCount)}
            </MenuItem>
          )}
        </>
      ) : (
        onAddChunk && (
          <MenuItem icon={<Plus />} onSelect={onAddChunk}>
            New chunk
          </MenuItem>
        )
      )}
    </FloatingMenu>
  )
}
