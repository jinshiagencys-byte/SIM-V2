import { memo } from 'react'
import { Download, FileWarning } from 'lucide-react'
import { DocxPreview } from '@/src/components/files/viewer/DocxPreview'
import { PdfPreview } from '@/src/components/files/viewer/PdfPreview'
import { PreviewPanel, ZoomablePreview } from '@/src/components/files/viewer/PreviewPanel'
import { RichMarkdownEditor } from '@/src/components/files/viewer/RichMarkdownEditor'
import { TextEditor } from '@/src/components/files/viewer/TextEditor'
import { Chip } from '@/src/components/ui/Chip'
import type { PreviewMode, SaveStatus, WorkspaceFileRecord } from '@/src/types/files'
import {
  formatFileSize,
  isMarkdownFile,
  isTextEditable,
  resolveFileCategory,
  resolvePreviewType,
} from '@/src/utils/file-utils'

export const FileViewer = memo(function FileViewer({
  file,
  content,
  canEdit,
  readOnly = false,
  previewMode = 'editor',
  autoFocus = false,
  onDirtyChange,
  onSaveStatusChange,
  onFileUpdated,
  onDeriveTitleFromHeading,
  onDownload,
  saveRef,
  discardRef,
  enableFind = false,
}: {
  file: WorkspaceFileRecord
  content: string | null
  canEdit: boolean
  readOnly?: boolean
  previewMode?: PreviewMode
  autoFocus?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  onSaveStatusChange?: (status: SaveStatus, retry?: () => Promise<void>) => void
  onFileUpdated?: (file: WorkspaceFileRecord) => void
  onDeriveTitleFromHeading?: (fileId: string, headingText: string) => void
  onDownload?: () => void
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>
  discardRef?: React.MutableRefObject<(() => void) | null>
  enableFind?: boolean
}) {
  const category = resolveFileCategory(file.type, file.name)
  const rawUrl = `/api/files/${encodeURIComponent(file.id)}/raw`

  if (category === 'text-editable') {
    if (!isTextEditable(file)) {
      return (
        <UnsupportedPreview
          name={file.name}
          size={file.size}
          reason='This text file is larger than 5 MB and cannot be edited inline.'
          onDownload={onDownload}
        />
      )
    }

    const textContent = content ?? ''

    if (isMarkdownFile(file)) {
      return (
        <RichMarkdownEditor
          key={file.id}
          file={file}
          initialContent={textContent}
          readOnly={readOnly || !canEdit}
          autoFocus={autoFocus}
          onDirtyChange={onDirtyChange}
          onSaveStatusChange={onSaveStatusChange}
          onFileUpdated={onFileUpdated}
          onDeriveTitleFromHeading={onDeriveTitleFromHeading}
          saveRef={saveRef}
          discardRef={discardRef}
          enableFind={enableFind}
        />
      )
    }

    if (readOnly) {
      if (resolvePreviewType(file.type, file.name)) {
        return (
          <PreviewPanel
            content={textContent}
            mimeType={file.type}
            filename={file.name}
          />
        )
      }
      return (
        <div className='flex-1 overflow-auto bg-[var(--code-bg)] p-6'>
          <pre className='font-mono text-[13px] leading-relaxed text-[var(--code-foreground)]'>
            {textContent}
          </pre>
        </div>
      )
    }

    return (
      <TextEditor
        key={file.id}
        file={file}
        initialContent={textContent}
        canEdit={canEdit}
        previewMode={previewMode}
        autoFocus={autoFocus}
        onDirtyChange={onDirtyChange}
        onSaveStatusChange={onSaveStatusChange}
        onFileUpdated={onFileUpdated}
        saveRef={saveRef}
        discardRef={discardRef}
      />
    )
  }

  if (category === 'image-previewable') {
    return (
      <ZoomablePreview checkerboard>
        <img
          src={rawUrl}
          alt={file.name}
          className='max-h-[75vh] max-w-[85vw] rounded-lg border border-[var(--border)] object-contain shadow-[var(--shadow-subtle)]'
        />
      </ZoomablePreview>
    )
  }

  if (category === 'iframe-previewable') {
    return (
      <PdfPreview
        url={rawUrl}
        filename={file.name}
        fileSize={file.size}
        onDownload={onDownload}
      />
    )
  }

  if (category === 'docx-previewable') {
    return (
      <DocxPreview
        url={rawUrl}
        filename={file.name}
        fileSize={file.size}
        onDownload={onDownload}
      />
    )
  }

  if (category === 'audio-previewable') {
    return (
      <div className='flex flex-1 flex-col items-center justify-center gap-4 bg-[var(--surface-1)] p-8'>
        <div className='w-full max-w-[420px] rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-5 shadow-[var(--shadow-subtle)]'>
          <p className='mb-3 truncate text-sm font-medium text-[var(--text-primary)]'>
            {file.name}
          </p>
          <audio controls src={rawUrl} className='w-full' />
        </div>
      </div>
    )
  }

  if (category === 'video-previewable') {
    return (
      <div className='flex flex-1 items-center justify-center bg-[var(--surface-1)] p-8'>
        <video
          controls
          src={rawUrl}
          className='max-h-[75vh] max-w-full rounded-xl border border-[var(--border)] shadow-[var(--shadow-medium)]'
        />
      </div>
    )
  }

  return <UnsupportedPreview name={file.name} size={file.size} onDownload={onDownload} />
})

function UnsupportedPreview({
  name,
  size,
  reason,
  onDownload,
}: {
  name: string
  size: number
  reason?: string
  onDownload?: () => void
}) {
  return (
    <div className='flex flex-1 flex-col items-center justify-center gap-3 bg-[var(--bg)] p-8 text-center'>
      <div className='flex size-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-3)] text-[var(--text-icon)]'>
        <FileWarning className='size-5' />
      </div>
      <div>
        <p className='text-[var(--text-primary)] text-sm font-medium'>{name}</p>
        <p className='mt-1 max-w-[340px] text-[var(--text-muted)] text-[13px]'>
          {reason || `Preview is not available for this format (${formatFileSize(size)}).`}
        </p>
      </div>
      {onDownload && (
        <Chip variant='primary' leftIcon={Download} onClick={onDownload}>
          Download file
        </Chip>
      )}
    </div>
  )
}
