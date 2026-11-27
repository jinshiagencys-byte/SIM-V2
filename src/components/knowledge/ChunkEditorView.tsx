import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createDocumentChunk, updateDocumentChunk } from '@/src/api/knowledge-client'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import { Switch } from '@/src/components/ui/Switch'
import type { KnowledgeChunkData } from '@/src/types/knowledge'

const TOKEN_BG_COLORS = [
  'rgba(239, 68, 68, 0.55)',
  'rgba(249, 115, 22, 0.55)',
  'rgba(234, 179, 8, 0.55)',
  'rgba(132, 204, 22, 0.55)',
  'rgba(34, 197, 94, 0.55)',
  'rgba(20, 184, 166, 0.55)',
  'rgba(6, 182, 212, 0.55)',
  'rgba(59, 130, 246, 0.55)',
  'rgba(139, 92, 246, 0.55)',
  'rgba(217, 70, 239, 0.55)',
] as const

function syncTextareaHeight(textarea: HTMLTextAreaElement, scroller: HTMLElement) {
  const { scrollTop } = scroller
  textarea.style.height = 'auto'
  textarea.style.height = `${textarea.scrollHeight}px`
  scroller.scrollTop = scrollTop
}

function tokenizeStrings(text: string): string[] {
  if (!text) return []
  const matches = text.match(/(\s+|[A-Za-z0-9]+(?:'[A-Za-z]+)?|[^\sA-Za-z0-9])/g)
  if (!matches) return []
  const tokens: string[] = []
  for (const part of matches) {
    if (/^\s+$/.test(part) || part.length <= 6) {
      tokens.push(part)
    } else {
      for (let i = 0; i < part.length; i += 5) {
        tokens.push(part.slice(i, i + 5))
      }
    }
  }
  return tokens
}

function estimateAccurateTokenCount(text: string): number {
  if (!text.trim()) return 0
  return Math.max(1, tokenizeStrings(text).length)
}

export function ChunkEditorView({
  mode = 'edit',
  chunk,
  documentId,
  baseId,
  canEdit,
  isConnectorDocument = false,
  maxChunkSize,
  onDirtyChange,
  onSaveStatusChange,
  saveRef,
  discardRef,
  onCreated,
  onChunkUpdated,
}: {
  mode?: 'edit' | 'create'
  chunk?: KnowledgeChunkData
  documentId: string
  baseId: string
  canEdit: boolean
  isConnectorDocument?: boolean
  maxChunkSize?: number
  onDirtyChange: (isDirty: boolean) => void
  onSaveStatusChange?: (status: 'idle' | 'saving' | 'saved' | 'error') => void
  saveRef: React.MutableRefObject<(() => Promise<void>) | null>
  discardRef?: React.MutableRefObject<(() => void) | null>
  onCreated?: (chunk: KnowledgeChunkData) => void
  onChunkUpdated?: (updated: KnowledgeChunkData) => void
}) {
  const toast = useToast()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const preservedScrollTopRef = useRef(0)

  const isCreateMode = mode === 'create'
  const chunkContent = chunk?.content ?? ''
  const [editedContent, setEditedContent] = useState(isCreateMode ? '' : chunkContent)
  const [savedContent, setSavedContent] = useState(chunkContent)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [tokenizerOn, setTokenizerOn] = useState(false)
  const [hoveredTokenIndex, setHoveredTokenIndex] = useState<number | null>(null)
  const editedContentRef = useRef(editedContent)
  editedContentRef.current = editedContent

  useEffect(() => {
    if (isCreateMode) {
      setEditedContent('')
      setSavedContent('')
      setSaveStatus('idle')
      onDirtyChange(false)
      onSaveStatusChange?.('idle')
      return
    }
    setEditedContent(chunkContent)
    setSavedContent(chunkContent)
    setSaveStatus('idle')
    onDirtyChange(false)
    onSaveStatusChange?.('idle')
  }, [isCreateMode, chunk?.id, chunkContent, onDirtyChange, onSaveStatusChange])

  useEffect(() => {
    if (isCreateMode && textareaRef.current) {
      textareaRef.current.focus()
    }
  }, [isCreateMode])

  const handleSave = useCallback(async () => {
    const content = editedContentRef.current
    const trimmed = content.trim()
    if (trimmed.length === 0) {
      toast.error('Content cannot be empty')
      setSaveStatus('error')
      onSaveStatusChange?.('error')
      return
    }
    if (trimmed.length > 10000) {
      toast.error('Content exceeds maximum length (10,000 characters)')
      setSaveStatus('error')
      onSaveStatusChange?.('error')
      return
    }

    setSaveStatus('saving')
    onSaveStatusChange?.('saving')
    try {
      if (isCreateMode) {
        const res = await createDocumentChunk(baseId, documentId, {
          content: trimmed,
          enabled: true,
        })
        setSaveStatus('saved')
        onSaveStatusChange?.('saved')
        onDirtyChange(false)
        onCreated?.(res.chunk)
      } else if (chunk?.id) {
        const res = await updateDocumentChunk(baseId, documentId, chunk.id, {
          content: trimmed,
        })
        setSavedContent(content)
        setSaveStatus('saved')
        onSaveStatusChange?.('saved')
        onDirtyChange(false)
        onChunkUpdated?.(res.chunk)
      }
    } catch (err) {
      setSaveStatus('error')
      onSaveStatusChange?.('error')
      toast.error(err instanceof Error ? err.message : 'Failed to save chunk')
    }
  }, [
    isCreateMode,
    baseId,
    documentId,
    chunk?.id,
    onCreated,
    onChunkUpdated,
    onDirtyChange,
    onSaveStatusChange,
    toast,
  ])

  const isDirty = isCreateMode
    ? editedContent.trim().length > 0
    : editedContent !== savedContent

  useEffect(() => {
    onDirtyChange(isDirty)
    if (isDirty && saveStatus === 'saved') {
      setSaveStatus('idle')
      onSaveStatusChange?.('idle')
    }
  }, [isDirty, saveStatus, onDirtyChange, onSaveStatusChange])

  useEffect(() => {
    saveRef.current = handleSave
    if (discardRef) {
      discardRef.current = () => {
        setEditedContent(savedContent)
        setSaveStatus('idle')
        onSaveStatusChange?.('idle')
        onDirtyChange(false)
      }
    }
    return () => {
      saveRef.current = null
    }
  }, [handleSave, savedContent, onDirtyChange, onSaveStatusChange, saveRef, discardRef])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (canEdit && !isConnectorDocument && isDirty) {
          void handleSave()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [canEdit, isConnectorDocument, isDirty, handleSave])

  const handleTokenizerChange = useCallback((value: boolean) => {
    preservedScrollTopRef.current = scrollRef.current?.scrollTop ?? 0
    setTokenizerOn(value)
  }, [])

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    const scroller = scrollRef.current
    if (!textarea || !scroller) return
    syncTextareaHeight(textarea, scroller)
  }, [editedContent, tokenizerOn])

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    const scroller = scrollRef.current
    if (!textarea || !scroller) return
    const observer = new ResizeObserver(() => syncTextareaHeight(textarea, scroller))
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [tokenizerOn])

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = preservedScrollTopRef.current
  }, [tokenizerOn])

  const tokenStrings = useMemo(() => {
    if (!tokenizerOn || !editedContent) return []
    return tokenizeStrings(editedContent)
  }, [editedContent, tokenizerOn])

  const tokenCount = useMemo(() => {
    if (!editedContent) return 0
    if (tokenizerOn) return tokenStrings.length
    return estimateAccurateTokenCount(editedContent)
  }, [editedContent, tokenizerOn, tokenStrings])

  const effectiveCanEdit = canEdit && !isConnectorDocument

  return (
    <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
      <div
        ref={scrollRef}
        role='group'
        aria-label='Chunk content editor'
        className='min-h-0 flex-1 cursor-text overflow-y-auto [scrollbar-gutter:stable_both-edges]'
        onClick={(e) => {
          if (e.target === e.currentTarget) textareaRef.current?.focus()
        }}
      >
        {tokenizerOn ? (
          <div className='mx-auto min-h-full w-full max-w-[48rem] cursor-default whitespace-pre-wrap break-words px-8 py-6 font-sans text-[var(--text-body)] text-sm'>
            {tokenStrings.map((token, index) => (
              <span
                key={index}
                style={{ backgroundColor: TOKEN_BG_COLORS[index % TOKEN_BG_COLORS.length] }}
                onMouseEnter={() => setHoveredTokenIndex(index)}
                onMouseLeave={() => setHoveredTokenIndex(null)}
              >
                {token}
              </span>
            ))}
          </div>
        ) : (
          <textarea
            ref={textareaRef}
            value={editedContent}
            onChange={(e) => setEditedContent(e.target.value)}
            placeholder={
              isCreateMode
                ? 'Enter the content for this chunk...'
                : effectiveCanEdit
                  ? 'Enter chunk content...'
                  : isConnectorDocument
                    ? 'This chunk is synced from a connector and cannot be edited'
                    : 'Read-only view'
            }
            className='mx-auto block min-h-full w-full max-w-[48rem] resize-none overflow-hidden border-0 bg-transparent px-8 py-6 font-sans text-[var(--text-body)] text-sm outline-hidden placeholder:text-[var(--text-subtle)]'
            disabled={!effectiveCanEdit}
            readOnly={!effectiveCanEdit}
            spellCheck={false}
          />
        )}
      </div>

      <div className='flex shrink-0 items-center justify-between border-[var(--border)] border-t px-6 py-2.5'>
        <div className='flex items-center gap-2'>
          <span className='text-[var(--text-secondary)] text-caption'>Tokenizer</span>
          <Switch checked={tokenizerOn} onCheckedChange={handleTokenizerChange} />
          {tokenizerOn && hoveredTokenIndex !== null && (
            <span className='text-[var(--text-tertiary)] text-caption'>
              Token #{hoveredTokenIndex + 1}
            </span>
          )}
        </div>
        <span className='text-[var(--text-secondary)] text-caption'>
          {tokenCount.toLocaleString()}
          {maxChunkSize !== undefined && `/${maxChunkSize.toLocaleString()}`} tokens
        </span>
      </div>
    </div>
  )
}
