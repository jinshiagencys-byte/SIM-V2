import { type ComponentType, forwardRef, type HTMLAttributes } from 'react'
import { cn } from '@/src/utils/file-utils'

export type BadgeVariant =
  | 'default'
  | 'outline'
  | 'type'
  | 'green'
  | 'red'
  | 'gray'
  | 'blue'
  | 'blue-secondary'
  | 'purple'
  | 'orange'
  | 'amber'
  | 'teal'
  | 'cyan'
  | 'pink'
  | 'gray-secondary'

export type BadgeSize = 'sm' | 'md' | 'lg'

const BASE_BADGE =
  'inline-flex w-fit items-center rounded-md font-medium whitespace-nowrap transition-colors focus:outline-none gap-1.5'
const STATUS_BASE = `${BASE_BADGE} border-transparent`

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: `${BASE_BADGE} border border-[var(--border)] bg-[var(--surface-3)] text-[var(--text-primary)]`,
  outline: `${BASE_BADGE} border border-[var(--border-1)] bg-transparent text-[var(--text-secondary)]`,
  type: `${BASE_BADGE} rounded-[4px] border border-[var(--border-1)] bg-transparent font-mono text-[var(--text-muted)] tracking-[-0.02em]`,
  green: `${STATUS_BASE} bg-[var(--badge-success-bg)] text-[var(--badge-success-text)]`,
  red: `${STATUS_BASE} bg-[var(--badge-error-bg)] text-[var(--badge-error-text)]`,
  gray: `${STATUS_BASE} bg-[var(--badge-gray-bg)] text-[var(--badge-gray-text)]`,
  blue: `${STATUS_BASE} bg-[var(--badge-blue-bg)] text-[var(--badge-blue-text)]`,
  'blue-secondary': `${STATUS_BASE} bg-[var(--badge-blue-secondary-bg)] text-[var(--badge-blue-secondary-text)]`,
  purple: `${STATUS_BASE} bg-[var(--badge-purple-bg)] text-[var(--badge-purple-text)]`,
  orange: `${STATUS_BASE} bg-[var(--badge-orange-bg)] text-[var(--badge-orange-text)]`,
  amber: `${STATUS_BASE} bg-[var(--badge-amber-bg)] text-[var(--badge-amber-text)]`,
  teal: `${STATUS_BASE} bg-[var(--badge-teal-bg)] text-[var(--badge-teal-text)]`,
  cyan: `${STATUS_BASE} bg-[var(--badge-cyan-bg)] text-[var(--badge-cyan-text)]`,
  pink: `${STATUS_BASE} bg-[var(--badge-pink-bg)] text-[var(--badge-pink-text)]`,
  'gray-secondary': `${STATUS_BASE} bg-[var(--surface-4)] text-[var(--text-secondary)]`,
}

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: 'px-[7px] py-[1px] text-xs',
  md: 'px-[9px] py-0.5 text-caption',
  lg: 'px-[9px] py-[2.25px] text-caption',
}

const STATUS_VARIANTS = new Set<BadgeVariant>([
  'green',
  'red',
  'gray',
  'blue',
  'blue-secondary',
  'purple',
  'orange',
  'amber',
  'teal',
  'cyan',
  'pink',
  'gray-secondary',
])

const DOT_SIZES: Record<BadgeSize, string> = {
  sm: 'size-[5px]',
  md: 'size-1.5',
  lg: 'size-1.5',
}

const ICON_SIZES: Record<BadgeSize, string> = {
  sm: 'size-2.5',
  md: 'size-3',
  lg: 'size-3',
}

export interface BadgeProps extends HTMLAttributes<HTMLDivElement> {
  variant?: BadgeVariant
  size?: BadgeSize
  dot?: boolean
  icon?: ComponentType<{ className?: string }>
}

export const Badge = forwardRef<HTMLDivElement, BadgeProps>(function Badge(
  { className, variant = 'default', size = 'md', dot = false, icon: Icon, children, ...props },
  ref
) {
  const isStatusVariant = STATUS_VARIANTS.has(variant)
  return (
    <div
      ref={ref}
      className={cn(VARIANT_CLASSES[variant], SIZE_CLASSES[size], className)}
      {...props}
    >
      {isStatusVariant && dot && (
        <div className={cn('rounded-xs bg-current', DOT_SIZES[size])} />
      )}
      {Icon && <Icon className={ICON_SIZES[size]} />}
      {children}
    </div>
  )
})
