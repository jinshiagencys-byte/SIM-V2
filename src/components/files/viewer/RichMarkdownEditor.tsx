import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  AlertTriangle,
  Bold,
  Code,
  Columns2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pencil,
  Pilcrow,
  Quote,
  Table,
} from 'lucide-react'
import { marked } from 'marked'
import { patchFile, type SaveConflictError } from '@/src/api/files-client'
import { FindBar } from '@/src/components/files/FindBar'
import { Chip } from '@/src/components/ui/Chip'
import type { SaveStatus, WorkspaceFileRecord } from '@/src/types/files'
import { cn, isUntitledName } from '@/src/utils/file-utils'

interface SlashCommand {
  title: string
  group: string
  icon: React.ComponentType<{ className?: string }>
  snippet: string
}

const SLASH_COMMANDS: SlashCommand[] = [
  { title: 'Text', group: 'Basic', icon: Pilcrow, snippet: '' },
  { title: 'Heading 1', group: 'Basic', icon: Heading1, snippet: '# ' },
  { title: 'Heading 2', group: 'Basic', icon: Heading2, snippet: '## ' },
  { title: 'Heading 3', group: 'Basic', icon: Heading3, snippet: '### ' },
  { title: 'Bulleted list', group: 'Lists', icon: List, snippet: '- ' },
  { title: 'Numbered list', group: 'Lists', icon: ListOrdered, snippet: '1. ' },
  { title: 'Task list', group: 'Lists', icon: ListChecks, snippet: '- [ ] ' },
  { title: 'Quote', group: 'Blocks', icon: Quote, snippet: '> ' },
  { title: 'Code block', group: 'Blocks', icon: Code, snippet: '```ts\n\n```' },
  {
    title: 'Table',
    group: 'Blocks',
    icon: Table,
    snippet: '| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |',
  },
  { title: 'Divider', group: 'Blocks', icon: Minus, snippet: '\n---\n' },
]

export const RichMarkdownEditor = memo(function RichMarkdownEditor({
  file,
  initialContent,
  readOnly = false,
  autoFocus = false,
  onDirtyChange,
  onSaveStatusChange,
  onFileUpdated,
  onDeriveTitleFromHeading,
  saveRef,
  discardRef,
  enableFind = false,
}: {
  file: WorkspaceFileRecord
  initialContent: string
  readOnly?: boolean
  autoFocus?: boolean
  onDirtyChange?: (dirty: boolean) => void
  onSaveStatusChange?: (status: SaveStatus, retry?: () => Promise<void>) => void
  onFileUpdated?: (file: WorkspaceFileRecord) => void
  onDeriveTitleFromHeading?: (fileId: string, headingText: string) => void
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>
  discardRef?: React.MutableRefObject<(() => void) | null>
  enableFind?: boolean
}) {
  const [content, setContent] = useState(initialContent)
  const [savedContent, setSavedContent] = useState(initialContent)
  const [serverUpdatedAt, setServerUpdatedAt] = useState(file.updatedAt)
  const [viewMode, setViewMode] = useState<'edit' | 'split' | 'preview'>(
    readOnly ? 'preview' : 'split'
  )
  const [conflict, setConflict] = useState<{
    serverContent: string
    serverUpdatedAt: string
  } | null>(null)

  // Slash menu state
  const [slashOpen, setSlashOpen] = useState(false)
  const [slashQuery, setSlashQuery] = useState('')
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashRange, setSlashRange] = useState<{ start: number; end: number } | null>(null)

  // Find bar state
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIdx, setFindIdx] = useState(0)
  const findInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const contentRef = useRef(content)
  contentRef.current = content
  const serverUpdatedAtRef = useRef(serverUpdatedAt)
  serverUpdatedAtRef.current = serverUpdatedAt
  const derivedOnceRef = useRef(false)

  useEffect(() => {
    setContent(initialContent)
    setSavedContent(initialContent)
    setServerUpdatedAt(file.updatedAt)
  }, [file.id, initialContent, file.updatedAt])

  useEffect(() => {
    if (autoFocus && !readOnly) {
      textareaRef.current?.focus()
    }
  }, [autoFocus, readOnly])

  const isDirty = content !== savedContent
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const performSave = useCallback(async () => {
    if (readOnly) return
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

      if (!derivedOnceRef.current && isUntitledName(file.name)) {
        const headingMatch = nextText.match(/^#\s+(.+)$/m)
        if (headingMatch?.[1]?.trim()) {
          derivedOnceRef.current = true
          onDeriveTitleFromHeading?.(file.id, headingMatch[1].trim())
        }
      }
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
  }, [
    readOnly,
    file.id,
    file.name,
    savedContent,
    onFileUpdated,
    onSaveStatusChange,
    onDeriveTitleFromHeading,
  ])

  useEffect(() => {
    if (saveRef) saveRef.current = performSave
    if (discardRef) {
      discardRef.current = () => {
        setContent(savedContent)
        setConflict(null)
      }
    }
  }, [saveRef, discardRef, performSave, savedContent])

  // Autosave debounce (800ms)
  useEffect(() => {
    if (readOnly || !isDirty || conflict) return
    const timer = setTimeout(() => {
      void performSave()
    }, 800)
    return () => clearTimeout(timer)
  }, [content, isDirty, readOnly, conflict, performSave])

  // Cmd/Ctrl+F find-in-document
  useEffect(() => {
    if (!enableFind) return
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFindOpen(true)
        setTimeout(() => findInputRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enableFind])

  const filteredSlash = useMemo(() => {
    const q = slashQuery.trim().toLowerCase()
    if (!q) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter((c) => c.title.toLowerCase().includes(q))
  }, [slashQuery])

  const applyWrap = (prefix: string, suffix = prefix) => {
    const el = textareaRef.current
    if (!el || readOnly) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = content.slice(start, end)
    const next =
      content.slice(0, start) + prefix + (selected || 'text') + suffix + content.slice(end)
    setContent(next)
    setTimeout(() => {
      el.focus()
      const selStart = start + prefix.length
      const selEnd = selStart + (selected ? selected.length : 4)
      el.setSelectionRange(selStart, selEnd)
    }, 0)
  }

  const applyLinePrefix = (prefix: string) => {
    const el = textareaRef.current
    if (!el || readOnly) return
    const start = el.selectionStart
    const lineStart = content.lastIndexOf('\n', start - 1) + 1
    const next = content.slice(0, lineStart) + prefix + content.slice(lineStart)
    setContent(next)
    setTimeout(() => {
      el.focus()
      el.setSelectionRange(start + prefix.length, start + prefix.length)
    }, 0)
  }

  const applySlashCommand = (cmd: SlashCommand) => {
    if (!slashRange) return
    const before = content.slice(0, slashRange.start)
    const after = content.slice(slashRange.end)
    const next = before + cmd.snippet + after
    setContent(next)
    setSlashOpen(false)
    setSlashQuery('')
    setSlashRange(null)
    const cursor = before.length + cmd.snippet.length
    setTimeout(() => {
      textareaRef.current?.focus()
      textareaRef.current?.setSelectionRange(cursor, cursor)
    }, 0)
  }

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase()
    if (!findOpen || !q) return [] as number[]
    const lower = content.toLowerCase()
    const indices: number[] = []
    let pos = 0
    while ((pos = lower.indexOf(q, pos)) !== -1) {
      indices.push(pos)
      pos += q.length
    }
    return indices
  }, [content, findOpen, findQuery])

  const jumpToMatch = (index: number) => {
    if (findMatches.length === 0) return
    const wrapped = ((index % findMatches.length) + findMatches.length) % findMatches.length
    setFindIdx(wrapped)
    const start = findMatches[wrapped]
    const el = textareaRef.current
    if (el && viewMode !== 'preview') {
      el.focus()
      el.setSelectionRange(start, start + findQuery.trim().length)
    }
  }

  const renderedHtml = useMemo(() => {
    return marked.parse(content, { async: false }) as string
  }, [content])

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      {conflict && (
        <div className='flex items-center justify-between gap-3 border-[var(--border)] border-b bg-[var(--surface-3)] px-4 py-2 text-xs'>
          <div className='flex items-center gap-2 text-[var(--text-primary)]'>
            <AlertTriangle className='size-4 text-amber-500' />
            <span>This file was updated elsewhere while you were editing.</span>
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
              Overwrite with mine
            </Chip>
          </div>
        </div>
      )}

      {!readOnly && (
        <div className='flex flex-wrap items-center justify-between gap-2 border-[var(--border)] border-b bg-[var(--surface-1)] px-4 py-1.5'>
          <div className='flex flex-wrap items-center gap-0.5'>
            <ToolbarBtn label='Heading 1' onClick={() => applyLinePrefix('# ')}>
              <Heading1 className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Heading 2' onClick={() => applyLinePrefix('## ')}>
              <Heading2 className='size-[14px]' />
            </ToolbarBtn>
            <div className='mx-1 h-4 w-px bg-[var(--border)]' />
            <ToolbarBtn label='Bold' onClick={() => applyWrap('**')}>
              <Bold className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Italic' onClick={() => applyWrap('*')}>
              <Italic className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Inline code' onClick={() => applyWrap('`')}>
              <Code className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Link' onClick={() => applyWrap('[', '](https://)')}>
              <Link className='size-[14px]' />
            </ToolbarBtn>
            <div className='mx-1 h-4 w-px bg-[var(--border)]' />
            <ToolbarBtn label='Bulleted list' onClick={() => applyLinePrefix('- ')}>
              <List className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Numbered list' onClick={() => applyLinePrefix('1. ')}>
              <ListOrdered className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Checklist' onClick={() => applyLinePrefix('- [ ] ')}>
              <ListChecks className='size-[14px]' />
            </ToolbarBtn>
            <ToolbarBtn label='Quote' onClick={() => applyLinePrefix('> ')}>
              <Quote className='size-[14px]' />
            </ToolbarBtn>
          </div>

          <div className='flex items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-3)] p-0.5'>
            <button
              type='button'
              onClick={() => setViewMode('edit')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                viewMode === 'edit'
                  ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Pencil className='size-3' />
              Write
            </button>
            <button
              type='button'
              onClick={() => setViewMode('split')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                viewMode === 'split'
                  ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Columns2 className='size-3' />
              Split
            </button>
            <button
              type='button'
              onClick={() => setViewMode('preview')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                viewMode === 'preview'
                  ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Eye className='size-3' />
              Read
            </button>
          </div>
        </div>
      )}

      {findOpen && (
        <FindBar
          ariaLabel='Find in document'
          query={findQuery}
          onQueryChange={(q) => {
            setFindQuery(q)
            setFindIdx(0)
          }}
          onNext={() => jumpToMatch(findIdx + 1)}
          onPrev={() => jumpToMatch(findIdx - 1)}
          onClose={() => {
            setFindOpen(false)
            setFindQuery('')
          }}
          count={findMatches.length}
          currentIndex={findIdx}
          inputRef={findInputRef}
        />
      )}

      <div className='flex min-h-0 flex-1 overflow-hidden'>
        {!readOnly && viewMode !== 'preview' && (
          <div
            className={cn(
              'relative flex min-h-0 flex-1 flex-col overflow-hidden',
              viewMode === 'split' && 'border-[var(--border)] border-r'
            )}
          >
            <textarea
              ref={textareaRef}
              value={content}
              placeholder="Write something, or press '/' for commands…"
              onChange={(e) => {
                const val = e.target.value
                setContent(val)
                const caret = e.target.selectionStart
                const lineStart = val.lastIndexOf('\n', caret - 1) + 1
                const lineBeforeCaret = val.slice(lineStart, caret)
                const slashMatch = lineBeforeCaret.match(/^\/([a-z0-9 ]*)$/i)
                if (slashMatch) {
                  setSlashOpen(true)
                  setSlashQuery(slashMatch[1])
                  setSlashIndex(0)
                  setSlashRange({ start: lineStart, end: caret })
                } else {
                  setSlashOpen(false)
                }
              }}
              onKeyDown={(e) => {
                if (slashOpen && filteredSlash.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setSlashIndex((i) => (i + 1) % filteredSlash.length)
                    return
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setSlashIndex((i) => (i - 1 + filteredSlash.length) % filteredSlash.length)
                    return
                  }
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault()
                    applySlashCommand(filteredSlash[slashIndex] || filteredSlash[0])
                    return
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setSlashOpen(false)
                    return
                  }
                }
              }}
              className='h-full w-full flex-1 resize-none bg-[var(--bg)] px-8 py-6 font-mono text-[13.5px] leading-relaxed text-[var(--text-primary)] outline-hidden placeholder:text-[var(--text-muted)]'
            />

            {slashOpen && filteredSlash.length > 0 && (
              <div className='absolute bottom-4 left-8 z-20 max-h-[260px] w-[240px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1.5 shadow-[var(--shadow-medium)]'>
                <div className='px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]'>
                  Insert block
                </div>
                {filteredSlash.map((cmd, idx) => {
                  const Icon = cmd.icon
                  return (
                    <button
                      key={cmd.title}
                      type='button'
                      onClick={() => applySlashCommand(cmd)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors',
                        idx === slashIndex
                          ? 'bg-[var(--surface-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      <Icon className='size-[14px] text-[var(--text-icon)]' />
                      <span className='flex-1 truncate'>{cmd.title}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {(viewMode === 'preview' || viewMode === 'split' || readOnly) && (
          <div className='flex-1 overflow-auto bg-[var(--bg)]'>
            <div
              className='sim-markdown-prose mx-auto max-w-[48rem] px-8 py-6'
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        )}
      </div>
    </div>
  )
})

function ToolbarBtn({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type='button'
      title={label}
      aria-label={label}
      onClick={onClick}
      className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
    >
      {children}
    </button>
  )
}
