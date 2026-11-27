import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect } from 'react'

export function FindBar({
  ariaLabel = 'Find',
  query,
  onQueryChange,
  onNext,
  onPrev,
  onClose,
  count,
  currentIndex,
  inputRef,
}: {
  ariaLabel?: string
  query: string
  onQueryChange: (value: string) => void
  onNext: () => void
  onPrev: () => void
  onClose: () => void
  count: number
  currentIndex: number
  inputRef: React.RefObject<HTMLInputElement | null>
}) {
  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [inputRef])

  return (
    <div
      role='search'
      aria-label={ariaLabel}
      className='absolute top-3 right-4 z-[var(--z-dropdown)] flex items-center gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 shadow-[var(--shadow-medium)]'
    >
      <input
        ref={inputRef}
        type='text'
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (e.shiftKey) onPrev()
            else onNext()
          }
        }}
        placeholder='Find...'
        className='w-[160px] bg-transparent text-[var(--text-primary)] text-[13px] outline-hidden placeholder:text-[var(--text-muted)]'
      />
      <span className='min-w-[44px] text-right font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
        {query.trim() ? `${count > 0 ? currentIndex + 1 : 0}/${count}` : ''}
      </span>
      <button
        type='button'
        disabled={count === 0}
        onClick={onPrev}
        aria-label='Previous match'
        className='flex size-6 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
      >
        <ChevronUp className='size-[14px]' />
      </button>
      <button
        type='button'
        disabled={count === 0}
        onClick={onNext}
        aria-label='Next match'
        className='flex size-6 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
      >
        <ChevronDown className='size-[14px]' />
      </button>
      <button
        type='button'
        onClick={onClose}
        aria-label='Close find bar'
        className='flex size-6 items-center justify-center rounded text-[var(--text-icon)] hover:bg-[var(--surface-hover)]'
      >
        <X className='size-[14px]' />
      </button>
    </div>
  )
}
