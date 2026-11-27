import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  Database,
  FolderOpen,
  GitBranch,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  addConnectorToBase,
  addDocumentsToBase,
  createKnowledgeBase,
  createTagDefinition,
  deleteConnector,
  deleteTagDefinition,
  syncConnector,
  updateKnowledgeBase,
  updateKnowledgeDocument,
} from '@/src/api/knowledge-client'
import { Chip } from '@/src/components/ui/Chip'
import {
  ChipConfirmModal,
  ChipModal,
  ChipModalBody,
  ChipModalError,
  ChipModalFooter,
  ChipModalHeader,
  useToast,
} from '@/src/components/ui/OverlayPrimitives'
import type {
  ChunkingConfig,
  ChunkingStrategy,
  ConnectorType,
  KnowledgeBaseData,
  KnowledgeDocumentData,
  TagFieldType,
} from '@/src/types/knowledge'
import { cn, formatFileSize, formatRelativeTime } from '@/src/utils/file-utils'

const ACCEPT_ATTRIBUTE =
  '.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.md,.markdown,.ppt,.pptx,.html,.jsonl,.json,.yaml,.yml'

const STRATEGY_OPTIONS: Array<{ value: ChunkingStrategy; label: string }> = [
  { value: 'auto', label: 'Auto (detect from content)' },
  { value: 'text', label: 'Text (word boundary splitting)' },
  { value: 'recursive', label: 'Recursive (configurable separators)' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'token', label: 'Token (fixed-size)' },
  { value: 'regex', label: 'Regex (custom pattern)' },
]

function ModalField({
  title,
  hint,
  error,
  children,
}: {
  title?: ReactNode
  hint?: string
  error?: string | null
  children: ReactNode
}) {
  return (
    <div className='flex flex-col gap-1.5'>
      {title && (
        <label className='text-[var(--text-body)] text-caption font-medium'>{title}</label>
      )}
      {children}
      {error ? (
        <p className='text-[var(--text-error)] text-xs'>{error}</p>
      ) : hint ? (
        <p className='text-[var(--text-muted)] text-xs'>{hint}</p>
      ) : null}
    </div>
  )
}

export function CreateBaseModal({
  open,
  onOpenChange,
  folderId,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  folderId?: string | null
  onCreated: (base: KnowledgeBaseData) => void
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [minChunkSize, setMinChunkSize] = useState(100)
  const [maxChunkSize, setMaxChunkSize] = useState(1024)
  const [overlapSize, setOverlapSize] = useState(200)
  const [strategy, setStrategy] = useState<ChunkingStrategy>('auto')
  const [regexPattern, setRegexPattern] = useState('')
  const [regexStrictBoundaries, setRegexStrictBoundaries] = useState(false)
  const [customSeparators, setCustomSeparators] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setName('')
    setDescription('')
    setMinChunkSize(100)
    setMaxChunkSize(1024)
    setOverlapSize(200)
    setStrategy('auto')
    setRegexPattern('')
    setRegexStrictBoundaries(false)
    setCustomSeparators('')
    setFiles([])
    setError(null)
  }, [open])

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen && submitting) return
    onOpenChange(nextOpen)
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (submitting) return
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Name is required')
      return
    }
    if (minChunkSize < 1 || minChunkSize >= maxChunkSize * 4) {
      setError('Min chunk size (characters) must be less than max chunk size (tokens × 4)')
      return
    }
    if (overlapSize >= maxChunkSize) {
      setError('Overlap must be less than max chunk size')
      return
    }
    if (strategy === 'regex' && !regexPattern.trim()) {
      setError('Regex pattern is required when using the regex strategy')
      return
    }

    setSubmitting(true)
    setError(null)
    const chunkingConfig: ChunkingConfig = {
      strategy,
      minChunkSize: Math.max(1, Number(minChunkSize) || 100),
      maxChunkSize: Math.max(100, Number(maxChunkSize) || 1024),
      overlapSize: Math.max(0, Number(overlapSize) || 0),
      customSeparators:
        strategy === 'recursive' && customSeparators.trim() ? customSeparators.trim() : undefined,
      regexPattern: strategy === 'regex' && regexPattern.trim() ? regexPattern.trim() : undefined,
      regexStrictBoundaries: strategy === 'regex' ? regexStrictBoundaries : undefined,
    }

    try {
      const res = await createKnowledgeBase({
        name: trimmedName,
        description: description.trim(),
        folderId: folderId ?? null,
        chunkingConfig,
      })
      if (files.length > 0) {
        await addDocumentsToBase(res.knowledgeBase.id, { files })
      }
      onCreated(res.knowledgeBase)
      onOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create knowledge base'
      setError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={handleClose} srTitle='Create Knowledge Base' size='lg'>
      <ChipModalHeader onClose={() => handleClose(false)} closeDisabled={submitting}>
        Create Knowledge Base
      </ChipModalHeader>
      <form onSubmit={(e) => void handleSubmit(e)} className='flex min-h-0 flex-1 flex-col'>
        <ChipModalBody>
          <ModalField title='Name'>
            <input
              type='text'
              autoFocus
              required
              maxLength={100}
              autoComplete='off'
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              placeholder='Enter knowledge base name'
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>

          <ModalField title='Description'>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder='Describe this knowledge base (optional)'
              className='w-full resize-none rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 py-2 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>

          <div className='grid grid-cols-2 gap-3'>
            <ModalField title='Min Chunk Size (characters)'>
              <input
                type='number'
                min={1}
                max={2000}
                step={1}
                value={minChunkSize}
                onChange={(e) => setMinChunkSize(Number(e.target.value))}
                placeholder='100'
                className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm tabular-nums outline-hidden focus:border-[var(--brand-secondary)]'
              />
            </ModalField>
            <ModalField title='Max Chunk Size (tokens)'>
              <input
                type='number'
                min={100}
                max={4000}
                step={1}
                value={maxChunkSize}
                onChange={(e) => setMaxChunkSize(Number(e.target.value))}
                placeholder='1024'
                className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm tabular-nums outline-hidden focus:border-[var(--brand-secondary)]'
              />
            </ModalField>
          </div>

          <ModalField
            title='Overlap (tokens)'
            hint='1 token ≈ 4 characters. Max chunk size and overlap are in tokens.'
          >
            <input
              type='number'
              min={0}
              max={500}
              step={1}
              value={overlapSize}
              onChange={(e) => setOverlapSize(Number(e.target.value))}
              placeholder='200'
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm tabular-nums outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>

          <ModalField
            title='Chunking Strategy'
            hint='Auto detects the best strategy based on file content type.'
          >
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as ChunkingStrategy)}
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            >
              {STRATEGY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </ModalField>

          {strategy === 'regex' && (
            <>
              <ModalField
                title='Regex Pattern'
                hint='Text will be split at each match of this regex pattern.'
              >
                <input
                  type='text'
                  value={regexPattern}
                  onChange={(e) => setRegexPattern(e.target.value)}
                  placeholder='e.g. \n\n or (?<=\})\s*(?=\{)'
                  className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 font-mono text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
                />
              </ModalField>
              <ModalField
                title='Chunk Boundaries'
                hint='Preserve boundaries exactly. Recommended when each match is a discrete record (e.g. one QA pair per chunk).'
              >
                <label className='flex cursor-pointer items-center gap-2'>
                  <input
                    type='checkbox'
                    checked={regexStrictBoundaries}
                    onChange={(e) => setRegexStrictBoundaries(e.target.checked)}
                    className='size-3.5 accent-[var(--text-primary)]'
                  />
                  <span className='text-[var(--text-primary)] text-sm'>
                    Each match is its own chunk (don&apos;t merge)
                  </span>
                </label>
              </ModalField>
            </>
          )}

          {strategy === 'recursive' && (
            <ModalField
              title='Custom Separators (optional)'
              hint='Comma-separated list of delimiters in priority order. Leave empty for default separators.'
            >
              <input
                type='text'
                value={customSeparators}
                onChange={(e) => setCustomSeparators(e.target.value)}
                placeholder='e.g. \n\n, \n, . ,  '
                className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 font-mono text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
              />
            </ModalField>
          )}

          <ModalField
            title='Upload Documents'
            hint='PDF, DOC, DOCX, TXT, CSV, XLS, XLSX, MD, PPT, PPTX, HTML, JSONL (max 20 files, 100MB each, 500MB total)'
          >
            <input
              ref={fileInputRef}
              type='file'
              multiple
              accept={ACCEPT_ATTRIBUTE}
              className='hidden'
              onChange={(e) => {
                const picked = Array.from(e.target.files || [])
                if (picked.length > 0) setFiles((prev) => [...prev, ...picked])
                e.target.value = ''
              }}
            />
            <button
              type='button'
              onDragOver={(e) => {
                e.preventDefault()
                e.dataTransfer.dropEffect = 'copy'
              }}
              onDrop={(e) => {
                e.preventDefault()
                const dropped = Array.from(e.dataTransfer.files || [])
                if (dropped.length > 0) setFiles((prev) => [...prev, ...dropped])
              }}
              onClick={() => fileInputRef.current?.click()}
              className='flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-sm border border-[var(--border-1)] border-dashed bg-[var(--surface-2)] px-4 py-5 text-center transition-colors hover:bg-[var(--surface-hover)]'
            >
              <Upload className='size-4 text-[var(--text-icon)]' />
              <span className='text-[var(--text-primary)] text-caption'>
                Click to upload or drag and drop
              </span>
            </button>
          </ModalField>

          {files.length > 0 && (
            <ModalField title='Selected Files'>
              <div className='space-y-2'>
                {files.map((file, index) => (
                  <div
                    key={`${file.name}-${file.size}-${index}`}
                    className='flex items-center gap-2 rounded-sm border border-[var(--border)] p-2'
                  >
                    <span className='min-w-0 flex-1 truncate text-caption' title={file.name}>
                      {file.name}
                    </span>
                    <span className='shrink-0 text-[var(--text-muted)] text-xs'>
                      {formatFileSize(file.size)}
                    </span>
                    <button
                      type='button'
                      aria-label='Remove file'
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                      disabled={submitting}
                      className='flex size-4 shrink-0 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    >
                      <X className='size-3.5' />
                    </button>
                  </div>
                ))}
              </div>
            </ModalField>
          )}

          <ChipModalError>{error}</ChipModalError>
        </ChipModalBody>
        <ChipModalFooter
          onCancel={() => handleClose(false)}
          cancelDisabled={submitting}
          primaryAction={{
            type: 'submit',
            label: submitting ? 'Creating...' : 'Create',
            disabled: submitting || !name.trim(),
          }}
        />
      </form>
    </ChipModal>
  )
}

export function EditKnowledgeBaseModal({
  open,
  onOpenChange,
  base,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  base: KnowledgeBaseData
  onSaved: (updated: KnowledgeBaseData) => void
}) {
  const toast = useToast()
  const [name, setName] = useState(base.name)
  const [description, setDescription] = useState(base.description || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(base.name)
    setDescription(base.description || '')
    setError(null)
  }, [open, base.name, base.description])

  const isDirty = name !== base.name || description !== (base.description || '')

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!name.trim() || !isDirty || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await updateKnowledgeBase(base.id, {
        name: name.trim(),
        description: description.trim(),
      })
      onSaved(res.knowledgeBase)
      onOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update knowledge base'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle='Edit Knowledge Base'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>Edit Knowledge Base</ChipModalHeader>
      <form onSubmit={(e) => void handleSubmit(e)} className='flex min-h-0 flex-1 flex-col'>
        <ChipModalBody>
          <ModalField title='Name'>
            <input
              type='text'
              autoFocus
              required
              maxLength={100}
              autoComplete='off'
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              placeholder='Enter knowledge base name'
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>

          <ModalField title='Description'>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder='Describe this knowledge base (optional)'
              className='w-full resize-none rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 py-2 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>

          <ModalField title='Chunking Configuration'>
            <div className='grid grid-cols-3 gap-2'>
              <div className='rounded-sm border border-[var(--border-1)] bg-[var(--surface-2)] px-2.5 py-2'>
                <p className='text-[var(--text-tertiary)] text-xs leading-tight'>Max Size</p>
                <p className='text-[var(--text-primary)] text-sm'>
                  {base.chunkingConfig.maxChunkSize.toLocaleString()}
                  <span className='ml-0.5 text-[var(--text-tertiary)] text-xs'>tokens</span>
                </p>
              </div>
              <div className='rounded-sm border border-[var(--border-1)] bg-[var(--surface-2)] px-2.5 py-2'>
                <p className='text-[var(--text-tertiary)] text-xs leading-tight'>Min Size</p>
                <p className='text-[var(--text-primary)] text-sm'>
                  {base.chunkingConfig.minChunkSize.toLocaleString()}
                  <span className='ml-0.5 text-[var(--text-tertiary)] text-xs'>chars</span>
                </p>
              </div>
              <div className='rounded-sm border border-[var(--border-1)] bg-[var(--surface-2)] px-2.5 py-2'>
                <p className='text-[var(--text-tertiary)] text-xs leading-tight'>Overlap</p>
                <p className='text-[var(--text-primary)] text-sm'>
                  {base.chunkingConfig.overlapSize.toLocaleString()}
                  <span className='ml-0.5 text-[var(--text-tertiary)] text-xs'>tokens</span>
                </p>
              </div>
            </div>
          </ModalField>

          <ChipModalError>{error}</ChipModalError>
        </ChipModalBody>
        <ChipModalFooter
          onCancel={() => onOpenChange(false)}
          cancelDisabled={saving}
          primaryAction={{
            type: 'submit',
            label: saving ? 'Saving...' : 'Save',
            disabled: !name.trim() || !isDirty || saving,
          }}
        />
      </form>
    </ChipModal>
  )
}

export function RenameDocumentModal({
  open,
  onOpenChange,
  documentId,
  initialName,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  initialName: string
  onSave: (documentId: string, newName: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(initialName)
    setError(null)
  }, [open, initialName])

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Name is required')
      return
    }
    if (trimmed === initialName) {
      onOpenChange(false)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(documentId, trimmed)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename document')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle='Rename Document'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>Rename Document</ChipModalHeader>
      <form onSubmit={(e) => void handleSubmit(e)} className='flex min-h-0 flex-1 flex-col'>
        <ChipModalBody>
          <ModalField title='Name'>
            <input
              type='text'
              autoFocus
              required
              maxLength={255}
              autoComplete='off'
              disabled={saving}
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              placeholder='Enter document name'
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>
          <ChipModalError>{error}</ChipModalError>
        </ChipModalBody>
        <ChipModalFooter
          onCancel={() => onOpenChange(false)}
          cancelDisabled={saving}
          primaryAction={{
            type: 'submit',
            label: saving ? 'Renaming...' : 'Rename',
            disabled: saving || !name.trim() || name.trim() === initialName,
          }}
        />
      </form>
    </ChipModal>
  )
}

export function DeleteKnowledgeBaseModal({
  open,
  onOpenChange,
  knowledgeBaseName,
  isDeleting,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  knowledgeBaseName?: string
  isDeleting: boolean
  onConfirm: () => void
}) {
  return (
    <ChipConfirmModal
      open={open}
      onOpenChange={onOpenChange}
      srTitle='Delete Knowledge Base'
      title='Delete Knowledge Base'
      text={
        knowledgeBaseName
          ? [
              'Are you sure you want to delete ',
              { text: knowledgeBaseName, bold: true },
              '? ',
              {
                text: 'All associated documents, chunks, and embeddings will be removed.',
                error: true,
              },
              ' You can restore it from Recently Deleted in Settings.',
            ]
          : [
              'Are you sure you want to delete this knowledge base? ',
              {
                text: 'All associated documents, chunks, and embeddings will be removed.',
                error: true,
              },
              ' You can restore it from Recently Deleted in Settings.',
            ]
      }
      confirm={{
        label: 'Delete',
        onClick: onConfirm,
        pending: isDeleting,
        pendingLabel: 'Deleting...',
      }}
    />
  )
}

export function AddDocumentsModal({
  open,
  onOpenChange,
  baseId,
  onAdded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  baseId: string
  onAdded: (docs: KnowledgeDocumentData[]) => void
}) {
  const toast = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setFiles([])
    setError(null)
  }, [open])

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen && uploading) return
    onOpenChange(nextOpen)
  }

  const handleUpload = async () => {
    if (files.length === 0 || uploading) return
    setUploading(true)
    setError(null)
    try {
      const res = await addDocumentsToBase(baseId, { files })
      onAdded(res.documents)
      onOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to upload documents'
      setError(msg)
      toast.error(msg)
    } finally {
      setUploading(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={handleClose} srTitle='New Documents' size='md'>
      <ChipModalHeader onClose={() => handleClose(false)} closeDisabled={uploading}>
        New Documents
      </ChipModalHeader>
      <ChipModalBody>
        <ModalField
          title='Upload Documents'
          hint='PDF, DOC, DOCX, TXT, CSV, XLS, XLSX, MD, PPT, PPTX, HTML, JSONL (max 20 files, 100MB each, 500MB total)'
        >
          <input
            ref={fileInputRef}
            type='file'
            multiple
            accept={ACCEPT_ATTRIBUTE}
            className='hidden'
            onChange={(e) => {
              const picked = Array.from(e.target.files || [])
              if (picked.length > 0) setFiles((prev) => [...prev, ...picked])
              e.target.value = ''
            }}
          />
          <button
            type='button'
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
            }}
            onDrop={(e) => {
              e.preventDefault()
              const dropped = Array.from(e.dataTransfer.files || [])
              if (dropped.length > 0) setFiles((prev) => [...prev, ...dropped])
            }}
            onClick={() => fileInputRef.current?.click()}
            className='flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-sm border border-[var(--border-1)] border-dashed bg-[var(--surface-2)] px-4 py-6 text-center transition-colors hover:bg-[var(--surface-hover)]'
          >
            <Upload className='size-4 text-[var(--text-icon)]' />
            <span className='text-[var(--text-primary)] text-caption'>
              Click to upload or drag and drop
            </span>
          </button>
        </ModalField>

        {files.length > 0 && (
          <ModalField title='Selected Files'>
            <div className='flex flex-col gap-2'>
              {files.map((file, index) => (
                <div
                  key={`${file.name}-${file.size}-${index}`}
                  className='flex items-center gap-2 rounded-sm border border-[var(--border)] p-2'
                >
                  <span className='min-w-0 flex-1 truncate text-caption' title={file.name}>
                    {file.name}
                  </span>
                  <span className='shrink-0 text-[var(--text-muted)] text-xs'>
                    {formatFileSize(file.size)}
                  </span>
                  {uploading ? (
                    <Loader2 className='size-4 shrink-0 animate-spin text-[var(--text-muted)]' />
                  ) : (
                    <button
                      type='button'
                      aria-label='Remove file'
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                      className='flex size-4 shrink-0 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    >
                      <X className='size-3.5' />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </ModalField>
        )}

        <ChipModalError>{error}</ChipModalError>
      </ChipModalBody>
      <ChipModalFooter
        onCancel={() => handleClose(false)}
        cancelDisabled={uploading}
        primaryAction={{
          label: uploading ? 'Uploading...' : 'Upload',
          onClick: () => void handleUpload(),
          disabled: files.length === 0 || uploading,
        }}
      />
    </ChipModal>
  )
}

export function BaseTagsModal({
  open,
  onOpenChange,
  base,
  documents = [],
  onUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  base: KnowledgeBaseData
  documents?: KnowledgeDocumentData[]
  onUpdated: (tagDefinitions: KnowledgeBaseData['tagDefinitions']) => void
}) {
  const toast = useToast()
  const [isCreating, setIsCreating] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [fieldType, setFieldType] = useState<TagFieldType>('text')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) {
      setIsCreating(false)
      setDisplayName('')
      setFieldType('text')
    }
  }, [open])

  const conflict =
    displayName.trim().length > 0 &&
    base.tagDefinitions.some(
      (t) => t.displayName.toLowerCase() === displayName.trim().toLowerCase()
    )

  const handleAdd = async () => {
    if (!displayName.trim() || conflict || busy) return
    setBusy(true)
    try {
      const res = await createTagDefinition(base.id, {
        displayName: displayName.trim(),
        fieldType,
      })
      onUpdated(res.tagDefinitions)
      setDisplayName('')
      setFieldType('text')
      setIsCreating(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create tag')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (slot: string) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await deleteTagDefinition(base.id, slot)
      onUpdated(res.tagDefinitions)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove tag')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle='Tags' size='sm'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>Tags</ChipModalHeader>
      <ChipModalBody>
        <ModalField
          title={
            <>
              Tags:{' '}
              <span className='pl-1.5 font-normal text-[var(--text-tertiary)]'>
                {base.tagDefinitions.length} defined
              </span>
            </>
          }
        >
          <div className='flex flex-col gap-2'>
            {base.tagDefinitions.length === 0 && !isCreating && (
              <div className='rounded-md border border-[var(--border)] p-4 text-center'>
                <p className='text-[var(--text-tertiary)] text-caption'>
                  No tag definitions yet. Create your first tag to organize documents.
                </p>
              </div>
            )}

            {base.tagDefinitions.map((tag) => {
              const docCount = documents.filter((d) => Boolean(d.tags[tag.slot])).length
              return (
                <div
                  key={tag.id}
                  className='flex items-center gap-2 rounded-sm border border-[var(--border)] p-2'
                >
                  <span className='min-w-0 truncate text-[var(--text-primary)] text-caption'>
                    {tag.displayName}
                  </span>
                  <span className='rounded-[3px] bg-[var(--surface-3)] px-1.5 py-0.5 text-[var(--text-muted)] text-micro capitalize'>
                    {tag.fieldType}
                  </span>
                  <div className='mb-[-1.5px] h-[14px] w-[1.25px] shrink-0 rounded-full bg-[var(--border-1)]' />
                  <span className='min-w-0 flex-1 text-[var(--text-muted)] text-caption'>
                    {docCount} document{docCount !== 1 ? 's' : ''}
                  </span>
                  <button
                    type='button'
                    aria-label='Delete Tag'
                    disabled={busy}
                    onClick={() => void handleDelete(tag.slot)}
                    className='flex size-4 shrink-0 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-error)]'
                  >
                    <Trash2 className='size-3' />
                  </button>
                </div>
              )
            })}

            {!isCreating ? (
              <Chip
                variant='default'
                className='w-full justify-center'
                onClick={() => setIsCreating(true)}
                disabled={base.tagDefinitions.length >= 12}
              >
                Add Tag
              </Chip>
            ) : (
              <div className='space-y-2 rounded-md border border-[var(--border)] p-3'>
                <ModalField
                  title='Tag Name'
                  error={conflict ? 'A tag with this name already exists' : undefined}
                >
                  <input
                    type='text'
                    autoFocus
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder='Enter tag name'
                    maxLength={50}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void handleAdd()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setIsCreating(false)
                      }
                    }}
                    className='h-8 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-2.5 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
                  />
                </ModalField>
                <ModalField title='Type'>
                  <select
                    value={fieldType}
                    onChange={(e) => setFieldType(e.target.value as TagFieldType)}
                    className='h-8 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-2.5 text-[var(--text-primary)] text-xs outline-hidden focus:border-[var(--brand-secondary)]'
                  >
                    <option value='text'>Text</option>
                    <option value='number'>Number</option>
                    <option value='date'>Date</option>
                    <option value='boolean'>Boolean</option>
                  </select>
                </ModalField>
                <div className='flex items-center justify-end gap-2 pt-1'>
                  <Chip variant='outline' onClick={() => setIsCreating(false)}>
                    Cancel
                  </Chip>
                  <Chip
                    variant='primary'
                    disabled={!displayName.trim() || conflict || busy}
                    onClick={() => void handleAdd()}
                  >
                    Create Tag
                  </Chip>
                </div>
              </div>
            )}
          </div>
        </ModalField>
      </ChipModalBody>
    </ChipModal>
  )
}

export function DocumentTagsModal({
  open,
  onOpenChange,
  base,
  document,
  onManageSchema,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  base: KnowledgeBaseData
  document: KnowledgeDocumentData
  onManageSchema: () => void
  onSaved: (updated: KnowledgeDocumentData) => void
}) {
  const toast = useToast()
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setValues({ ...document.tags })
  }, [open, document])

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (saving) return
    setSaving(true)
    const cleaned: Record<string, string> = {}
    for (const def of base.tagDefinitions) {
      const v = (values[def.slot] || '').trim()
      if (v) cleaned[def.slot] = v
    }
    try {
      const res = await updateKnowledgeDocument(base.id, document.id, { tags: cleaned })
      onSaved(res.document)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update tags')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle='Document Tags' size='sm'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>Tags</ChipModalHeader>
      <form onSubmit={(e) => void handleSave(e)} className='flex min-h-0 flex-1 flex-col'>
        <ChipModalBody>
          {base.tagDefinitions.length === 0 ? (
            <div className='flex flex-col items-center gap-3 py-4 text-center'>
              <p className='text-[var(--text-tertiary)] text-caption'>
                No tag definitions on this knowledge base yet.
              </p>
              <Chip
                variant='default'
                onClick={() => {
                  onOpenChange(false)
                  onManageSchema()
                }}
              >
                Manage base tags
              </Chip>
            </div>
          ) : (
            base.tagDefinitions.map((def) => (
              <ModalField key={def.id} title={def.displayName}>
                <input
                  type={
                    def.fieldType === 'number'
                      ? 'number'
                      : def.fieldType === 'date'
                        ? 'date'
                        : 'text'
                  }
                  value={values[def.slot] || ''}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, [def.slot]: e.target.value }))
                  }
                  placeholder={`Enter ${def.displayName}...`}
                  className='h-8 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-2.5 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
                />
              </ModalField>
            ))
          )}
        </ChipModalBody>
        <ChipModalFooter
          onCancel={() => onOpenChange(false)}
          cancelDisabled={saving}
          primaryAction={{
            type: 'submit',
            label: saving ? 'Saving...' : 'Save',
            disabled: saving || base.tagDefinitions.length === 0,
          }}
        />
      </form>
    </ChipModal>
  )
}

export const CONNECTOR_META: Record<
  ConnectorType,
  { name: string; defaultName: string; placeholder: string; icon: typeof FolderOpen }
> = {
  workspace_files: {
    name: 'Workspace Files',
    defaultName: 'Workspace Files Sync',
    placeholder: 'Syncs Markdown & text docs from Workspace Files',
    icon: FolderOpen,
  },
  github: {
    name: 'GitHub',
    defaultName: 'GitHub Docs',
    placeholder: 'owner/repo · docs/*.md (main)',
    icon: GitBranch,
  },
  notion: {
    name: 'Notion',
    defaultName: 'Notion Wiki',
    placeholder: 'Notion Space · Runbooks',
    icon: Database,
  },
  web_crawler: {
    name: 'Web Crawler',
    defaultName: 'Documentation Site',
    placeholder: 'https://docs.example.com/*',
    icon: Globe,
  },
}

export function AddConnectorModal({
  open,
  onOpenChange,
  baseId,
  onAdded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  baseId: string
  onAdded: (updated: KnowledgeBaseData) => void
}) {
  const toast = useToast()
  const [selectedType, setSelectedType] = useState<ConnectorType>('workspace_files')
  const [name, setName] = useState(CONNECTOR_META.workspace_files.defaultName)
  const [summary, setSummary] = useState(CONNECTOR_META.workspace_files.placeholder)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!open) return
    setSelectedType('workspace_files')
    setName(CONNECTOR_META.workspace_files.defaultName)
    setSummary(CONNECTOR_META.workspace_files.placeholder)
  }, [open])

  const handleCreate = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!name.trim() || creating) return
    setCreating(true)
    try {
      const res = await addConnectorToBase(baseId, {
        type: selectedType,
        name: name.trim(),
        configSummary: summary.trim() || CONNECTOR_META[selectedType].name,
      })
      onAdded(res.knowledgeBase)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create connector')
    } finally {
      setCreating(false)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle='New Connector' size='md'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>New Connector</ChipModalHeader>
      <form onSubmit={(e) => void handleCreate(e)} className='flex min-h-0 flex-1 flex-col'>
        <ChipModalBody>
          <ModalField title='Source'>
            <div className='grid grid-cols-2 gap-2'>
              {(Object.keys(CONNECTOR_META) as ConnectorType[]).map((type) => {
                const meta = CONNECTOR_META[type]
                const Icon = meta.icon
                const active = selectedType === type
                return (
                  <button
                    key={type}
                    type='button'
                    onClick={() => {
                      setSelectedType(type)
                      setName(meta.defaultName)
                      setSummary(meta.placeholder)
                    }}
                    className={cn(
                      'flex items-center gap-2 rounded-sm border px-2.5 py-2 text-left text-caption transition-colors',
                      active
                        ? 'border-[var(--brand-secondary)] bg-[var(--surface-active)] text-[var(--text-primary)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    <Icon className='size-3.5 shrink-0 text-[var(--text-icon)]' />
                    <span className='truncate'>{meta.name}</span>
                  </button>
                )
              })}
            </div>
          </ModalField>

          <ModalField title='Name'>
            <input
              type='text'
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='Connector name'
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>

          <ModalField title='Configuration'>
            <input
              type='text'
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder='Source path or scope'
              className='h-9 w-full rounded-sm border border-[var(--border-1)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-sm outline-hidden focus:border-[var(--brand-secondary)]'
            />
          </ModalField>
        </ChipModalBody>
        <ChipModalFooter
          onCancel={() => onOpenChange(false)}
          cancelDisabled={creating}
          primaryAction={{
            type: 'submit',
            label: creating ? 'Connecting...' : 'Connect',
            disabled: creating || !name.trim(),
          }}
        />
      </form>
    </ChipModal>
  )
}

export function ConnectorsModal({
  open,
  onOpenChange,
  base,
  onBaseUpdated,
  onOpenAddConnector,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  base: KnowledgeBaseData
  onBaseUpdated: (base: KnowledgeBaseData) => void
  onOpenAddConnector?: () => void
}) {
  const toast = useToast()
  const [busyId, setBusyId] = useState<string | null>(null)

  const handleSync = async (connId: string) => {
    setBusyId(connId)
    try {
      const res = await syncConnector(base.id, connId)
      onBaseUpdated(res.knowledgeBase)
      toast.success(
        res.syncedDocuments > 0
          ? `Synced ${res.syncedDocuments} new document${res.syncedDocuments === 1 ? '' : 's'}`
          : 'Connector is already up to date'
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sync failed')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (connId: string) => {
    setBusyId(connId)
    try {
      const res = await deleteConnector(base.id, connId)
      onBaseUpdated(res.knowledgeBase)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove connector')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle='Connectors' size='md'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>Connectors</ChipModalHeader>
      <ChipModalBody>
        {base.connectors.length === 0 ? (
          <div className='rounded-md border border-[var(--border)] p-4 text-center'>
            <p className='text-[var(--text-tertiary)] text-caption'>
              No connectors configured yet.
            </p>
          </div>
        ) : (
          <div className='flex flex-col gap-2'>
            {base.connectors.map((c) => {
              const meta = CONNECTOR_META[c.type]
              const Icon = meta?.icon || Database
              const isBusy = busyId === c.id
              return (
                <div
                  key={c.id}
                  className='flex items-center justify-between gap-3 rounded-sm border border-[var(--border)] p-2.5'
                >
                  <div className='flex min-w-0 items-center gap-2.5'>
                    <div className='flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--surface-4)] text-[var(--text-icon)]'>
                      <Icon className='size-3.5' />
                    </div>
                    <div className='min-w-0'>
                      <p className='truncate text-[var(--text-primary)] text-caption font-medium'>
                        {c.name}
                      </p>
                      <p className='truncate text-[var(--text-muted)] text-xs'>
                        {c.configSummary}
                        {c.lastSyncedAt ? ` · Synced ${formatRelativeTime(c.lastSyncedAt)}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className='flex shrink-0 items-center gap-1.5'>
                    <Chip
                      variant='outline'
                      leftIcon={RefreshCw}
                      disabled={isBusy}
                      onClick={() => void handleSync(c.id)}
                    >
                      {isBusy ? 'Syncing...' : 'Sync'}
                    </Chip>
                    <button
                      type='button'
                      disabled={isBusy}
                      onClick={() => void handleDelete(c.id)}
                      aria-label={`Remove ${c.name}`}
                      className='flex size-6 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-error)]'
                    >
                      <Trash2 className='size-3.5' />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </ChipModalBody>
      <ChipModalFooter
        onCancel={() => onOpenChange(false)}
        cancelLabel='Close'
        primaryAction={{
          label: 'New connector',
          onClick: () => {
            onOpenChange(false)
            onOpenAddConnector?.()
          },
        }}
      />
    </ChipModal>
  )
}
