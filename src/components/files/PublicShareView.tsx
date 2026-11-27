import { useEffect, useState } from 'react'
import { ArrowLeft, Download, KeyRound, Lock, Mail } from 'lucide-react'
import {
  fetchPublicShare,
  triggerSingleFileDownload,
  verifyPublicShare,
} from '@/src/api/files-client'
import { FileViewer } from '@/src/components/files/viewer/FileViewer'
import { Chip } from '@/src/components/ui/Chip'
import type { ShareAuthType, WorkspaceFileRecord } from '@/src/types/files'
import { formatFileSize } from '@/src/utils/file-utils'

export function PublicShareView({
  token,
  onExitShare,
}: {
  token: string
  onExitShare: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [requiresAuth, setRequiresAuth] = useState(false)
  const [authType, setAuthType] = useState<ShareAuthType>('public')
  const [lockedFileName, setLockedFileName] = useState('')
  const [credential, setCredential] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [file, setFile] = useState<WorkspaceFileRecord | null>(null)
  const [content, setContent] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    void fetchPublicShare(token)
      .then((res) => {
        if (res.requiresAuth) {
          setRequiresAuth(true)
          setAuthType(res.authType || 'password')
          setLockedFileName(res.fileName || 'Shared File')
        } else if (res.file) {
          setRequiresAuth(false)
          setFile(res.file)
          setContent(res.content ?? null)
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load shared file')
      })
      .finally(() => setLoading(false))
  }, [token])

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!credential.trim() || verifying) return
    setVerifying(true)
    setVerifyError(null)
    try {
      const res = await verifyPublicShare(
        token,
        authType === 'password' ? { password: credential } : { email: credential }
      )
      setRequiresAuth(false)
      setFile(res.file)
      setContent(res.content ?? null)
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Verification failed')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className='flex h-full flex-col bg-[var(--bg)]'>
      <header className='flex min-h-[48px] items-center justify-between gap-3 border-[var(--border)] border-b px-4 py-2'>
        <div className='flex min-w-0 items-center gap-2'>
          <Chip leftIcon={ArrowLeft} onClick={onExitShare}>
            Workspace Files
          </Chip>
          {file && (
            <span className='truncate text-sm font-medium text-[var(--text-primary)]'>
              {file.name}
            </span>
          )}
          {file && (
            <span className='hidden font-mono text-xs text-[var(--text-muted)] tabular-nums sm:inline'>
              {formatFileSize(file.size)}
            </span>
          )}
        </div>
        {file && (
          <Chip
            variant='primary'
            leftIcon={Download}
            onClick={() => triggerSingleFileDownload(file.id, file.name)}
          >
            Download
          </Chip>
        )}
      </header>

      {loading ? (
        <div className='flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]'>
          Loading shared file...
        </div>
      ) : error ? (
        <div className='flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center'>
          <p className='text-sm font-medium text-[var(--text-primary)]'>{error}</p>
          <Chip variant='outline' onClick={onExitShare}>
            Return to Files
          </Chip>
        </div>
      ) : requiresAuth ? (
        <div className='flex flex-1 items-center justify-center p-6'>
          <form
            onSubmit={handleUnlock}
            className='w-full max-w-[380px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-6 shadow-[var(--shadow-medium)]'
          >
            <div className='mb-3 flex size-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-4)] text-[var(--text-icon)]'>
              <Lock className='size-[18px]' />
            </div>
            <h1 className='text-[15px] font-semibold text-[var(--text-primary)]'>
              {lockedFileName}
            </h1>
            <p className='mt-1 text-[13px] text-[var(--text-tertiary)]'>
              {authType === 'password'
                ? 'Enter the password to view this shared file.'
                : 'Enter an allowlisted email address to unlock this file.'}
            </p>
            <div className='relative mt-4 flex items-center'>
              {authType === 'password' ? (
                <KeyRound className='pointer-events-none absolute left-3 size-[14px] text-[var(--text-icon)]' />
              ) : (
                <Mail className='pointer-events-none absolute left-3 size-[14px] text-[var(--text-icon)]' />
              )}
              <input
                type={authType === 'password' ? 'password' : 'email'}
                value={credential}
                onChange={(e) => setCredential(e.target.value)}
                placeholder={authType === 'password' ? 'Password' : 'name@company.com'}
                autoFocus
                className='h-[36px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface-5)] pr-3 pl-9 text-sm text-[var(--text-primary)] outline-hidden focus:border-[var(--brand-secondary)]'
              />
            </div>
            {verifyError && (
              <p className='mt-2 text-xs text-[var(--text-error)]'>{verifyError}</p>
            )}
            <div className='mt-4 flex justify-end'>
              <Chip type='submit' variant='primary' disabled={verifying || !credential.trim()}>
                {verifying ? 'Unlocking...' : 'Unlock'}
              </Chip>
            </div>
          </form>
        </div>
      ) : file ? (
        <FileViewer
          file={file}
          content={content}
          canEdit={false}
          readOnly
          enableFind
          onDownload={() => triggerSingleFileDownload(file.id, file.name)}
        />
      ) : null}
    </div>
  )
}
