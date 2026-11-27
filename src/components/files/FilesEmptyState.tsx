import type { ReactNode } from 'react'
import { BookOpen, Upload } from 'lucide-react'
import { Chip, ChipLink } from '@/src/components/ui/Chip'
import { cn } from '@/src/utils/file-utils'

const FILES_DOCS_URL = 'https://docs.sim.ai/files'

export const HAIRLINE = {
  stroke: 'var(--border)',
  strokeWidth: 1.1,
  strokeLinejoin: 'round' as const,
} as const

export const MASK_NO_REPEAT = '[-webkit-mask-repeat:no-repeat] [mask-repeat:no-repeat]'

const FOLDER_BACK = [
  'M 22 34',
  'H 66',
  'Q 72 34 75.5 38',
  'L 82.5 46',
  'Q 86 50 92 50',
  'H 178',
  'Q 188 50 188 60',
  'V 140',
  'Q 188 150 178 150',
  'H 22',
  'Q 12 150 12 140',
  'V 44',
  'Q 12 34 22 34',
  'Z',
].join(' ')

const FOLDER_FADE =
  '[-webkit-mask-image:linear-gradient(to_top,#000_58%,transparent_100%)] [mask-image:linear-gradient(to_top,#000_58%,transparent_100%)]'

export function EmptyStateDocsLink({ href }: { href: string }) {
  return (
    <ChipLink
      href={href}
      target='_blank'
      rel='noopener noreferrer'
      variant='border'
      leftIcon={BookOpen}
    >
      Docs
    </ChipLink>
  )
}

export function EmptyState({
  title,
  description,
  graphic,
  action,
}: {
  title: string
  description: string
  graphic?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className='flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-8 text-center'>
      {graphic ? <div className='mb-6 flex items-center justify-center'>{graphic}</div> : null}
      <p className='font-medium text-[var(--text-primary)] text-small'>{title}</p>
      <p className='mt-1 max-w-[240px] text-[var(--text-muted)] text-small leading-5'>
        {description}
      </p>
      {action ? <div className='mt-4 flex items-center justify-center gap-2'>{action}</div> : null}
    </div>
  )
}

function FilesGraphic() {
  return (
    <svg
      viewBox='0 0 200 160'
      width={185}
      height={148}
      fill='none'
      aria-hidden='true'
      focusable='false'
      className={cn('block max-w-none shrink-0', FOLDER_FADE, MASK_NO_REPEAT)}
    >
      <path d={FOLDER_BACK} fill='var(--surface-4)' {...HAIRLINE} />
      <rect x='34' y='56' width='132' height='84' rx='5' fill='var(--surface-2)' {...HAIRLINE} />
      <rect x='26' y='64' width='148' height='76' rx='5' fill='var(--surface-2)' {...HAIRLINE} />
      <rect x='12' y='74' width='176' height='76' rx='10' fill='var(--surface-2)' {...HAIRLINE} />
    </svg>
  )
}

export function FilesEmptyState({
  onUpload,
  uploadDisabled,
  isFolder,
}: {
  onUpload: () => void
  uploadDisabled?: boolean
  isFolder?: boolean
}) {
  return (
    <EmptyState
      graphic={<FilesGraphic />}
      title={isFolder ? 'This folder is empty' : 'Files'}
      description={
        isFolder
          ? 'Drop files here, upload from your device, or create a new document.'
          : 'Upload files to share them across your team and every agent.'
      }
      action={
        <>
          <Chip
            variant='primary'
            onClick={onUpload}
            disabled={uploadDisabled}
            leftIcon={Upload}
          >
            Upload
          </Chip>
          <EmptyStateDocsLink href={FILES_DOCS_URL} />
        </>
      }
    />
  )
}

export function ResourceNoResults({
  search,
  filterCount,
  onClear,
}: {
  search: string
  filterCount: number
  onClear: () => void
}) {
  return (
    <EmptyState
      title='No results'
      description={
        search
          ? `No items match "${search}"${filterCount > 0 ? ' with the active filters' : ''}.`
          : 'No items match the active filters.'
      }
      action={
        <Chip variant='border' onClick={onClear}>
          Clear filters
        </Chip>
      }
    />
  )
}
