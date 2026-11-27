import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { patchFile, type SaveConflictError } from '@/src/api/files-client'
import { PreviewPanel } from '@/src/components/files/viewer/PreviewPanel'
import { Chip } from '@/src/components/ui/Chip'
import type { PreviewMode, SaveStatus, WorkspaceFileRecord } from '@/src/types/files'
import { cn } from '@/src/utils/file-utils'

export const TextEditor = memo(function TextEditor({
  file,
  initialContent,
  canEdit,
  previewMode,
  autoFocus,
  onDirtyChange,
  onSaveStatusChange,
  onFileUpdated,
  saveRef,
  discardRef,
}: {
  file: WorkspaceFileRecord
  initialContent: string
  canEdit: boolean
  previewMode: PreviewMode
  autoFocus?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  onSaveStatusChange?: (status: SaveStatus, retry?: () => Promise<void>) => void
  onFileUpdated?: (file: WorkspaceFileRecord) => void
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>
  discardRef?: React.MutableRefObject<(() => void) | null>
}) {
  const [content, setContent] = useState(initialContent)
  const [savedContent, setSavedContent] = useState(initialContent)
  const [serverUpdatedAt, setServerUpdatedAt] = useState(file.updatedAt)
  const [splitPct, setSplitPct] = useState(50)
  const [isResizing, setIsResizing] = useState(false)
  const [conflict, setConflict] = useState<{
    serverContent: string
    serverUpdatedAt: string
  } | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const contentRef = useRef(content)
  contentRef.current = content
  const serverUpdatedAtRef = useRef(serverUpdatedAt)
  serverUpdatedAtRef.current = serverUpdatedAt

  useEffect(() => {
    setContent(initialContent)
    setSavedContent(initialContent)
    setServerUpdatedAt(file.updatedAt)
  }, [file.id, initialContent, file.updatedAt])

  useEffect(() => {
    if (autoFocus && canEdit) textareaRef.current?.focus()
  }, [autoFocus, canEdit])

  const isDirty = content !== savedContent
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const performSave = useCallback(async () => {
    if (!canEdit) return
    const nextText = contentRef.current
    if (nextText === savedContent) return
    onSaveStatusChange?.('saving')
    try {
      const res = await patchFile(file.id, {
        content: nextText,
        expectedUpdatedAt: serverUpdatedAtRef.current,
      })
      setSavedContent(nextText)
      setServerUpdatedAt(res.file.updatedAt)
      setConflict(null)
      onFileUpdated?.(res.file)
      onSaveStatusChange?.('saved')
    } catch (err) {
      const ce = err as SaveConflictError
      if (ce?.code === 'SAVE_CONFLICT') {
        setConflict({
          serverContent: ce.serverContent,
          serverUpdatedAt: ce.serverUpdatedAt,
        })
      }
      onSaveStatusChange?.('error', performSave)
    }
  }, [canEdit, file.id, savedContent, onFileUpdated, onSaveStatusChange])

  useEffect(() => {
    if (saveRef) saveRef.current = performSave
    if (discardRef) {
      discardRef.current = () => {
        setContent(savedContent)
        setConflict(null)
      }
    }
  }, [saveRef, discardRef, performSave, savedContent])

  useEffect(() => {
    if (!canEdit || !isDirty || conflict) return
    const timer = setTimeout(() => {
      void performSave()
    }, 900)
    return () => clearTimeout(timer)
  }, [content, isDirty, canEdit, conflict, performSave])

  useEffect(() => {
    if (!isResizing) return
    const handleMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const pct = ((e.clientX - rect.left) / rect.width) * 100
      setSplitPct(Math.max(20, Math.min(80, pct)))
    }
    const handleUp = () => setIsResizing(false)
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [isResizing])

  const lines = content.split('\n')

  return (
    <div ref={containerRef} className='flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      {conflict && (
        <div className='flex items-center justify-between gap-3 border-[var(--border)] border-b bg-[var(--surface-3)] px-4 py-2 text-xs'>
          <div className='flex items-center gap-2 text-[var(--text-primary)]'>
            <AlertTriangle className='size-4 text-amber-500' />
            <span>This file was modified elsewhere.</span>
          </div>
          <div className='flex items-center gap-1.5'>
            <Chip
              variant='outline'
              onClick={() => {
                setContent(conflict.serverContent)
                setSavedContent(conflict.serverContent)
                setServerUpdatedAt(conflict.serverUpdatedAt)
                setConflict(null)
              }}
            >
              Load latest
            </Chip>
            <Chip
              variant='primary'
              onClick={async () => {
                setServerUpdatedAt(conflict.serverUpdatedAt)
                serverUpdatedAtRef.current = conflict.serverUpdatedAt
                setConflict(null)
                await performSave()
              }}
            >
              Overwrite
            </Chip>
          </div>
        </div>
      )}

      <div className='flex min-h-0 flex-1 overflow-hidden'>
        {(previewMode === 'editor' || previewMode === 'split') && (
          <div
            style={previewMode === 'split' ? { width: `${splitPct}%` } : undefined}
            className={cn(
              'flex min-h-0 overflow-auto bg-[var(--code-bg)]',
              previewMode === 'editor' && 'flex-1'
            )}
          >
            <div
              aria-hidden='true'
              className='select-none border-[var(--border)]/60 border-r bg-[var(--surface-3)] px-3 py-4 text-right font-mono text-xs leading-[1.6] text-[var(--code-line-number)] tabular-nums'
            >
              {lines.map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              value={content}
              readOnly={!canEdit}
              spellCheck={false}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && canEdit) {
                  e.preventDefault()
                  const el = e.currentTarget
                  const start = el.selectionStart
                  const end = el.selectionEnd
                  const next = content.slice(0, start) + '  ' + content.slice(end)
                  setContent(next)
                  setTimeout(() => {
                    el.setSelectionRange(start + 2, start + 2)
                  }, 0)
                }
              }}
              className='min-h-full w-full flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-[1.6] text-[var(--code-foreground)] outline-hidden'
            />
          </div>
        )}

        {previewMode === 'split' && (
          <div
            role='separator'
            aria-orientation='vertical'
            onMouseDown={() => setIsResizing(true)}
            className={cn(
              'w-1.5 shrink-0 cursor-col-resize border-[var(--border)] border-x bg-[var(--surface-3)] transition-colors hover:bg-[var(--brand-secondary)]/40',
              isResizing && 'bg-[var(--brand-secondary)]'
            )}
          />
        )}

        {(previewMode === 'preview' || previewMode === 'split') && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <PreviewPanel
              content={content}
              mimeType={file.type}
              filename={file.name}
            />
          </div>
        )}
      </div>
    </div>
  )
})
