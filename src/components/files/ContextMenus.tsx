import { memo, type ReactNode } from 'react'
import {
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderPlus,
  Link,
  Pencil,
  Pin,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react'
import { FloatingMenu, MenuItem, MenuSeparator, MenuSub } from '@/src/components/ui/OverlayPrimitives'
import { type MoveOptionNode, selectionActionLabel } from '@/src/utils/file-utils'

function renderMoveTree(
  nodes: MoveOptionNode[],
  onMove: (optionValue: string) => void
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

export const FileRowContextMenu = memo(function FileRowContextMenu({
  isOpen,
  position,
  onClose,
  onOpen,
  onCopyLink,
  onDownload,
  onRename,
  onDelete,
  onMove,
  onShare,
  onTogglePin,
  pinned,
  moveOptions,
  selectedCount,
  isFile,
}: {
  isOpen: boolean
  position: { x: number; y: number }
  onClose: () => void
  onOpen: () => void
  onCopyLink?: () => void
  onDownload?: () => void
  onRename: () => void
  onDelete: () => void
  onMove?: (optionValue: string) => void
  onShare?: () => void
  onTogglePin: () => void
  pinned: boolean
  moveOptions?: MoveOptionNode[]
  selectedCount: number
  isFile: boolean
}) {
  const isMultiSelect = selectedCount > 1

  return (
    <FloatingMenu
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      anchorPoint={position}
    >
      {!isMultiSelect && (
        <MenuItem icon={<Eye />} onSelect={onOpen}>
          Open
        </MenuItem>
      )}
      {!isMultiSelect && isFile && onCopyLink && (
        <MenuItem icon={<Link />} onSelect={onCopyLink}>
          Copy Link
        </MenuItem>
      )}
      {onDownload && (
        <MenuItem icon={<Download />} onSelect={onDownload}>
          {selectionActionLabel('Download', selectedCount)}
        </MenuItem>
      )}
      {!isMultiSelect && (
        <MenuItem icon={<Pin />} onSelect={onTogglePin}>
          {pinned ? 'Unpin' : 'Pin'}
        </MenuItem>
      )}
      {!isMultiSelect && (
        <MenuItem icon={<Pencil />} onSelect={onRename}>
          Rename
        </MenuItem>
      )}
      {!isMultiSelect && isFile && onShare && (
        <MenuItem icon={<Send />} onSelect={onShare}>
          Share
        </MenuItem>
      )}
      {onMove && moveOptions && moveOptions.length > 0 && (
        <MenuSub icon={<FolderInput />} label={selectionActionLabel('Move', selectedCount, 'Move to')}>
          <MenuItem icon={<Folder />} onSelect={() => onMove(moveOptions[0].value)}>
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
})

export const FilesListContextMenu = memo(function FilesListContextMenu({
  isOpen,
  position,
  onClose,
  onCreateFile,
  onCreateFolder,
  onUploadFile,
  disableUpload,
}: {
  isOpen: boolean
  position: { x: number; y: number }
  onClose: () => void
  onCreateFile: () => void
  onCreateFolder: () => void
  onUploadFile: () => void
  disableUpload?: boolean
}) {
  return (
    <FloatingMenu
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      anchorPoint={position}
    >
      <MenuItem icon={<Upload />} disabled={disableUpload} onSelect={onUploadFile}>
        Upload
      </MenuItem>
      <MenuItem icon={<FolderPlus />} onSelect={onCreateFolder}>
        New folder
      </MenuItem>
      <MenuItem icon={<Plus />} onSelect={onCreateFile}>
        New file
      </MenuItem>
    </FloatingMenu>
  )
})
