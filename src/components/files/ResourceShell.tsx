import {
  type ComponentType,
  type DragEvent,
  Fragment,
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  ListFilter,
  MoreHorizontal,
  Pin,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  BulkActionButton,
  cellIconNodeClass,
  Chip,
  chipActiveSurfaceClass,
  chipContentGap,
  chipContentIconClass,
  chipContentLabelClass,
  chipDropTargetSurfaceClass,
  chipGeometryClass,
  chipHoverSurfaceClass,
} from '@/src/components/ui/Chip'
import { FloatingMenu, MenuItem, MenuSeparator, MenuSub } from '@/src/components/ui/OverlayPrimitives'
import type { SortColumn, SortDirection } from '@/src/types/files'
import { cn, type MoveOptionNode } from '@/src/utils/file-utils'

export const EMPTY_CELL_PLACEHOLDER = '—'

export const FILTER_SECTION_LABEL_CLASS = 'text-[var(--text-muted)] text-small'

export interface DropdownOption {
  label: string
  icon?: ComponentType<{ className?: string }>
  onClick: () => void
  disabled?: boolean
}

export interface BreadcrumbEditing {
  isEditing: boolean
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onCancel: () => void
  disabled?: boolean
}

export interface BreadcrumbItem {
  label: string
  folderId?: string | null
  icon?: ComponentType<{ className?: string }>
  onClick?: () => void
  dropdownItems?: DropdownOption[]
  editing?: BreadcrumbEditing
  terminal?: boolean
}

export interface ResourceAction {
  id?: string
  icon?: ComponentType<{ className?: string }>
  text: string
  variant?: 'primary' | 'destructive'
  active?: boolean
  onSelect: () => void
  disabled?: boolean
  tooltip?: string
}

export interface BreadcrumbDropConfig {
  activeIndex: number | null
  onDragOver: (e: DragEvent<HTMLElement>, folderId: string | null, index: number) => void
  onDragLeave: (e: DragEvent<HTMLElement>, index: number) => void
  onDrop: (e: DragEvent<HTMLElement>, folderId: string | null) => void
}

export interface ResourceColumn {
  id: string
  header: string
  widthMultiplier?: number
}

export interface ResourceCellEditing {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onCancel: () => void
  disabled?: boolean
}

export interface ResourceCell {
  icon?: ReactNode
  label?: string | null
  content?: ReactNode
  editing?: ResourceCellEditing
  pinned?: boolean
  highlight?: string
}

export interface ResourceRow {
  id: string
  cells: Record<string, ResourceCell>
}

export interface SelectableConfig {
  selectedIds: Set<string>
  onSelectRow: (id: string, checked: boolean, shiftKey?: boolean) => void
  onSelectAll: (checked: boolean) => void
  isAllSelected: boolean
  disabled?: boolean
}

export interface PaginationConfig {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
}

export interface BodyDropConfig {
  isActive: boolean
  onDragOver: (e: DragEvent<HTMLDivElement>) => void
  onDragLeave: (e: DragEvent<HTMLDivElement>) => void
  onDrop: (e: DragEvent<HTMLDivElement>) => void
}

export interface RowDragDropConfig {
  activeDropTargetId?: string | null
  draggedRowIds?: Set<string>
  isAnyDragActive?: boolean
  isRowDraggable?: (rowId: string) => boolean
  isRowDropTarget?: (rowId: string) => boolean
  onDragStart?: (e: DragEvent<HTMLDivElement>, rowId: string) => void
  onDragOver?: (e: DragEvent<HTMLDivElement>, rowId: string) => void
  onDragLeave?: (e: DragEvent<HTMLDivElement>, rowId: string) => void
  onDrop?: (e: DragEvent<HTMLDivElement>, rowId: string) => void
  onDragEnd?: (e: DragEvent<HTMLDivElement>, rowId: string) => void
  body?: BodyDropConfig
  breadcrumb?: BreadcrumbDropConfig
}

export interface FilterTag {
  label: string
  onRemove: () => void
}

export interface SearchConfig {
  value: string
  onChange: (value: string) => void
  onClearAll?: () => void
  placeholder?: string
  inputRef?: React.RefObject<HTMLInputElement | null>
}

export interface SortOption<T extends string = SortColumn> {
  id: T
  label: string
  icon?: ComponentType<{ className?: string }>
}

export interface SortConfig<T extends string = SortColumn> {
  options: SortOption<T>[]
  active: { column: T; direction: SortDirection } | null
  onSort: (column: T, direction: SortDirection) => void
  onClear?: () => void
}

export function SearchHighlight({ text, searchQuery }: { text: string; searchQuery: string }) {
  const q = searchQuery.trim()
  if (!q) return <>{text}</>
  const idx = text.toLowerCase().indexOf(q.toLowerCase())
  if (idx === -1) return <>{text}</>
  const before = text.slice(0, idx)
  const match = text.slice(idx, idx + q.length)
  const after = text.slice(idx + q.length)
  return (
    <>
      {before}
      <mark className='rounded-[2px] bg-[var(--highlight-match-bg)] px-0.5 text-[var(--highlight-match-text)]'>
        {match}
      </mark>
      {after}
    </>
  )
}

export function InlineRenameInput({
  value,
  onChange,
  onSubmit,
  onCancel,
  disabled,
  className,
}: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  onCancel: () => void
  disabled?: boolean
  className?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const submittedRef = useRef(false)

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.focus()
    const dot = value.lastIndexOf('.')
    el.setSelectionRange(0, dot > 0 ? dot : value.length)
  }, [])

  return (
    <input
      ref={inputRef}
      type='text'
      value={value}
      disabled={disabled}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') {
          e.preventDefault()
          submittedRef.current = true
          onSubmit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          submittedRef.current = true
          onCancel()
        }
      }}
      onBlur={() => {
        if (!submittedRef.current) onSubmit()
      }}
      className={cn(
        'h-[24px] min-w-[140px] flex-1 rounded-md border border-[var(--brand-secondary)] bg-[var(--surface-2)] px-1.5 text-[var(--text-primary)] text-sm outline-hidden',
        className
      )}
    />
  )
}

function ResourceRoot({
  children,
  onContextMenu,
}: {
  children: ReactNode
  onContextMenu?: (e: React.MouseEvent) => void
}) {
  return (
    <div
      className='relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'
      onContextMenu={onContextMenu}
    >
      {children}
    </div>
  )
}

function LocationFocusVeil({
  visible,
  boundaryRef,
}: {
  visible: boolean
  boundaryRef: React.RefObject<HTMLDivElement | null>
}) {
  const [bounds, setBounds] = useState({ top: 0, left: 0 })

  useEffect(() => {
    if (!visible) return
    const updateBounds = () => {
      const boundary = boundaryRef.current
      if (!boundary) return
      const rect = boundary.getBoundingClientRect()
      setBounds({ top: rect.top, left: rect.left })
    }
    updateBounds()
    window.addEventListener('resize', updateBounds)
    window.addEventListener('scroll', updateBounds, true)
    return () => {
      window.removeEventListener('resize', updateBounds)
      window.removeEventListener('scroll', updateBounds, true)
    }
  }, [boundaryRef, visible])

  if (!visible || typeof document === 'undefined') return null
  return createPortal(
    <div
      aria-hidden='true'
      className='pointer-events-none fixed right-0 bottom-0 z-[calc(var(--z-popover)-1)] bg-[var(--bg)] opacity-60 transition-opacity duration-150 ease-out'
      style={{ top: bounds.top, left: bounds.left }}
    />,
    document.body
  )
}

function BreadcrumbLocationPopover({
  icon: Icon,
  breadcrumbs,
  veilBoundaryRef,
  drag,
}: {
  icon: ComponentType<{ className?: string }>
  breadcrumbs: BreadcrumbItem[]
  veilBoundaryRef: React.RefObject<HTMLDivElement | null>
  drag?: {
    isActive: boolean
    onDragOver: (e: DragEvent<HTMLElement>) => void
    onDragLeave: (e: DragEvent<HTMLElement>) => void
    onDrop: (e: DragEvent<HTMLElement>) => void
  }
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rootBreadcrumb = breadcrumbs[0]

  const cancelScheduledClose = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current)
      closeTimeoutRef.current = null
    }
  }

  const openPopover = () => {
    cancelScheduledClose()
    setOpen(true)
  }

  const scheduleClose = () => {
    cancelScheduledClose()
    closeTimeoutRef.current = setTimeout(() => {
      setOpen(false)
      closeTimeoutRef.current = null
    }, 140)
  }

  const navigateAndClose = (onClick?: () => void) => {
    if (!onClick) return
    cancelScheduledClose()
    setOpen(false)
    onClick()
  }

  useEffect(() => {
    return () => cancelScheduledClose()
  }, [])

  return (
    <>
      <LocationFocusVeil visible={open} boundaryRef={veilBoundaryRef} />
      <div className='relative inline-flex'>
        <Chip
          ref={triggerRef}
          mobileIconOnly
          aria-label={rootBreadcrumb?.label ?? 'Path'}
          aria-expanded={open}
          onClick={() => navigateAndClose(rootBreadcrumb?.onClick)}
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') openPopover()
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') scheduleClose()
          }}
          onDragOver={drag?.onDragOver}
          onDragLeave={drag?.onDragLeave}
          onDrop={drag?.onDrop}
          className={cn(
            'max-w-none',
            open && 'relative z-[var(--z-popover)]',
            drag?.isActive && chipDropTargetSurfaceClass
          )}
          leftAdornment={
            <span className='relative inline-grid size-[16px] shrink-0 place-items-center'>
              <Icon className='col-start-1 row-start-1 size-[16px] text-[var(--text-icon)] opacity-100 transition-[opacity,filter,transform] duration-200 ease-in-out group-hover:scale-[0.25] group-hover:opacity-0 group-hover:blur-[2px]' />
              <ArrowUpLeft className='col-start-1 row-start-1 size-[16px] scale-[0.25] text-[var(--text-icon)] opacity-0 blur-[2px] transition-[opacity,filter,transform] duration-200 ease-in-out group-hover:scale-100 group-hover:opacity-100 group-hover:blur-none' />
            </span>
          }
        >
          {rootBreadcrumb?.label}
        </Chip>

        {open &&
          triggerRef.current &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              onPointerEnter={openPopover}
              onPointerLeave={scheduleClose}
              style={{
                left: triggerRef.current.getBoundingClientRect().left,
                top: triggerRef.current.getBoundingClientRect().bottom + 6,
              }}
              className='fixed z-[var(--z-popover)] min-w-[220px] max-w-[300px] rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-medium)]'
            >
              <div className='px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]'>
                Path /
              </div>
              <div className='flex flex-col gap-0.5'>
                {breadcrumbs.map((crumb, idx) => {
                  const CrumbIcon = crumb.icon || (idx === 0 ? Icon : undefined)
                  const isActive = idx === breadcrumbs.length - 1
                  return (
                    <button
                      key={`${crumb.label}-${idx}`}
                      type='button'
                      disabled={!crumb.onClick}
                      onClick={() => navigateAndClose(crumb.onClick)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors',
                        crumb.onClick
                          ? 'cursor-pointer text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
                          : 'cursor-default text-[var(--text-body)]',
                        isActive && 'bg-[var(--surface-active)]'
                      )}
                    >
                      <span className='flex size-[18px] shrink-0 items-center justify-center'>
                        {CrumbIcon ? (
                          <CrumbIcon className='size-[14px] text-[var(--text-icon)]' />
                        ) : (
                          <span className='size-1.5 rounded-full bg-[var(--text-muted)]' />
                        )}
                      </span>
                      <span className='min-w-0 flex-1 truncate'>{crumb.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>,
            document.body
          )}
      </div>
    </>
  )
}

function BreadcrumbSegment({
  icon: Icon,
  label,
  onClick,
  dropdownItems,
  editing,
  terminal,
  drag,
}: {
  icon?: ComponentType<{ className?: string }>
  label: string
  onClick?: () => void
  dropdownItems?: DropdownOption[]
  editing?: BreadcrumbEditing
  terminal?: boolean
  drag?: {
    isActive: boolean
    onDragOver: (e: DragEvent<HTMLElement>) => void
    onDragLeave: (e: DragEvent<HTMLElement>) => void
    onDrop: (e: DragEvent<HTMLElement>) => void
  }
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)

  if (editing?.isEditing) {
    return (
      <div className={cn(chipGeometryClass, 'inline-flex items-center gap-1.5 px-1')}>
        {Icon && <Icon className={chipContentIconClass} />}
        <InlineRenameInput
          value={editing.value}
          onChange={editing.onChange}
          onSubmit={editing.onSubmit}
          onCancel={editing.onCancel}
          disabled={editing.disabled}
        />
      </div>
    )
  }

  if (dropdownItems && dropdownItems.length > 0) {
    return (
      <>
        <Chip
          ref={btnRef}
          active={menuOpen}
          leftIcon={Icon}
          rightIcon={ChevronDown}
          onClick={() => setMenuOpen((o) => !o)}
          className='max-w-[min(24rem,42vw)]'
        >
          {label}
        </Chip>
        <FloatingMenu
          open={menuOpen}
          onOpenChange={setMenuOpen}
          anchorRef={btnRef}
          align='start'
        >
          {dropdownItems.map((item) => {
            const ItemIcon = item.icon
            const isDelete = item.label.toLowerCase() === 'delete'
            return (
              <MenuItem
                key={item.label}
                icon={ItemIcon ? <ItemIcon /> : undefined}
                destructive={isDelete}
                disabled={item.disabled}
                onSelect={() => {
                  setMenuOpen(false)
                  item.onClick()
                }}
              >
                {item.label}
              </MenuItem>
            )
          })}
        </FloatingMenu>
      </>
    )
  }

  if (onClick) {
    return (
      <Chip
        leftIcon={Icon}
        onClick={onClick}
        onDragOver={drag?.onDragOver}
        onDragLeave={drag?.onDragLeave}
        onDrop={drag?.onDrop}
        className={cn(
          'max-w-[200px]',
          drag?.isActive && chipDropTargetSurfaceClass
        )}
      >
        {label}
      </Chip>
    )
  }

  return (
    <span
      onDragOver={drag?.onDragOver}
      onDragLeave={drag?.onDragLeave}
      onDrop={drag?.onDrop}
      className={cn(
        chipGeometryClass,
        'inline-flex cursor-default',
        terminal ? 'max-w-[10rem] shrink-0' : 'max-w-[240px]',
        drag?.isActive && chipDropTargetSurfaceClass
      )}
    >
      {Icon && <Icon className={chipContentIconClass} />}
      <span className='block truncate text-[var(--text-body)] text-sm'>
        {label}
      </span>
    </span>
  )
}

export const ResourceHeader = memo(function ResourceHeader({
  icon: Icon,
  title,
  breadcrumbs,
  actions,
  aside,
  breadcrumbDrop,
}: {
  icon?: ComponentType<{ className?: string }>
  title?: string
  breadcrumbs?: BreadcrumbItem[]
  actions?: ResourceAction[]
  aside?: ReactNode
  breadcrumbDrop?: BreadcrumbDropConfig
}) {
  const headerRef = useRef<HTMLDivElement>(null)
  const hasBreadcrumbs = breadcrumbs != null && breadcrumbs.length > 1
  const rootCrumb = breadcrumbs?.length === 1 ? breadcrumbs[0] : undefined
  const TitleIcon = Icon ?? rootCrumb?.icon
  const titleLabel = title ?? rootCrumb?.label

  const orderedActions = useMemo(() => {
    if (!actions) return []
    const primary = actions.filter((a) => a.variant === 'primary')
    const rest = actions.filter(
      (a) => a.variant !== 'primary' && a.id !== 'delete' && a.id !== 'discard'
    )
    const del = actions.filter((a) => a.id === 'delete' || a.id === 'discard')
    return [...rest, ...del, ...primary]
  }, [actions])

  return (
    <div
      ref={headerRef}
      className='flex min-h-[48px] items-center border-[var(--border)] border-b px-4 pt-[8.5px] pb-[8.5px]'
    >
      <div className='flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 md:flex-nowrap md:gap-3'>
        <div className='flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden'>
          {hasBreadcrumbs ? (
            breadcrumbs.map((crumb, i) => {
              const LocationIcon = i === 0 ? (crumb.icon ?? Icon) : undefined
              const crumbDrag =
                breadcrumbDrop && crumb.folderId !== undefined
                  ? {
                      isActive: breadcrumbDrop.activeIndex === i,
                      onDragOver: (e: DragEvent<HTMLElement>) =>
                        breadcrumbDrop.onDragOver(e, crumb.folderId as string | null, i),
                      onDragLeave: (e: DragEvent<HTMLElement>) =>
                        breadcrumbDrop.onDragLeave(e, i),
                      onDrop: (e: DragEvent<HTMLElement>) =>
                        breadcrumbDrop.onDrop(e, crumb.folderId as string | null),
                    }
                  : undefined

              return (
                <Fragment key={`${crumb.label}-${i}`}>
                  {i > 0 && (
                    <span className='mx-0.5 shrink-0 select-none text-[var(--text-icon)] text-sm'>
                      /
                    </span>
                  )}
                  {LocationIcon ? (
                    <BreadcrumbLocationPopover
                      icon={LocationIcon}
                      breadcrumbs={breadcrumbs}
                      veilBoundaryRef={headerRef}
                      drag={crumbDrag}
                    />
                  ) : (
                    <BreadcrumbSegment
                      icon={crumb.icon}
                      label={crumb.label}
                      onClick={crumb.onClick}
                      dropdownItems={crumb.dropdownItems}
                      editing={crumb.editing}
                      terminal={crumb.terminal}
                      drag={crumbDrag}
                    />
                  )}
                </Fragment>
              )
            })
          ) : (
            <span className={cn(chipGeometryClass, 'inline-flex shrink-0 cursor-default')}>
              {TitleIcon && <TitleIcon className={chipContentIconClass} />}
              {titleLabel && (
                <span className='block whitespace-nowrap text-[var(--text-body)] text-sm'>
                  {titleLabel}
                </span>
              )}
            </span>
          )}
        </div>

        {(aside || orderedActions.length > 0) && (
          <div className='ml-auto flex max-w-full shrink-0 flex-wrap items-center gap-1.5'>
            {aside}
            {orderedActions.map((action) => (
              <Chip
                key={action.id ?? action.text}
                variant={action.variant}
                active={action.active}
                leftIcon={action.icon}
                mobileIconOnly={Boolean(action.icon)}
                disabled={action.disabled}
                title={action.tooltip ?? action.text}
                onClick={action.onSelect}
              >
                {action.text}
              </Chip>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})

export function ResourceOptions<T extends string = SortColumn>({
  search,
  sort,
  filterTags,
  filterContent,
  filterActive,
  aside,
  asideEnd,
  trailing,
}: {
  search?: SearchConfig
  sort?: SortConfig<T>
  filterTags?: FilterTag[]
  filterContent?: ReactNode
  filterActive?: boolean
  aside?: ReactNode
  asideEnd?: ReactNode
  trailing?: ReactNode
}) {
  const [openMenu, setOpenMenu] = useState<'filter' | 'sort' | null>(null)
  const filterBtnRef = useRef<HTMLButtonElement>(null)
  const sortBtnRef = useRef<HTMLButtonElement>(null)

  const hasContent =
    search ||
    sort ||
    filterContent ||
    aside ||
    asideEnd ||
    trailing ||
    (filterTags && filterTags.length > 0)
  if (!hasContent) return null

  return (
    <div className={cn('border-[var(--border)] border-b px-4 py-2.5', search && 'md:px-6')}>
      <div className='flex flex-wrap items-center gap-y-2 max-md:gap-x-1 md:flex-nowrap'>
        {search && (
          <div className='relative flex min-w-0 flex-1 items-center gap-1.5'>
            <Search className='pointer-events-none size-[14px] shrink-0 text-[var(--text-muted)]' />
            <input
              ref={search.inputRef}
              type='text'
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              placeholder={search.placeholder ?? 'Search...'}
              className='min-w-[80px] flex-1 bg-transparent py-1 text-[var(--text-body)] text-sm outline-hidden placeholder:text-[var(--text-muted)]'
            />
            {search.value && (
              <button
                type='button'
                aria-label='Clear search'
                onClick={search.onClearAll ?? (() => search.onChange(''))}
                className='mr-0.5 flex size-[14px] shrink-0 items-center justify-center text-[var(--text-muted)] transition-colors hover:text-[var(--text-body)]'
              >
                <X className='size-[12px]' />
              </button>
            )}
          </div>
        )}

        <div
          className={cn(
            'flex min-w-0 flex-wrap items-center gap-1.5 md:shrink-0 md:flex-nowrap',
            search && 'max-md:contents',
            search && !trailing && 'ml-auto'
          )}
        >
          {aside && (
            <div
              className={cn(
                'flex min-w-0 flex-wrap items-center gap-1.5 md:flex-nowrap',
                search && 'max-md:order-last max-md:basis-full'
              )}
            >
              {aside}
            </div>
          )}

          <div
            className={cn(
              'flex min-w-0 flex-wrap items-center gap-1 md:flex-nowrap',
              search && 'max-md:contents'
            )}
          >
            {Boolean(filterTags?.length) && (
              <div
                className={cn(
                  'flex min-w-0 flex-wrap items-center gap-1 md:flex-nowrap',
                  search && 'max-md:order-last max-md:basis-full'
                )}
              >
                {filterTags?.map((tag) => (
                  <Chip
                    key={tag.label}
                    rightIcon={X}
                    onClick={tag.onRemove}
                    className='max-md:max-w-full'
                  >
                    {tag.label}
                  </Chip>
                ))}
              </div>
            )}

            {filterContent && (
              <>
                <Chip
                  ref={filterBtnRef}
                  active={Boolean(filterActive) || openMenu === 'filter'}
                  leftIcon={ListFilter}
                  mobileIconOnly
                  onClick={() =>
                    setOpenMenu((curr) => (curr === 'filter' ? null : 'filter'))
                  }
                >
                  Filter
                </Chip>
                <FloatingMenu
                  open={openMenu === 'filter'}
                  onOpenChange={(open) =>
                    setOpenMenu((curr) => (open ? 'filter' : curr === 'filter' ? null : curr))
                  }
                  anchorRef={filterBtnRef}
                  align='end'
                  className='w-fit rounded-xl p-0 shadow-xs'
                >
                  {filterContent}
                </FloatingMenu>
              </>
            )}

            {sort && (
              <>
                <Chip
                  ref={sortBtnRef}
                  active={Boolean(sort.active) || openMenu === 'sort'}
                  leftIcon={ArrowUpDown}
                  mobileIconOnly
                  onClick={() => setOpenMenu((curr) => (curr === 'sort' ? null : 'sort'))}
                >
                  Sort
                </Chip>
                <FloatingMenu
                  open={openMenu === 'sort'}
                  onOpenChange={(open) =>
                    setOpenMenu((curr) => (open ? 'sort' : curr === 'sort' ? null : curr))
                  }
                  anchorRef={sortBtnRef}
                  align='end'
                  className='min-w-[180px]'
                >
                  {sort.active && sort.onClear && (
                    <>
                      <MenuItem
                        icon={<X />}
                        onSelect={() => {
                          sort.onClear?.()
                          setOpenMenu(null)
                        }}
                      >
                        Clear sort
                      </MenuItem>
                      <MenuSeparator />
                    </>
                  )}
                  {sort.options.map((opt) => {
                    const isActive = sort.active?.column === opt.id
                    const OptIcon = opt.icon
                    const DirIcon = isActive
                      ? sort.active?.direction === 'asc'
                        ? ArrowUp
                        : ArrowDown
                      : null
                    return (
                      <MenuItem
                        key={opt.id}
                        icon={OptIcon ? <OptIcon /> : undefined}
                        trailing={
                          DirIcon ? (
                            <DirIcon className='size-[12px] text-[var(--text-tertiary)]' />
                          ) : undefined
                        }
                        onSelect={() => {
                          if (isActive) {
                            sort.onSort(opt.id, sort.active?.direction === 'asc' ? 'desc' : 'asc')
                          } else {
                            sort.onSort(opt.id, 'desc')
                          }
                        }}
                      >
                        {opt.label}
                      </MenuItem>
                    )
                  })}
                </FloatingMenu>
              </>
            )}
          </div>

          {asideEnd}
        </div>

        {trailing && <div className='ml-auto flex shrink-0 items-center gap-1.5'>{trailing}</div>}
      </div>
    </div>
  )
}

function buildGridTemplateColumns(columns: readonly ResourceColumn[], hasCheckbox: boolean): string {
  const weights = columns.map(
    (col, idx) => (idx === 0 ? 2.5 : 1.0) * (col.widthMultiplier ?? 1)
  )
  const tracks = weights.map((w) => `minmax(0, ${w}fr)`)
  return hasCheckbox ? `52px ${tracks.join(' ')}` : tracks.join(' ')
}

export const ResourceTable = memo(function ResourceTable({
  columns,
  rows,
  selectable,
  rowDragDrop,
  onRowClick,
  onRowContextMenu,
  emptyState,
  pagination,
  overlay,
  scrollContainerRef,
}: {
  columns: readonly ResourceColumn[]
  rows: ResourceRow[]
  selectable?: SelectableConfig
  rowDragDrop?: RowDragDropConfig
  onRowClick?: (rowId: string) => void
  onRowContextMenu?: (e: React.MouseEvent, rowId: string) => void
  emptyState?: ReactNode
  pagination?: PaginationConfig
  overlay?: ReactNode
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>
}) {
  const hasCheckbox = Boolean(selectable)
  const gridTemplateColumns = useMemo(
    () => buildGridTemplateColumns(columns, hasCheckbox),
    [columns, hasCheckbox]
  )

  const bodyDrop = rowDragDrop?.body

  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden'>
      <div
        ref={scrollContainerRef}
        onDragOver={bodyDrop?.onDragOver}
        onDragLeave={bodyDrop?.onDragLeave}
        onDrop={bodyDrop?.onDrop}
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-auto',
          bodyDrop?.isActive &&
            'bg-[var(--surface-1)] outline outline-1 outline-[var(--text-subtle)] outline-offset-[-2px]'
        )}
      >
        <div role='table' className='flex min-w-[680px] flex-1 flex-col'>
          {/* Sticky Header */}
          <div
            role='row'
            style={{ gridTemplateColumns }}
            className='sticky top-0 z-10 grid items-center border-[var(--border)] border-b bg-[var(--bg)] select-none'
          >
            {hasCheckbox && selectable && (
              <div role='columnheader' className='flex h-10 items-center py-2.5 pr-0 pl-5'>
                <input
                  type='checkbox'
                  checked={selectable.isAllSelected}
                  disabled={selectable.disabled || rows.length === 0}
                  onChange={(e) => selectable.onSelectAll(e.target.checked)}
                  aria-label='Select all rows'
                  className='size-[14px] cursor-pointer rounded border-[var(--border)] accent-[var(--text-primary)]'
                />
              </div>
            )}
            {columns.map((col) => (
              <div
                key={col.id}
                role='columnheader'
                className='flex h-10 items-center truncate px-3 py-1.5 font-normal text-[var(--text-muted)] text-small md:px-6'
              >
                {col.header}
              </div>
            ))}
          </div>

          {/* Body or Empty State */}
          {rows.length === 0 && emptyState ? (
            <div className='flex min-h-[380px] flex-1 flex-col items-center justify-center'>
              {emptyState}
            </div>
          ) : (
            <div role='rowgroup'>
              {rows.map((row) => {
                const isSelected = selectable?.selectedIds.has(row.id) ?? false
                const hasActiveSelection = (selectable?.selectedIds.size ?? 0) > 0
                const isDraggable = rowDragDrop?.isRowDraggable?.(row.id) ?? false
                const isDropTarget = rowDragDrop?.isRowDropTarget?.(row.id) ?? false
                const isActiveDropTarget = rowDragDrop?.activeDropTargetId === row.id
                const isDragging = rowDragDrop?.draggedRowIds?.has(row.id) ?? false
                const isAnyDragActive = rowDragDrop?.isAnyDragActive ?? false

                return (
                  <div
                    key={row.id}
                    role='row'
                    data-resource-row
                    data-row-id={row.id}
                    style={{ gridTemplateColumns }}
                    draggable={isDraggable}
                    onDragStart={(e) => rowDragDrop?.onDragStart?.(e, row.id)}
                    onDragOver={(e) => isDropTarget && rowDragDrop?.onDragOver?.(e, row.id)}
                    onDragLeave={(e) => isDropTarget && rowDragDrop?.onDragLeave?.(e, row.id)}
                    onDrop={(e) => isDropTarget && rowDragDrop?.onDrop?.(e, row.id)}
                    onDragEnd={(e) => rowDragDrop?.onDragEnd?.(e, row.id)}
                    onContextMenu={(e) => {
                      if (onRowContextMenu) {
                        e.preventDefault()
                        onRowContextMenu(e, row.id)
                      }
                    }}
                    onClick={(e) => {
                      if (
                        selectable &&
                        !selectable.disabled &&
                        (e.shiftKey || e.metaKey || e.ctrlKey || hasActiveSelection || !onRowClick)
                      ) {
                        e.preventDefault()
                        selectable.onSelectRow(row.id, !isSelected, e.shiftKey)
                        return
                      }
                      onRowClick?.(row.id)
                    }}
                    className={cn(
                      'grid w-full transition-colors select-none',
                      !isAnyDragActive && !isSelected && chipHoverSurfaceClass,
                      onRowClick && 'cursor-pointer',
                      isDraggable && 'cursor-grab active:cursor-grabbing',
                      isSelected && chipActiveSurfaceClass,
                      isActiveDropTarget && chipDropTargetSurfaceClass,
                      (isDragging || (isAnyDragActive && isSelected && !isActiveDropTarget)) &&
                        'opacity-50'
                    )}
                  >
                    {hasCheckbox && selectable && (
                      <div
                        role='cell'
                        className='flex items-center py-2.5 pr-0 pl-5'
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type='checkbox'
                          checked={isSelected}
                          disabled={selectable.disabled}
                          aria-label='Select row'
                          onChange={(e) => {
                            const native = e.nativeEvent as MouseEvent
                            selectable.onSelectRow(row.id, e.target.checked, native.shiftKey)
                          }}
                          className='size-[14px] cursor-pointer rounded border-[var(--border)] accent-[var(--text-primary)]'
                        />
                      </div>
                    )}

                    {columns.map((col, colIndex) => {
                      const cell = row.cells[col.id]
                      return (
                        <div
                          key={col.id}
                          role='cell'
                          className='flex min-h-11 min-w-0 items-center gap-1 px-3 py-0 md:min-h-0 md:px-6 md:py-2.5'
                        >
                          {cell?.editing ? (
                            <span className={cn('flex min-w-0 flex-1 items-center', chipContentGap)}>
                              {cell.icon && (
                                <span className={cellIconNodeClass}>{cell.icon}</span>
                              )}
                              <InlineRenameInput
                                value={cell.editing.value}
                                onChange={cell.editing.onChange}
                                onSubmit={cell.editing.onSubmit}
                                onCancel={cell.editing.onCancel}
                                disabled={cell.editing.disabled}
                              />
                            </span>
                          ) : cell?.content ? (
                            <>{cell.content}</>
                          ) : (
                            <span className={cn('flex min-w-0 items-center', chipContentGap)}>
                              {cell?.icon && (
                                <span className={cellIconNodeClass}>{cell.icon}</span>
                              )}
                              <span
                                className={cn(chipContentLabelClass, 'truncate')}
                                title={cell?.label || undefined}
                              >
                                {cell?.highlight && cell.label ? (
                                  <SearchHighlight
                                    text={cell.label}
                                    searchQuery={cell.highlight}
                                  />
                                ) : (
                                  cell?.label || EMPTY_CELL_PLACEHOLDER
                                )}
                              </span>
                              {cell?.pinned && (
                                <Pin
                                  className='size-[12px] shrink-0 text-[var(--text-icon)]'
                                  aria-label='Pinned'
                                />
                              )}
                            </span>
                          )}

                          {colIndex === 0 && onRowContextMenu && (
                            <button
                              type='button'
                              aria-label={`Actions for ${cell?.label || 'row'}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                onRowContextMenu(e, row.id)
                              }}
                              className='ml-auto flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--text-icon)] opacity-0 transition-opacity hover:bg-[var(--surface-active)] max-md:opacity-100 [div[data-resource-row]:hover_&]:opacity-100'
                            >
                              <MoreHorizontal className='size-[14px]' />
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className='flex shrink-0 items-center justify-center border-[var(--border)] border-t bg-[var(--bg)] px-4 py-2'>
          <div className='flex items-center p-1'>
            <button
              type='button'
              aria-label='Previous page'
              disabled={pagination.currentPage <= 1}
              onClick={() => pagination.onPageChange(pagination.currentPage - 1)}
              className='flex size-7 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-body)] disabled:pointer-events-none disabled:opacity-40'
            >
              <ChevronLeft className='size-3.5' />
            </button>
            <div className='mx-3 flex items-center gap-4'>
              {Array.from({ length: Math.min(pagination.totalPages, 5) }, (_, i) => {
                let page: number
                if (pagination.totalPages <= 5) {
                  page = i + 1
                } else if (pagination.currentPage <= 3) {
                  page = i + 1
                } else if (pagination.currentPage >= pagination.totalPages - 2) {
                  page = pagination.totalPages - 4 + i
                } else {
                  page = pagination.currentPage - 2 + i
                }
                if (page < 1 || page > pagination.totalPages) return null
                return (
                  <button
                    key={page}
                    type='button'
                    onClick={() => pagination.onPageChange(page)}
                    className={cn(
                      'h-auto cursor-pointer bg-transparent p-0 text-sm transition-colors hover:text-[var(--text-body)]',
                      page === pagination.currentPage
                        ? 'font-medium text-[var(--text-body)]'
                        : 'text-[var(--text-muted)]'
                    )}
                  >
                    {page}
                  </button>
                )
              })}
            </div>
            <button
              type='button'
              aria-label='Next page'
              disabled={pagination.currentPage >= pagination.totalPages}
              onClick={() => pagination.onPageChange(pagination.currentPage + 1)}
              className='flex size-7 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-body)] disabled:pointer-events-none disabled:opacity-40'
            >
              <ChevronRight className='size-3.5' />
            </button>
          </div>
        </div>
      )}

      {overlay}
    </div>
  )
})

function renderMoveTree(
  nodes: MoveOptionNode[],
  onMove: (optionValue: string) => void
): ReactNode {
  return nodes.map((node) => {
    if (node.children.length > 0) {
      return (
        <MenuSub key={node.value} icon={<Folder />} label={node.label}>
          <MenuItem icon={<Folder />} onSelect={() => onMove(node.value)}>
            Move into {node.label}
          </MenuItem>
          <MenuSeparator />
          {renderMoveTree(node.children, onMove)}
        </MenuSub>
      )
    }
    return (
      <MenuItem key={node.value} icon={<Folder />} onSelect={() => onMove(node.value)}>
        {node.label}
      </MenuItem>
    )
  })
}

export function ResourceActionBar({
  selectedCount,
  onDownload,
  onMove,
  moveOptions,
  onDelete,
  isLoading = false,
  maxSelectable,
  className,
}: {
  selectedCount: number
  onDownload?: () => void
  onMove?: (optionValue: string) => void
  moveOptions?: MoveOptionNode[]
  onDelete?: () => void
  isLoading?: boolean
  maxSelectable?: number
  className?: string
}) {
  const [moveOpen, setMoveOpen] = useState(false)
  const moveBtnRef = useRef<HTMLButtonElement>(null)

  if (selectedCount === 0) return null

  const exceedsLimit = maxSelectable !== undefined && selectedCount > maxSelectable
  const actionsDisabled = isLoading || exceedsLimit

  return (
    <div
      className={cn(
        '-translate-x-1/2 fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-[var(--z-dropdown)] max-w-[calc(100%_-_2rem)] md:max-w-none',
        className
      )}
    >
      <div className='flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5'>
        <span
          className={cn(
            'min-w-0 px-1 text-small',
            exceedsLimit ? 'text-[var(--text-error)]' : 'text-[var(--text-secondary)]'
          )}
        >
          {exceedsLimit
            ? `${selectedCount} selected · select ${maxSelectable} or fewer`
            : `${selectedCount} selected`}
        </span>
        <div className='flex items-center gap-[5px]'>
          {onDownload && (
            <BulkActionButton
              aria-label='Download'
              title='Download'
              disabled={actionsDisabled}
              onClick={onDownload}
            >
              <Download className='size-[12px]' />
            </BulkActionButton>
          )}
          {onMove && moveOptions && moveOptions.length > 0 && (
            <>
              <BulkActionButton
                ref={moveBtnRef}
                aria-label='Move'
                title='Move'
                disabled={actionsDisabled}
                onClick={() => setMoveOpen((o) => !o)}
              >
                <Folder className='size-[12px]' />
              </BulkActionButton>
              <FloatingMenu
                open={moveOpen}
                onOpenChange={setMoveOpen}
                anchorRef={moveBtnRef}
                side='top'
                align='center'
              >
                <MenuItem
                  icon={<Folder />}
                  onSelect={() => {
                    setMoveOpen(false)
                    onMove(moveOptions[0].value)
                  }}
                >
                  {moveOptions[0].label}
                </MenuItem>
                {moveOptions.length > 1 && <MenuSeparator />}
                {renderMoveTree(moveOptions.slice(1), (val) => {
                  setMoveOpen(false)
                  onMove(val)
                })}
              </FloatingMenu>
            </>
          )}
          {onDelete && (
            <BulkActionButton
              aria-label='Delete'
              title='Delete'
              disabled={actionsDisabled}
              onClick={onDelete}
            >
              <Trash2 className='size-[12px]' />
            </BulkActionButton>
          )}
        </div>
      </div>
    </div>
  )
}

export const Resource = Object.assign(ResourceRoot, {
  Header: ResourceHeader,
  Options: ResourceOptions,
  Table: ResourceTable,
})

export function FilterSection({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string
  options: Array<{ value: string; label: string }>
  selected: string[]
  onToggle: (value: string) => void
}) {
  return (
    <div className='py-1'>
      <div className='px-2 py-1 text-[var(--text-muted)] text-small'>{title}</div>
      <div className='flex flex-col gap-0.5'>
        {options.map((opt) => {
          const active = selected.includes(opt.value)
          return (
            <button
              key={opt.value}
              type='button'
              onClick={() => onToggle(opt.value)}
              className='flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--text-body)] hover:bg-[var(--surface-hover)]'
            >
              <span className='truncate'>{opt.label}</span>
              {active && <Check className='size-[13px] shrink-0 text-[var(--brand-secondary)]' />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export { ChevronRight }
