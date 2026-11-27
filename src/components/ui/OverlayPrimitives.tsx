import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/src/utils/file-utils'

interface ToastItem {
  id: string
  kind: 'success' | 'error' | 'warning' | 'info'
  message: string
  description?: string
  action?: { label: string; onClick: () => void }
}

interface ToastContextValue {
  toast: {
    success: (message: string, opts?: { description?: string; action?: ToastItem['action'] }) => void
    error: (message: string, opts?: { description?: string; action?: ToastItem['action'] }) => void
    warning: (message: string, opts?: { description?: string; action?: ToastItem['action'] }) => void
    info: (message: string, opts?: { description?: string; action?: ToastItem['action'] }) => void
  }
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const push = useCallback(
    (
      kind: ToastItem['kind'],
      message: string,
      opts?: { description?: string; action?: ToastItem['action'] }
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setItems((prev) => [...prev.slice(-3), { id, kind, message, ...opts }])
      setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id))
      }, 4200)
    },
    []
  )

  const value: ToastContextValue = {
    toast: {
      success: (m, o) => push('success', m, o),
      error: (m, o) => push('error', m, o),
      warning: (m, o) => push('warning', m, o),
      info: (m, o) => push('info', m, o),
    },
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-live='polite'
            className='pointer-events-none fixed right-4 bottom-4 z-[var(--z-toast)] flex max-w-[360px] flex-col gap-2'
          >
            {items.map((item) => (
              <div
                key={item.id}
                className={cn(
                  'pointer-events-auto flex items-start justify-between gap-3 rounded-[10px] border bg-[var(--surface-2)] px-3.5 py-2.5 shadow-[var(--shadow-medium)]',
                  item.kind === 'error'
                    ? 'border-[var(--text-error)]/40'
                    : 'border-[var(--border)]'
                )}
              >
                <div className='min-w-0'>
                  <p className='text-[var(--text-primary)] text-[13px] font-medium leading-snug'>
                    {item.message}
                  </p>
                  {item.description && (
                    <p className='mt-0.5 text-[var(--text-tertiary)] text-xs leading-snug'>
                      {item.description}
                    </p>
                  )}
                </div>
                {item.action && (
                  <button
                    type='button'
                    onClick={() => {
                      item.action?.onClick()
                      setItems((prev) => prev.filter((x) => x.id !== item.id))
                    }}
                    className='shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface-4)] px-2 py-1 text-[var(--text-primary)] text-xs font-medium hover:bg-[var(--surface-hover)]'
                  >
                    {item.action.label}
                  </button>
                )}
              </div>
            ))}
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx.toast
}

interface FloatingMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  anchorPoint?: { x: number; y: number }
  anchorRef?: React.RefObject<HTMLElement | null>
  align?: 'start' | 'center' | 'end'
  side?: 'bottom' | 'top'
  children: ReactNode
  className?: string
}

export function FloatingMenu({
  open,
  onOpenChange,
  anchorPoint,
  anchorRef,
  align = 'start',
  side = 'bottom',
  children,
  className,
}: FloatingMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 })

  useEffect(() => {
    if (!open) return
    const updatePosition = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const menuEl = menuRef.current
      const mw = menuEl?.offsetWidth || 210
      const mh = menuEl?.offsetHeight || 240

      let left = 0
      let top = 0
      if (anchorPoint) {
        left = anchorPoint.x
        top = anchorPoint.y + 4
      } else if (anchorRef?.current) {
        const rect = anchorRef.current.getBoundingClientRect()
        left =
          align === 'end'
            ? rect.right - mw
            : align === 'center'
              ? rect.left + rect.width / 2 - mw / 2
              : rect.left
        top = side === 'top' ? rect.top - mh - 6 : rect.bottom + 6
      }

      left = Math.max(8, Math.min(left, vw - mw - 8))
      top = Math.max(8, Math.min(top, vh - mh - 8))
      setCoords({ left, top })
    }

    updatePosition()
    const raf = requestAnimationFrame(updatePosition)
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (menuRef.current?.contains(target)) return
      if (anchorRef?.current?.contains(target)) return
      onOpenChange(false)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', updatePosition)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open, anchorPoint, anchorRef, align, side, onOpenChange])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={menuRef}
      role='menu'
      style={{ left: coords.left, top: coords.top }}
      className={cn(
        'fixed z-[var(--z-popover)] min-w-[186px] rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-1 shadow-[var(--shadow-medium)]',
        className
      )}
    >
      {children}
    </div>,
    document.body
  )
}

export function MenuItem({
  icon,
  children,
  onSelect,
  disabled,
  trailing,
  destructive,
}: {
  icon?: ReactNode
  children: ReactNode
  onSelect?: () => void
  disabled?: boolean
  trailing?: ReactNode
  destructive?: boolean
}) {
  return (
    <button
      type='button'
      role='menuitem'
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        destructive
          ? 'text-[var(--text-error)] hover:bg-[var(--surface-hover)]'
          : 'text-[var(--text-body)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]',
        '[&>svg]:size-[14px] [&>svg]:shrink-0 [&>svg]:text-[var(--text-icon)]',
        destructive && '[&>svg]:text-[var(--text-error)]'
      )}
    >
      {icon}
      <span className='min-w-0 flex-1 truncate'>{children}</span>
      {trailing}
    </button>
  )
}

export function MenuSeparator() {
  return <div className='my-1 h-px bg-[var(--border)]' />
}

export function MenuSub({
  icon,
  label,
  children,
}: {
  icon?: ReactNode
  label: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className='relative'
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type='button'
        onClick={() => setOpen((o) => !o)}
        className='flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--text-body)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] [&>svg]:size-[14px] [&>svg]:shrink-0 [&>svg]:text-[var(--text-icon)]'
      >
        {icon}
        <span className='min-w-0 flex-1 truncate'>{label}</span>
        <ChevronRight className='ml-auto size-[13px] text-[var(--text-muted)]' />
      </button>
      {open && (
        <div className='absolute top-0 left-full z-[var(--z-popover)] ml-1 max-h-[260px] min-w-[176px] overflow-y-auto rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-1 shadow-[var(--shadow-medium)]'>
          {children}
        </div>
      )}
    </div>
  )
}

export function ChipModalSeparator({ className }: { className?: string }) {
  return <div className={cn('h-px bg-[var(--border)]', className)} />
}

export function ChipModal({
  open,
  onOpenChange,
  srTitle,
  size = 'md',
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  srTitle: string
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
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

  const sizeClass =
    size === 'sm' ? 'max-w-[400px]' : size === 'lg' ? 'max-w-[540px]' : 'max-w-[460px]'

  return createPortal(
    <div className='fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4'>
      <div
        className='fixed inset-0 bg-black/45'
        onClick={() => onOpenChange(false)}
      />
      <div
        role='dialog'
        aria-modal='true'
        aria-label={srTitle}
        className={cn(
          'relative z-10 flex max-h-[84vh] w-full flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 shadow-[var(--shadow-overlay)]',
          sizeClass
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  )
}

export function ChipModalHeader({
  children,
  onClose,
  closeDisabled,
  className,
}: {
  children: ReactNode
  onClose?: () => void
  closeDisabled?: boolean
  className?: string
}) {
  return (
    <div className={cn('flex flex-col', className)}>
      <div className='flex min-w-0 items-center justify-between gap-2 px-2 pt-3'>
        <div className='min-w-0 truncate text-[var(--text-body)] text-sm font-medium'>
          {children}
        </div>
        {onClose && (
          <button
            type='button'
            disabled={closeDisabled}
            onClick={onClose}
            aria-label='Close'
            className='flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-50'
          >
            <svg viewBox='0 0 24 24' className='size-[14px]' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round'>
              <path d='M18 6L6 18M6 6l12 12' />
            </svg>
          </button>
        )}
      </div>
      <ChipModalSeparator className='mt-3' />
    </div>
  )
}

export function ChipModalBody({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden px-2 pt-4 pb-4.5',
        className
      )}
    >
      {children}
    </div>
  )
}

export function ChipModalError({ children }: { children?: ReactNode }) {
  if (!children) return null
  return <p className='px-2 text-[var(--text-error)] text-caption'>{children}</p>
}

export function ChipModalFooter({
  onCancel,
  cancelDisabled,
  cancelLabel = 'Cancel',
  primaryAction,
}: {
  onCancel: () => void
  cancelDisabled?: boolean
  cancelLabel?: string
  primaryAction: {
    label: string
    onClick?: () => void
    type?: 'button' | 'submit'
    disabled?: boolean
    variant?: 'primary' | 'destructive'
  }
}) {
  return (
    <div className='flex flex-col'>
      <ChipModalSeparator />
      <div className='flex items-center justify-end gap-2 px-2 py-3'>
        <button
          type='button'
          disabled={cancelDisabled}
          onClick={onCancel}
          className='inline-flex h-[30px] cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-transparent px-3 text-[var(--text-body)] text-sm transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60'
        >
          {cancelLabel}
        </button>
        <button
          type={primaryAction.type ?? 'button'}
          disabled={primaryAction.disabled}
          onClick={primaryAction.onClick}
          className={cn(
            'inline-flex h-[30px] cursor-pointer items-center justify-center rounded-lg px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60',
            primaryAction.variant === 'destructive'
              ? 'bg-[var(--text-error)] text-white hover:brightness-105'
              : 'bg-[var(--text-primary)] text-[var(--text-inverse)] hover:bg-[var(--text-body)] dark:bg-white dark:text-[var(--bg)] dark:hover:bg-[var(--text-secondary)]'
          )}
        >
          {primaryAction.label}
        </button>
      </div>
    </div>
  )
}

export type TextSegment = string | { text: string; bold?: boolean; error?: boolean }

export function ChipConfirmModal({
  open,
  onOpenChange,
  srTitle,
  title,
  text,
  dismissLabel = 'Cancel',
  confirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  srTitle: string
  title: string
  text: TextSegment[]
  dismissLabel?: string
  confirm: {
    label: string
    onClick: () => void
    pending?: boolean
    pendingLabel?: string
    variant?: 'primary' | 'destructive'
  }
}) {
  return (
    <ChipModal open={open} onOpenChange={onOpenChange} srTitle={srTitle} size='sm'>
      <ChipModalHeader onClose={() => onOpenChange(false)}>{title}</ChipModalHeader>
      <ChipModalBody>
        <p className='px-1 text-[var(--text-body)] text-small leading-5'>
          {text.map((seg, i) =>
            typeof seg === 'string' ? (
              <span key={i}>{seg}</span>
            ) : (
              <span
                key={i}
                className={cn(
                  seg.bold && 'font-medium text-[var(--text-primary)]',
                  seg.error && 'text-[var(--text-error)]'
                )}
              >
                {seg.text}
              </span>
            )
          )}
        </p>
      </ChipModalBody>
      <ChipModalFooter
        onCancel={() => onOpenChange(false)}
        cancelLabel={dismissLabel}
        cancelDisabled={confirm.pending}
        primaryAction={{
          label: confirm.pending ? confirm.pendingLabel || 'Deleting...' : confirm.label,
          onClick: confirm.onClick,
          disabled: confirm.pending,
          variant: confirm.variant ?? 'destructive',
        }}
      />
    </ChipModal>
  )
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  maxWidth,
  children,
  footer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  maxWidth?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <ChipModal
      open={open}
      onOpenChange={onOpenChange}
      srTitle={title}
      size={maxWidth?.includes('lg') ? 'lg' : 'md'}
    >
      <ChipModalHeader onClose={() => onOpenChange(false)}>{title}</ChipModalHeader>
      <ChipModalBody>
        {description && <p className='text-[12.5px] text-[var(--text-muted)]'>{description}</p>}
        {children}
      </ChipModalBody>
      {footer && (
        <div className='flex flex-col'>
          <ChipModalSeparator />
          <div className='px-2 py-3'>{footer}</div>
        </div>
      )}
    </ChipModal>
  )
}

