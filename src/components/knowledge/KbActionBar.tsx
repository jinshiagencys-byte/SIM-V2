import { Ban, Circle, Trash2 } from 'lucide-react'
import { BulkActionButton } from '@/src/components/ui/Chip'
import { cn } from '@/src/utils/file-utils'

export function KbActionBar({
  selectedCount,
  onEnable,
  onDisable,
  onDelete,
  enabledCount = 0,
  disabledCount = 0,
  isLoading = false,
  className,
}: {
  selectedCount: number
  onEnable?: () => void
  onDisable?: () => void
  onDelete?: () => void
  enabledCount?: number
  disabledCount?: number
  isLoading?: boolean
  className?: string
}) {
  if (selectedCount === 0) return null

  const showEnableButton = disabledCount > 0 && Boolean(onEnable)
  const showDisableButton = enabledCount > 0 && Boolean(onDisable)

  return (
    <div
      className={cn(
        '-translate-x-1/2 fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-[var(--z-dropdown)] max-md:max-w-[calc(100%-2rem)]',
        className
      )}
    >
      <div className='flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5'>
        <span className='px-1 text-[var(--text-secondary)] text-small whitespace-nowrap'>
          {selectedCount} selected
        </span>
        <div className='flex shrink-0 items-center gap-[5px]'>
          {showEnableButton && (
            <BulkActionButton
              aria-label='Enable'
              title='Enable'
              onClick={onEnable}
              disabled={isLoading}
            >
              <Circle className='size-[12px]' />
            </BulkActionButton>
          )}
          {showDisableButton && (
            <BulkActionButton
              aria-label='Disable'
              title='Disable'
              onClick={onDisable}
              disabled={isLoading}
            >
              <Ban className='size-[12px]' />
            </BulkActionButton>
          )}
          {onDelete && (
            <BulkActionButton
              aria-label='Delete'
              title='Delete'
              onClick={onDelete}
              disabled={isLoading}
            >
              <Trash2 className='size-[12px]' />
            </BulkActionButton>
          )}
        </div>
      </div>
    </div>
  )
}
