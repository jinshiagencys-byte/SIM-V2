import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ComponentType,
  forwardRef,
  type ReactNode,
} from 'react'
import { cn } from '@/src/utils/file-utils'

export type ChipVariant =
  | 'default'
  | 'primary'
  | 'destructive'
  | 'border'
  | 'border-shadow'
  | 'outline'
  | 'filled'

export type ChipIcon = ComponentType<{ className?: string }>

export const chipRadiusClass = 'rounded-lg'
export const chipContentGap = 'gap-1.5'
export const chipGeometryUnroundedClass = `h-[30px] items-center ${chipContentGap} px-2 text-left text-sm`
export const chipGeometryClass = `${chipGeometryUnroundedClass} ${chipRadiusClass}`
export const chipContentIconClass = 'size-[16px] shrink-0 text-[var(--text-icon)]'
export const cellIconNodeClass =
  'inline-flex shrink-0 items-center text-[var(--text-icon)] [&>svg]:size-[14px] [&>img]:size-[14px] [&>span]:size-[14px]'
export const chipContentLabelClass =
  'min-w-0 overflow-hidden text-clip whitespace-nowrap text-[var(--text-body)] text-sm'
export const chipHoverSurfaceClass = 'hover:bg-[var(--surface-hover)]'
export const chipActiveSurfaceClass = 'bg-[var(--surface-active)]'
export const chipDropTargetSurfaceClass = `${chipActiveSurfaceClass} outline outline-1 outline-[var(--text-subtle)] outline-offset-[-1px]`
export const chipFilledFillTokens = 'bg-[var(--surface-5)] dark:bg-[var(--surface-4)]'
export const chipPrimaryFillTokens =
  'bg-[var(--text-primary)] text-[var(--text-inverse)] dark:bg-white dark:text-[var(--bg)]'
export const chipBorderShadowRing =
  'shadow-[0_0_0_1px_rgba(28,40,64,0.08),0_1px_3px_0_rgba(28,40,64,0.1)] dark:shadow-[0_0_0_1px_var(--border-1),0_1px_3px_0_rgba(0,0,0,0.3)]'

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ChipVariant
  shape?: 'default' | 'round'
  active?: boolean
  leftIcon?: ChipIcon
  leftAdornment?: ReactNode
  rightIcon?: ChipIcon
  rightAdornment?: ReactNode
  mobileIconOnly?: boolean
  fullWidth?: boolean
  children?: ReactNode
}

function getChipVariantClasses(variant: ChipVariant, active: boolean): string {
  if (variant === 'primary') {
    return `${chipPrimaryFillTokens} hover:bg-[var(--text-body)] hover:text-[var(--text-inverse)] dark:hover:bg-[var(--text-secondary)] dark:hover:text-[var(--bg)]`
  }
  if (variant === 'destructive') {
    return 'bg-[var(--text-error)] text-white hover:brightness-105'
  }
  if (variant === 'border') {
    return `${chipBorderShadowRing} ${active ? chipActiveSurfaceClass : chipHoverSurfaceClass}`
  }
  if (variant === 'border-shadow') {
    return `bg-[var(--surface-2)] ${chipBorderShadowRing} hover:bg-[var(--surface-3)] dark:hover:bg-[var(--surface-4)]`
  }
  if (variant === 'outline') {
    return 'border border-[var(--border)] bg-transparent hover:border-[color-mix(in_srgb,var(--border)_80%,var(--text-secondary))]'
  }
  if (variant === 'filled') {
    return `${chipFilledFillTokens} ${active ? chipActiveSurfaceClass : chipHoverSurfaceClass}`
  }
  return active
    ? chipActiveSurfaceClass
    : `${chipHoverSurfaceClass} focus-visible:bg-[var(--surface-hover)]`
}

export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  {
    className,
    variant = 'default',
    shape = 'default',
    active = false,
    leftIcon: LeftIcon,
    leftAdornment,
    rightIcon: RightIcon,
    rightAdornment,
    mobileIconOnly = false,
    fullWidth = false,
    children,
    type = 'button',
    ...props
  },
  ref
) {
  const isInverse = variant === 'primary' || variant === 'destructive'
  const iconClass = cn(chipContentIconClass, isInverse && 'text-current')
  const labelClass = cn(
    chipContentLabelClass,
    'flex-1',
    isInverse && 'text-current',
    mobileIconOnly && 'max-md:sr-only'
  )

  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'group cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--brand-secondary)] focus-visible:outline-offset-1',
        chipGeometryUnroundedClass,
        shape === 'round' ? 'rounded-full' : chipRadiusClass,
        fullWidth ? 'flex w-full' : 'inline-flex shrink-0',
        mobileIconOnly && 'max-md:size-[30px] max-md:justify-center max-md:gap-0 max-md:px-0',
        getChipVariantClasses(variant, active),
        className
      )}
      {...props}
    >
      {leftAdornment ?? (LeftIcon ? <LeftIcon className={iconClass} /> : null)}
      {children != null && children !== false ? (
        <span className={labelClass}>{children}</span>
      ) : null}
      {rightAdornment ?? (RightIcon ? <RightIcon className={iconClass} /> : null)}
    </button>
  )
})

export interface ChipLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> {
  variant?: ChipVariant
  shape?: 'default' | 'round'
  active?: boolean
  leftIcon?: ChipIcon
  leftAdornment?: ReactNode
  rightIcon?: ChipIcon
  rightAdornment?: ReactNode
  mobileIconOnly?: boolean
  fullWidth?: boolean
  children?: ReactNode
}

export const ChipLink = forwardRef<HTMLAnchorElement, ChipLinkProps>(function ChipLink(
  {
    className,
    variant = 'default',
    shape = 'default',
    active = false,
    leftIcon: LeftIcon,
    leftAdornment,
    rightIcon: RightIcon,
    rightAdornment,
    mobileIconOnly = false,
    fullWidth = false,
    children,
    ...props
  },
  ref
) {
  const isInverse = variant === 'primary' || variant === 'destructive'
  const iconClass = cn(chipContentIconClass, isInverse && 'text-current')
  const labelClass = cn(
    chipContentLabelClass,
    'flex-1',
    isInverse && 'text-current',
    mobileIconOnly && 'max-md:sr-only'
  )

  return (
    <a
      ref={ref}
      className={cn(
        'group cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-secondary)] focus-visible:outline-offset-1',
        chipGeometryUnroundedClass,
        shape === 'round' ? 'rounded-full' : chipRadiusClass,
        fullWidth ? 'flex w-full' : 'inline-flex shrink-0',
        mobileIconOnly && 'max-md:size-[30px] max-md:justify-center max-md:gap-0 max-md:px-0',
        getChipVariantClasses(variant, active),
        className
      )}
      {...props}
    >
      {leftAdornment ?? (LeftIcon ? <LeftIcon className={iconClass} /> : null)}
      {children != null && children !== false ? (
        <span className={labelClass}>{children}</span>
      ) : null}
      {rightAdornment ?? (RightIcon ? <RightIcon className={iconClass} /> : null)}
    </a>
  )
})

export interface BulkActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string
  surface?: 'adaptive' | 'uniform'
}

export const BulkActionButton = forwardRef<HTMLButtonElement, BulkActionButtonProps>(
  function BulkActionButton({ surface = 'adaptive', className, type = 'button', children, ...props }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex shrink-0 cursor-pointer items-center justify-center p-0 text-[var(--text-body)] transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          chipRadiusClass,
          'size-[28px] hover:bg-[var(--brand-secondary)] hover:text-[var(--text-inverse)]!',
          surface === 'adaptive' ? chipFilledFillTokens : 'bg-[var(--surface-5)]',
          className
        )}
        {...props}
      >
        {children}
      </button>
    )
  }
)
