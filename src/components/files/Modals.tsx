import { type ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Copy,
  ExternalLink,
  FileArchive,
  Folder,
  KeyRound,
  Link,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { fetchFileShare, upsertFileShare } from '@/src/api/files-client'
import { Chip } from '@/src/components/ui/Chip'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import type { RecentlyDeletedItem, ShareAuthType, ShareRecord } from '@/src/types/files'
import { cn, formatExactTime, formatFileSize } from '@/src/utils/file-utils'

function ModalShell({
  open,
  onOpenChange,
  title,
  children,
  maxWidth = 'max-w-[440px]',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  children: ReactNode
  maxWidth?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div className='fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4'>
      <div
        className='fixed inset-0 bg-black/40 backdrop-blur-[1px]'
        onClick={() => onOpenChange(false)}
      />
      <div
        role='dialog'
        aria-modal='true'
        aria-label={title}
        className={cn(
          'relative z-10 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] shadow-[var(--shadow-overlay)]',
          maxWidth
        )}
      >
        <div className='flex items-center justify-between border-[var(--border)] border-b px-5 py-3.5'>
          <h2 className='text-[var(--text-primary)] text-[15px] font-semibold'>{title}</h2>
          <button
            type='button'
            onClick={() => onOpenChange(false)}
            aria-label='Close dialog'
            className='flex size-7 items-center justify-center rounded-lg text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
          >
            <X className='size-[15px]' />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}

export function DeleteConfirmModal({
  open,
  onOpenChange,
  fileName,
  fileCount,
  folderCount,
  onDelete,
  isPending,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  fileName?: string
  fileCount: number
  folderCount: number
  onDelete: () => void
  isPending: boolean
}) {
  const totalCount = fileCount + folderCount
  const hasFolders = folderCount > 0
  const title = totalCount > 1 ? 'Delete Items' : hasFolders ? 'Delete Folder' : 'Delete File'
  const consequence = hasFolders
    ? totalCount > 1
      ? 'This will also move files and folders inside any selected folders to Recently Deleted.'
      : 'This will also move files and folders inside it to Recently Deleted.'
    : totalCount > 1
      ? 'You can restore them from Recently Deleted.'
      : 'You can restore it from Recently Deleted.'

  return (
    <ModalShell open={open} onOpenChange={onOpenChange} title={title}>
      <div className='px-5 py-4 text-[var(--text-body)] text-[13.5px] leading-relaxed'>
        Are you sure you want to delete{' '}
        <span className='font-semibold text-[var(--text-primary)]'>
          {fileName || `${totalCount} item${totalCount === 1 ? '' : 's'}`}
        </span>
        ? {consequence}
      </div>
      <div className='flex items-center justify-end gap-2 border-[var(--border)] border-t px-5 py-3'>
        <Chip variant='outline' onClick={() => onOpenChange(false)}>
          Cancel
        </Chip>
        <Chip variant='destructive' disabled={isPending} onClick={onDelete}>
          {isPending ? 'Deleting...' : 'Delete'}
        </Chip>
      </div>
    </ModalShell>
  )
}

export function UnsavedChangesModal({
  open,
  onOpenChange,
  onDiscard,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDiscard: () => void
}) {
  return (
    <ModalShell open={open} onOpenChange={onOpenChange} title='Unsaved Changes'>
      <div className='px-5 py-4 text-[var(--text-body)] text-[13.5px] leading-relaxed'>
        You have unsaved changes. Are you sure you want to discard them?
      </div>
      <div className='flex items-center justify-end gap-2 border-[var(--border)] border-t px-5 py-3'>
        <Chip variant='outline' onClick={() => onOpenChange(false)}>
          Keep editing
        </Chip>
        <Chip variant='destructive' onClick={onDiscard}>
          Discard Changes
        </Chip>
      </div>
    </ModalShell>
  )
}

export function ExtractZipModal({
  open,
  onOpenChange,
  fileName,
  onExtract,
  isPending,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  fileName?: string
  onExtract: () => void
  isPending: boolean
}) {
  return (
    <ModalShell open={open} onOpenChange={onOpenChange} title='Extract Archive'>
      <div className='flex items-start gap-3 px-5 py-4'>
        <div className='flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-4)] text-[var(--text-icon)]'>
          <FileArchive className='size-[18px]' />
        </div>
        <p className='text-[var(--text-body)] text-[13.5px] leading-relaxed'>
          Extract <span className='font-semibold text-[var(--text-primary)]'>{fileName}</span> into
          a new folder in this directory?
        </p>
      </div>
      <div className='flex items-center justify-end gap-2 border-[var(--border)] border-t px-5 py-3'>
        <Chip variant='outline' onClick={() => onOpenChange(false)}>
          Cancel
        </Chip>
        <Chip variant='primary' disabled={isPending} onClick={onExtract}>
          {isPending ? 'Extracting...' : 'Extract'}
        </Chip>
      </div>
    </ModalShell>
  )
}

export function ShareModal({
  open,
  onOpenChange,
  fileId,
  fileName,
  initialShare,
  onShareUpdated,
  onOpenSharedPreview,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  fileId: string
  fileName: string
  initialShare: ShareRecord | null
  onShareUpdated: (share: ShareRecord) => void
  onOpenSharedPreview: (token: string) => void
}) {
  const toast = useToast()
  const [saved, setSaved] = useState<ShareRecord | null>(initialShare)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draftMode, setDraftMode] = useState<ShareAuthType | null>(null)
  const [draftPassword, setDraftPassword] = useState('')
  const [draftEmails, setDraftEmails] = useState<string[] | null>(null)
  const [emailInput, setEmailInput] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    setDraftMode(null)
    setDraftPassword('')
    setDraftEmails(null)
    setEmailInput('')
    setLoading(true)
    void fetchFileShare(fileId)
      .then((res) => setSaved(res.share))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [open, fileId])

  const savedMode: ShareAuthType = saved?.authType ?? 'public'
  const effectiveMode = draftMode ?? savedMode
  const effectiveEmails = draftEmails ?? saved?.allowedEmails ?? []

  const isDirty =
    (draftMode !== null && draftMode !== savedMode) ||
    (effectiveMode === 'password' && draftPassword.trim().length > 0) ||
    (effectiveMode === 'email' &&
      draftEmails !== null &&
      JSON.stringify(draftEmails) !== JSON.stringify(saved?.allowedEmails ?? []))

  const primaryAction = saved?.isActive ? (isDirty ? 'update' : 'unshare') : 'share'
  const passwordMissing =
    effectiveMode === 'password' && !saved?.hasPassword && draftPassword.trim().length === 0
  const emailsMissing = effectiveMode === 'email' && effectiveEmails.length === 0

  const shareUrl = saved?.token ? `${window.location.origin}/?share=${saved.token}` : ''

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
    let out = ''
    for (let i = 0; i < 12; i++) out += chars[Math.floor(Math.random() * chars.length)]
    setDraftPassword(out)
  }

  const addEmail = () => {
    const candidate = emailInput.trim().toLowerCase()
    if (!candidate || !candidate.includes('@')) {
      toast.error('Enter a valid email address')
      return
    }
    if (!effectiveEmails.includes(candidate)) {
      setDraftEmails([...effectiveEmails, candidate])
    }
    setEmailInput('')
  }

  const handleSubmit = async () => {
    if (saving) return
    setSaving(true)
    try {
      const res = await upsertFileShare(fileId, {
        isActive: primaryAction !== 'unshare',
        authType: effectiveMode,
        password: draftPassword.trim() || undefined,
        allowedEmails: effectiveEmails,
      })
      setSaved(res.share)
      onShareUpdated(res.share)
      setDraftMode(null)
      setDraftPassword('')
      setDraftEmails(null)
      toast.success(
        primaryAction === 'share'
          ? 'File shared'
          : primaryAction === 'update'
            ? 'Sharing updated'
            : 'File unshared'
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update share settings')
    } finally {
      setSaving(false)
    }
  }

  const copyLink = async () => {
    if (!shareUrl) return
    await navigator.clipboard.writeText(shareUrl)
    setCopied(true)
    toast.success('Copied share link')
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <ModalShell open={open} onOpenChange={onOpenChange} title={`Share "${fileName}"`} maxWidth='max-w-[470px]'>
      <div className='flex flex-col gap-4 px-5 py-4'>
        <div>
          <label className='mb-1.5 block text-[var(--text-secondary)] text-xs font-medium'>
            Access
          </label>
          <div className='grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-4)] p-1'>
            {(['public', 'password', 'email'] as const).map((mode) => {
              const active = effectiveMode === mode
              return (
                <button
                  key={mode}
                  type='button'
                  onClick={() => setDraftMode(mode)}
                  className={cn(
                    'rounded-md py-1.5 text-xs font-medium capitalize transition-colors',
                    active
                      ? 'bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                      : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {mode}
                </button>
              )
            })}
          </div>
          <p className='mt-1.5 text-[var(--text-muted)] text-xs'>
            {effectiveMode === 'public' && 'Anyone with the link can view and download this file.'}
            {effectiveMode === 'password' && 'Visitors must enter the password before viewing.'}
            {effectiveMode === 'email' && 'Only allowlisted email addresses can unlock the link.'}
          </p>
        </div>

        {effectiveMode === 'password' && (
          <div>
            <label className='mb-1.5 block text-[var(--text-secondary)] text-xs font-medium'>
              {saved?.hasPassword ? 'New password (leave blank to keep current)' : 'Password'}
            </label>
            <div className='flex items-center gap-1.5'>
              <div className='relative flex flex-1 items-center'>
                <KeyRound className='pointer-events-none absolute left-2.5 size-[14px] text-[var(--text-icon)]' />
                <input
                  type='text'
                  value={draftPassword}
                  onChange={(e) => setDraftPassword(e.target.value)}
                  placeholder={saved?.hasPassword ? '••••••••••••' : 'Enter share password'}
                  className='h-[34px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface-5)] pr-3 pl-8 text-[var(--text-primary)] text-[13px] outline-hidden focus:border-[var(--brand-secondary)]'
                />
              </div>
              <Chip variant='outline' leftIcon={RefreshCw} onClick={generatePassword}>
                Generate
              </Chip>
            </div>
          </div>
        )}

        {effectiveMode === 'email' && (
          <div>
            <label className='mb-1.5 block text-[var(--text-secondary)] text-xs font-medium'>
              Allowed emails
            </label>
            <div className='flex items-center gap-1.5'>
              <input
                type='email'
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addEmail()
                  }
                }}
                placeholder='teammate@company.com'
                className='h-[34px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-5)] px-3 text-[var(--text-primary)] text-[13px] outline-hidden focus:border-[var(--brand-secondary)]'
              />
              <Chip variant='outline' onClick={addEmail}>
                Add
              </Chip>
            </div>
            {effectiveEmails.length > 0 && (
              <div className='mt-2 flex flex-wrap gap-1.5'>
                {effectiveEmails.map((email) => (
                  <span
                    key={email}
                    className='inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-4)] px-2 py-0.5 text-[var(--text-body)] text-xs'
                  >
                    {email}
                    <button
                      type='button'
                      onClick={() =>
                        setDraftEmails(effectiveEmails.filter((item) => item !== email))
                      }
                      className='text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    >
                      <X className='size-3' />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {saved?.isActive && shareUrl && (
          <div className='rounded-lg border border-[var(--border)] bg-[var(--surface-3)] p-2.5'>
            <div className='mb-1 flex items-center justify-between text-[var(--text-muted)] text-[11px]'>
              <span>Active share link</span>
              <button
                type='button'
                onClick={() => {
                  onOpenChange(false)
                  onOpenSharedPreview(saved.token)
                }}
                className='inline-flex items-center gap-1 text-[var(--brand-secondary)] hover:underline'
              >
                Open preview <ExternalLink className='size-3' />
              </button>
            </div>
            <div className='flex items-center gap-1.5'>
              <div className='flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[var(--text-body)] text-xs'>
                <Link className='size-3.5 shrink-0 text-[var(--text-icon)]' />
                <span className='truncate font-mono'>{shareUrl}</span>
              </div>
              <Chip
                variant='outline'
                leftIcon={copied ? Check : Copy}
                onClick={() => void copyLink()}
              >
                {copied ? 'Copied' : 'Copy'}
              </Chip>
            </div>
          </div>
        )}
      </div>

      <div className='flex items-center justify-end gap-2 border-[var(--border)] border-t px-5 py-3'>
        <Chip variant='outline' onClick={() => onOpenChange(false)}>
          Close
        </Chip>
        <Chip
          variant={primaryAction === 'unshare' ? 'destructive' : 'primary'}
          leftIcon={Send}
          disabled={
            loading ||
            saving ||
            (primaryAction !== 'unshare' && (passwordMissing || emailsMissing))
          }
          onClick={() => void handleSubmit()}
        >
          {saving
            ? 'Saving...'
            : primaryAction === 'share'
              ? 'Share'
              : primaryAction === 'update'
                ? 'Update'
                : 'Unshare'}
        </Chip>
      </div>
    </ModalShell>
  )
}

export function TrashModal({
  open,
  onOpenChange,
  items,
  onRestore,
  onPermanentDelete,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: RecentlyDeletedItem[]
  onRestore: (item: RecentlyDeletedItem) => Promise<void>
  onPermanentDelete: (item: RecentlyDeletedItem) => Promise<void>
}) {
  const [busyId, setBusyId] = useState<string | null>(null)

  return (
    <ModalShell
      open={open}
      onOpenChange={onOpenChange}
      title='Recently Deleted'
      maxWidth='max-w-[560px]'
    >
      <div className='max-h-[400px] overflow-y-auto px-5 py-3'>
        {items.length === 0 ? (
          <div className='py-10 text-center text-[var(--text-muted)] text-[13px]'>
            No recently deleted files or folders.
          </div>
        ) : (
          <div className='divide-y divide-[var(--border)]/60'>
            {items.map((item) => (
              <div key={item.id} className='flex items-center justify-between gap-3 py-2.5'>
                <div className='flex min-w-0 items-center gap-2.5'>
                  {item.kind === 'folder' ? (
                    <Folder className='size-[15px] shrink-0 text-[var(--text-icon)]' />
                  ) : (
                    <Trash2 className='size-[15px] shrink-0 text-[var(--text-icon)]' />
                  )}
                  <div className='min-w-0'>
                    <p className='truncate text-[var(--text-primary)] text-[13px] font-medium'>
                      {item.name}
                    </p>
                    <p className='text-[var(--text-muted)] text-[11px] tabular-nums'>
                      Deleted {formatExactTime(item.deletedAt)}
                      {item.size !== undefined ? ` · ${formatFileSize(item.size)}` : ''}
                    </p>
                  </div>
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <Chip
                    variant='outline'
                    leftIcon={RotateCcw}
                    disabled={busyId === item.id}
                    onClick={async () => {
                      setBusyId(item.id)
                      try {
                        await onRestore(item)
                      } finally {
                        setBusyId(null)
                      }
                    }}
                  >
                    Restore
                  </Chip>
                  <Chip
                    variant='destructive'
                    disabled={busyId === item.id}
                    onClick={async () => {
                      setBusyId(item.id)
                      try {
                        await onPermanentDelete(item)
                      } finally {
                        setBusyId(null)
                      }
                    }}
                  >
                    Purge
                  </Chip>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className='flex items-center justify-end border-[var(--border)] border-t px-5 py-3'>
        <Chip variant='outline' onClick={() => onOpenChange(false)}>
          Done
        </Chip>
      </div>
    </ModalShell>
  )
}
