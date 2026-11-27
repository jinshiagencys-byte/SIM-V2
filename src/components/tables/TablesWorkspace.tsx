import { useMemo, useRef, useState } from 'react'
import {
  Calendar,
  Columns3,
  Download,
  Folder,
  FolderPlus,
  Hash,
  Plus,
  Rows3,
  Search,
  Table2,
  Trash2,
  Type,
  Upload,
} from 'lucide-react'
import {
  createTable,
  createTableFolder,
  deleteTable,
  deleteTableFolder,
  deleteTableRow,
  insertTableRows,
  patchTable,
  renameTableFolder,
  updateTableRow,
} from '@/src/api/sim-client'
import {
  EmptyState,
  EmptyStateDocsLink,
  HAIRLINE,
  MASK_NO_REPEAT,
  ResourceNoResults,
} from '@/src/components/files/FilesEmptyState'
import {
  type BreadcrumbItem,
  FilterSection,
  Resource,
  ResourceActionBar,
  type ResourceColumn,
  type ResourceRow,
  type SortOption,
} from '@/src/components/files/ResourceShell'
import { Chip } from '@/src/components/ui/Chip'
import { Modal, useToast } from '@/src/components/ui/OverlayPrimitives'
import type { SortDirection, WorkspaceMember } from '@/src/types/files'
import type { TableColumnDef, TableColumnType, TableFolder, WorkspaceTable } from '@/src/types/sim'
import { cn, formatExactTime, formatRelativeTime } from '@/src/utils/file-utils'

interface TablesWorkspaceProps {
  tables: WorkspaceTable[]
  tableFolders: TableFolder[]
  members: WorkspaceMember[]
  selectedTableId: string | null
  onSelectTable: (id: string | null) => void
  onTablesChanged: () => Promise<void>
}

const TABLE_COLUMNS: ResourceColumn[] = [
  { id: 'name', header: 'Name', widthMultiplier: 1.2 },
  { id: 'columns', header: 'Columns', widthMultiplier: 0.7 },
  { id: 'rows', header: 'Rows', widthMultiplier: 0.7 },
  { id: 'created', header: 'Created' },
  { id: 'owner', header: 'Owner' },
  { id: 'updated', header: 'Last Updated' },
]

type TableSortCol = 'name' | 'columns' | 'rows' | 'created' | 'updated'

const TABLE_SORT_OPTIONS: SortOption<TableSortCol>[] = [
  { id: 'name', label: 'Name', icon: Type },
  { id: 'columns', label: 'Columns', icon: Columns3 },
  { id: 'rows', label: 'Rows', icon: Rows3 },
  { id: 'created', label: 'Created', icon: Calendar },
  { id: 'updated', label: 'Last Updated', icon: Hash },
]

function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i]
    if (ch === '"') {
      if (inQuotes && csvText[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && csvText[i + 1] === '\n') i++
      if (cur.trim().length > 0) lines.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim().length > 0) lines.push(cur)
  if (lines.length === 0) return { headers: [], rows: [] }

  const splitLine = (line: string): string[] => {
    const out: string[] = []
    let cell = ''
    let q = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          q = !q
        }
      } else if (ch === ',' && !q) {
        out.push(cell.trim())
        cell = ''
      } else {
        cell += ch
      }
    }
    out.push(cell.trim())
    return out
  }

  const rawHeaders = splitLine(lines[0]).map((h, idx) =>
    (h || `col_${idx + 1}`).replace(/[^a-zA-Z0-9_]/g, '_')
  )
  const rows = lines.slice(1).map((line) => {
    const vals = splitLine(line)
    const obj: Record<string, string> = {}
    rawHeaders.forEach((h, idx) => {
      obj[h] = vals[idx] ?? ''
    })
    return obj
  })
  return { headers: rawHeaders, rows }
}

function TablesGraphic() {
  return (
    <svg
      viewBox='0 0 210 132'
      width={196}
      height={124}
      fill='none'
      aria-hidden='true'
      focusable='false'
      className={cn(
        'block max-w-none shrink-0',
        '[-webkit-mask-image:linear-gradient(to_right,#000_55%,transparent_100%),linear-gradient(to_bottom,#000_58%,transparent_100%)] [mask-image:linear-gradient(to_right,#000_55%,transparent_100%),linear-gradient(to_bottom,#000_58%,transparent_100%)] [-webkit-mask-composite:source-in] [mask-composite:intersect]',
        MASK_NO_REPEAT
      )}
    >
      <rect x='14' y='12' width='182' height='108' rx='8' fill='var(--surface-2)' {...HAIRLINE} />
      <line x1='74' y1='12' x2='74' y2='120' {...HAIRLINE} />
      <line x1='130' y1='12' x2='130' y2='120' {...HAIRLINE} />
      {[34, 56, 78, 100].map((y) => (
        <line key={y} x1='14' y1={y} x2='196' y2={y} {...HAIRLINE} />
      ))}
      <rect x='14' y='56' width='60' height='22' rx='3' stroke='var(--text-subtle)' strokeWidth='1.3' />
      {[21, 43, 65, 87, 108].map((y, idx) => (
        <g key={y}>
          <rect x='22' y={y} width={32 + (idx % 2) * 10} height='4' rx='2' fill='var(--surface-6)' />
          <rect x='82' y={y} width={22 + ((idx + 1) % 2) * 10} height='4' rx='2' fill='var(--surface-5)' />
          <rect x='138' y={y} width='24' height='4' rx='2' fill='var(--surface-5)' />
        </g>
      ))}
    </svg>
  )
}

export function TablesWorkspace({
  tables,
  tableFolders,
  members,
  selectedTableId,
  onSelectTable,
  onTablesChanged,
}: TablesWorkspaceProps) {
  const toast = useToast()
  const csvInputRef = useRef<HTMLInputElement>(null)
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null)
  const [searchList, setSearchList] = useState('')
  const [rowStatusFilter, setRowStatusFilter] = useState<string[]>([])
  const [sortCol, setSortCol] = useState<TableSortCol | null>(null)
  const [sortDir, setSortDir] = useState<SortDirection>('asc')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null)
  const [renameFolderValue, setRenameFolderValue] = useState('')

  // Detail state
  const [rowSearch, setRowSearch] = useState('')
  const [newTableOpen, setNewTableOpen] = useState(false)
  const [newTableName, setNewTableName] = useState('')
  const [newTableDesc, setNewTableDesc] = useState('')
  const [newColOpen, setNewColOpen] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [newColType, setNewColType] = useState<TableColumnType>('text')

  const activeTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId]
  )

  const membersById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const folderById = useMemo(() => new Map(tableFolders.map((f) => [f.id, f])), [tableFolders])

  const filteredListEntries = useMemo(() => {
    const q = searchList.trim().toLowerCase()
    const isFiltering = q.length > 0 || rowStatusFilter.length > 0

    const visibleFolders = tableFolders.filter((f) => {
      if (!isFiltering) return (f.parentId ?? null) === currentFolderId
      if (rowStatusFilter.length > 0) return false
      return f.name.toLowerCase().includes(q)
    })

    const visibleTables = tables.filter((t) => {
      if (!isFiltering && (t.folderId ?? null) !== currentFolderId) return false
      if (q && !t.name.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) {
        return false
      }
      if (rowStatusFilter.length > 0) {
        const isPopulated = t.rows.length > 0
        const wantsPop = rowStatusFilter.includes('populated')
        const wantsEmpty = rowStatusFilter.includes('empty')
        if (wantsPop && !wantsEmpty && !isPopulated) return false
        if (wantsEmpty && !wantsPop && isPopulated) return false
      }
      return true
    })

    const mul = sortDir === 'asc' ? 1 : -1
    visibleTables.sort((a, b) => {
      const col = sortCol || 'name'
      if (col === 'columns') return (a.columns.length - b.columns.length) * mul
      if (col === 'rows') return (a.rows.length - b.rows.length) * mul
      if (col === 'created') return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * mul
      if (col === 'updated') return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * mul
      return a.name.localeCompare(b.name) * mul
    })

    return { visibleFolders, visibleTables, isFiltering }
  }, [tables, tableFolders, currentFolderId, searchList, rowStatusFilter, sortCol, sortDir])

  const rows: ResourceRow[] = useMemo(() => {
    const makeOwnerCell = (ownerId?: string) => {
      const m = (ownerId && membersById.get(ownerId)) || members[0]
      if (!m) return { label: 'Member' }
      return {
        label: m.name,
        content: (
          <span className='flex min-w-0 items-center gap-2'>
            <span
              style={{ backgroundColor: m.color }}
              className='flex size-[18px] shrink-0 items-center justify-center rounded-full text-[9.5px] font-semibold text-white'
            >
              {m.initials}
            </span>
            <span className='truncate text-[13px] text-[var(--text-body)]'>{m.name}</span>
          </span>
        ),
      }
    }

    const folderRows: ResourceRow[] = filteredListEntries.visibleFolders.map((fld) => ({
      id: `tfld:${fld.id}`,
      cells: {
        name: {
          icon: <Folder />,
          label: fld.name,
          editing:
            renamingFolderId === fld.id
              ? {
                  value: renameFolderValue,
                  onChange: setRenameFolderValue,
                  onSubmit: async () => {
                    if (renameFolderValue.trim()) {
                      await renameTableFolder(fld.id, renameFolderValue.trim())
                      await onTablesChanged()
                    }
                    setRenamingFolderId(null)
                  },
                  onCancel: () => setRenamingFolderId(null),
                }
              : undefined,
        },
        columns: { label: '—' },
        rows: { label: '—' },
        created: {
          label: formatRelativeTime(fld.createdAt),
          content: (
            <span title={formatExactTime(fld.createdAt)} className='text-[var(--text-secondary)] text-sm'>
              {formatRelativeTime(fld.createdAt)}
            </span>
          ),
        },
        owner: makeOwnerCell(),
        updated: {
          label: formatRelativeTime(fld.updatedAt),
          content: (
            <span title={formatExactTime(fld.updatedAt)} className='text-[var(--text-secondary)] text-sm'>
              {formatRelativeTime(fld.updatedAt)}
            </span>
          ),
        },
      },
    }))

    const tableRows: ResourceRow[] = filteredListEntries.visibleTables.map((tbl) => ({
      id: tbl.id,
      cells: {
        name: {
          icon: <Table2 />,
          label: tbl.name,
          highlight: searchList,
        },
        columns: {
          label: String(tbl.columns.length),
          content: (
            <span className='font-mono text-[var(--text-secondary)] text-sm tabular-nums'>
              {tbl.columns.length}
            </span>
          ),
        },
        rows: {
          label: String(tbl.rows.length),
          content: (
            <span className='font-mono text-[var(--text-secondary)] text-sm tabular-nums'>
              {tbl.rows.length}
            </span>
          ),
        },
        created: {
          label: formatRelativeTime(tbl.createdAt),
          content: (
            <span title={formatExactTime(tbl.createdAt)} className='text-[var(--text-secondary)] text-sm'>
              {formatRelativeTime(tbl.createdAt)}
            </span>
          ),
        },
        owner: makeOwnerCell(tbl.ownerId),
        updated: {
          label: formatRelativeTime(tbl.updatedAt),
          content: (
            <span title={formatExactTime(tbl.updatedAt)} className='text-[var(--text-secondary)] text-sm'>
              {formatRelativeTime(tbl.updatedAt)}
            </span>
          ),
        },
      },
    }))

    return [...folderRows, ...tableRows]
  }, [
    filteredListEntries,
    membersById,
    members,
    renamingFolderId,
    renameFolderValue,
    searchList,
    onTablesChanged,
  ])

  const breadcrumbs: BreadcrumbItem[] = useMemo(() => {
    const items: BreadcrumbItem[] = [
      {
        label: 'Tables',
        icon: Table2,
        onClick:
          selectedTableId || currentFolderId
            ? () => {
                onSelectTable(null)
                setCurrentFolderId(null)
              }
            : undefined,
      },
    ]
    const chain: TableFolder[] = []
    let cur = activeTable ? activeTable.folderId ?? null : currentFolderId
    while (cur) {
      const f = folderById.get(cur)
      if (!f) break
      chain.unshift(f)
      cur = f.parentId
    }
    for (const f of chain) {
      items.push({
        label: f.name,
        icon: Folder,
        onClick: () => {
          onSelectTable(null)
          setCurrentFolderId(f.id)
        },
      })
    }
    if (activeTable) {
      items.push({ label: activeTable.name, icon: Table2, terminal: true })
    }
    return items
  }, [selectedTableId, currentFolderId, activeTable, folderById, onSelectTable])

  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text()
      const { headers, rows: parsedRows } = parseCsvText(text)
      if (headers.length === 0) {
        toast.error('CSV file has no header columns')
        return
      }
      const tableName = file.name.replace(/\.csv$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'imported_table'
      const columns: Array<Partial<TableColumnDef>> = headers.map((h) => ({
        name: h,
        type: 'text',
      }))
      const { table } = await createTable({
        name: tableName,
        description: `Imported from ${file.name}`,
        folderId: currentFolderId,
        columns,
        rows: parsedRows,
      })
      await onTablesChanged()
      onSelectTable(table.id)
      toast.success(`Imported "${table.name}" (${parsedRows.length} rows)`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import CSV')
    }
  }

  const handleCreateTable = async () => {
    const trimmed = newTableName.trim()
    if (!trimmed) return
    try {
      const { table } = await createTable({
        name: trimmed,
        description: newTableDesc.trim(),
        folderId: currentFolderId,
      })
      setNewTableOpen(false)
      setNewTableName('')
      setNewTableDesc('')
      await onTablesChanged()
      onSelectTable(table.id)
      toast.success(`Created table "${table.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create table')
    }
  }

  const handleCreateFolder = async () => {
    try {
      const { folder } = await createTableFolder('New folder', currentFolderId)
      await onTablesChanged()
      setRenamingFolderId(folder.id)
      setRenameFolderValue(folder.name)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create folder')
    }
  }

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    try {
      for (const id of ids) {
        if (id.startsWith('tfld:')) {
          await deleteTableFolder(id.slice(5))
        } else {
          await deleteTable(id)
        }
      }
      setSelectedIds(new Set())
      await onTablesChanged()
      toast.success(`Deleted ${ids.length} item${ids.length === 1 ? '' : 's'}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  const filteredDetailRows = useMemo(() => {
    if (!activeTable) return []
    const q = rowSearch.trim().toLowerCase()
    if (!q) return activeTable.rows
    return activeTable.rows.filter((r) => JSON.stringify(r.data).toLowerCase().includes(q))
  }, [activeTable, rowSearch])

  const handleAddRow = async () => {
    if (!activeTable) return
    const emptyData: Record<string, unknown> = {}
    for (const col of activeTable.columns) {
      emptyData[col.name] =
        col.type === 'boolean'
          ? false
          : col.type === 'number'
            ? 0
            : col.type === 'select' && col.options?.[0]
              ? col.options[0]
              : ''
    }
    try {
      await insertTableRows(activeTable.id, [emptyData])
      await onTablesChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to insert row')
    }
  }

  const handleAddColumn = async () => {
    if (!activeTable || !newColName.trim()) return
    const colName = newColName.trim().replace(/[^a-zA-Z0-9_]/g, '_')
    if (activeTable.columns.some((c) => c.name === colName)) {
      toast.error('Column already exists')
      return
    }
    try {
      await patchTable(activeTable.id, {
        columns: [
          ...activeTable.columns,
          {
            id: `col_${Date.now().toString(36)}`,
            name: colName,
            type: newColType,
            ...(newColType === 'select' ? { options: ['Option A', 'Option B'] } : {}),
          },
        ],
      })
      setNewColOpen(false)
      setNewColName('')
      await onTablesChanged()
      toast.success(`Added column "${colName}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add column')
    }
  }

  const handleExportCsv = () => {
    if (!activeTable) return
    const headers = activeTable.columns.map((c) => c.name)
    const lines = [
      headers.join(','),
      ...activeTable.rows.map((r) =>
        headers
          .map((h) => {
            const val = r.data[h] ?? ''
            const str = typeof val === 'object' ? JSON.stringify(val) : String(val)
            return `"${str.replace(/"/g, '""')}"`
          })
          .join(',')
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeTable.name}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className='flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg)]'>
      <input
        ref={csvInputRef}
        type='file'
        accept='.csv,text/csv'
        className='hidden'
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void handleImportCsv(f)
          e.target.value = ''
        }}
      />

      {activeTable ? (
        /* Table Detail Spreadsheet View */
        <Resource>
          <Resource.Header
            icon={Table2}
            breadcrumbs={breadcrumbs}
            aside={
              <div className='mr-1 hidden items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 sm:flex'>
                <Search className='size-3.5 text-[var(--text-muted)]' />
                <input
                  type='text'
                  value={rowSearch}
                  onChange={(e) => setRowSearch(e.target.value)}
                  placeholder='Filter rows...'
                  className='w-32 bg-transparent text-[12.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
                />
              </div>
            }
            actions={[
              {
                text: 'Column',
                icon: Plus,
                onSelect: () => setNewColOpen(true),
              },
              {
                text: 'Row',
                icon: Plus,
                onSelect: () => void handleAddRow(),
              },
              {
                text: 'Export CSV',
                icon: Download,
                onSelect: handleExportCsv,
              },
              {
                id: 'delete',
                text: 'Delete',
                icon: Trash2,
                variant: 'destructive',
                onSelect: async () => {
                  await deleteTable(activeTable.id)
                  onSelectTable(null)
                  await onTablesChanged()
                  toast.success(`Deleted "${activeTable.name}"`)
                },
              },
            ]}
          />

          {activeTable.description && (
            <div className='flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg)] px-5 py-2 text-[12px] text-[var(--text-muted)]'>
              <span>{activeTable.description}</span>
              <span className='font-mono tabular-nums'>
                {activeTable.rows.length} rows · Updated {formatRelativeTime(activeTable.updatedAt)}
              </span>
            </div>
          )}

          <div className='flex-1 overflow-auto'>
            <table className='w-full border-collapse text-left text-[12.5px]'>
              <thead className='sticky top-0 z-10 bg-[var(--surface-3)]'>
                <tr>
                  <th className='w-10 border-b border-r border-[var(--border)] px-3 py-2 font-mono text-[11px] font-medium text-[var(--text-muted)]'>
                    #
                  </th>
                  {activeTable.columns.map((col) => (
                    <th
                      key={col.id}
                      className='min-w-[160px] border-b border-r border-[var(--border)] px-3 py-2 font-medium text-[var(--text-primary)]'
                    >
                      <div className='flex items-center justify-between gap-2'>
                        <span className='truncate'>{col.name}</span>
                        <span className='font-mono text-[10.5px] font-normal text-[var(--text-muted)]'>
                          {col.type}
                        </span>
                      </div>
                    </th>
                  ))}
                  <th className='w-11 border-b border-[var(--border)] px-2 py-2' />
                </tr>
              </thead>
              <tbody>
                {filteredDetailRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeTable.columns.length + 2}
                      className='px-5 py-10 text-center text-[13px] text-[var(--text-muted)]'
                    >
                      No rows match this view. Click &ldquo;+ Row&rdquo; to insert a record.
                    </td>
                  </tr>
                ) : (
                  filteredDetailRows.map((row, idx) => (
                    <tr key={row.id} className='hover:bg-[var(--surface-hover)]'>
                      <td className='border-b border-r border-[var(--border)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
                        {idx + 1}
                      </td>
                      {activeTable.columns.map((col) => {
                        const rawVal = row.data[col.name]
                        return (
                          <td
                            key={col.id}
                            className='border-b border-r border-[var(--border)] px-2 py-1'
                          >
                            {col.type === 'boolean' ? (
                              <input
                                type='checkbox'
                                checked={Boolean(rawVal)}
                                onChange={async (e) => {
                                  await updateTableRow(activeTable.id, row.id, {
                                    [col.name]: e.target.checked,
                                  })
                                  await onTablesChanged()
                                }}
                              />
                            ) : col.type === 'select' && col.options && col.options.length > 0 ? (
                              <select
                                value={String(rawVal ?? '')}
                                onChange={async (e) => {
                                  await updateTableRow(activeTable.id, row.id, {
                                    [col.name]: e.target.value,
                                  })
                                  await onTablesChanged()
                                }}
                                className='w-full bg-transparent py-0.5 text-[12.5px] text-[var(--text-primary)] outline-none'
                              >
                                <option value=''>—</option>
                                {col.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={col.type === 'number' ? 'number' : 'text'}
                                defaultValue={
                                  rawVal === undefined || rawVal === null
                                    ? ''
                                    : typeof rawVal === 'object'
                                      ? JSON.stringify(rawVal)
                                      : String(rawVal)
                                }
                                onBlur={async (e) => {
                                  const nextVal =
                                    col.type === 'number'
                                      ? Number(e.target.value)
                                      : e.target.value
                                  if (String(rawVal ?? '') !== String(nextVal)) {
                                    await updateTableRow(activeTable.id, row.id, {
                                      [col.name]: nextVal,
                                    })
                                    await onTablesChanged()
                                  }
                                }}
                                className={cn(
                                  'w-full bg-transparent px-1 py-0.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:rounded focus:bg-[var(--surface-2)] focus:ring-1 focus:ring-[var(--brand-secondary)]',
                                  col.type === 'number' && 'font-mono tabular-nums'
                                )}
                              />
                            )}
                          </td>
                        )
                      })}
                      <td className='border-b border-[var(--border)] px-2 py-1 text-center'>
                        <button
                          type='button'
                          title='Delete row'
                          onClick={async () => {
                            await deleteTableRow(activeTable.id, row.id)
                            await onTablesChanged()
                          }}
                          className='rounded p-1 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500'
                        >
                          <Trash2 className='size-3.5' />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Resource>
      ) : (
        /* Tables List View matching Screenshot 3 */
        <Resource>
          <Resource.Header
            icon={Table2}
            title={currentFolderId ? undefined : 'Tables'}
            breadcrumbs={currentFolderId ? breadcrumbs : undefined}
            actions={[
              {
                text: 'Import CSV',
                icon: Upload,
                onSelect: () => csvInputRef.current?.click(),
              },
              {
                text: 'New folder',
                icon: FolderPlus,
                onSelect: () => void handleCreateFolder(),
              },
              {
                text: 'New table',
                icon: Plus,
                variant: 'primary',
                onSelect: () => setNewTableOpen(true),
              },
            ]}
          />

          <Resource.Options
            search={{
              value: searchList,
              onChange: setSearchList,
              onClearAll: () => setSearchList(''),
              placeholder: 'Search tables...',
            }}
            filterTags={rowStatusFilter.map((v) => ({
              label: v === 'populated' ? 'Has rows' : 'Empty',
              onRemove: () => setRowStatusFilter((prev) => prev.filter((x) => x !== v)),
            }))}
            filterActive={rowStatusFilter.length > 0}
            filterContent={
              <div className='flex w-[220px] flex-col p-2'>
                <FilterSection
                  title='Records'
                  options={[
                    { value: 'populated', label: 'Has rows' },
                    { value: 'empty', label: 'Empty tables' },
                  ]}
                  selected={rowStatusFilter}
                  onToggle={(val) =>
                    setRowStatusFilter((prev) =>
                      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
                    )
                  }
                />
              </div>
            }
            sort={{
              options: TABLE_SORT_OPTIONS,
              active: sortCol ? { column: sortCol, direction: sortDir } : null,
              onSort: (col, dir) => {
                setSortCol(col)
                setSortDir(dir)
              },
              onClear: () => setSortCol(null),
            }}
          />

          <Resource.Table
            columns={TABLE_COLUMNS}
            rows={rows}
            selectable={{
              selectedIds,
              onSelectRow: (id, checked) => {
                setSelectedIds((prev) => {
                  const next = new Set(prev)
                  if (checked) next.add(id)
                  else next.delete(id)
                  return next
                })
              },
              onSelectAll: (checked) => {
                setSelectedIds(checked ? new Set(rows.map((r) => r.id)) : new Set())
              },
              isAllSelected: rows.length > 0 && rows.every((r) => selectedIds.has(r.id)),
            }}
            onRowClick={(rowId) => {
              if (rowId.startsWith('tfld:')) {
                setCurrentFolderId(rowId.slice(5))
              } else {
                onSelectTable(rowId)
              }
            }}
            emptyState={
              filteredListEntries.isFiltering ? (
                <ResourceNoResults
                  search={searchList}
                  filterCount={rowStatusFilter.length}
                  onClear={() => {
                    setSearchList('')
                    setRowStatusFilter([])
                  }}
                />
              ) : (
                <EmptyState
                  graphic={<TablesGraphic />}
                  title='Tables'
                  description='Create a table to store structured data your agents can read and write.'
                  action={
                    <>
                      <Chip
                        variant='primary'
                        leftIcon={Plus}
                        onClick={() => setNewTableOpen(true)}
                      >
                        New table
                      </Chip>
                      <EmptyStateDocsLink href='https://docs.sim.ai/tables' />
                    </>
                  }
                />
              )
            }
            overlay={
              <ResourceActionBar
                selectedCount={selectedIds.size}
                onDelete={() => void handleBulkDelete()}
              />
            }
          />
        </Resource>
      )}

      {/* New Table Modal */}
      <Modal
        open={newTableOpen}
        onOpenChange={setNewTableOpen}
        title='New table'
        description='Create a structured relational table accessible to workflow blocks and agents.'
        footer={
          <div className='flex justify-end gap-2'>
            <button
              type='button'
              onClick={() => setNewTableOpen(false)}
              className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)]'
            >
              Cancel
            </button>
            <button
              type='button'
              disabled={!newTableName.trim()}
              onClick={() => void handleCreateTable()}
              className='rounded-lg bg-[var(--text-primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] disabled:opacity-45 dark:bg-white dark:text-[var(--bg)]'
            >
              Create table
            </button>
          </div>
        }
      >
        <div className='flex flex-col gap-3'>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Table Name
            </label>
            <input
              type='text'
              value={newTableName}
              onChange={(e) => setNewTableName(e.target.value)}
              placeholder='e.g. customer_feedback'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[13px] text-[var(--text-primary)] outline-none'
            />
          </div>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Description
            </label>
            <input
              type='text'
              value={newTableDesc}
              onChange={(e) => setNewTableDesc(e.target.value)}
              placeholder='Optional table purpose'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none'
            />
          </div>
        </div>
      </Modal>

      {/* New Column Modal */}
      <Modal
        open={newColOpen}
        onOpenChange={setNewColOpen}
        title='Add Column'
        footer={
          <div className='flex justify-end gap-2'>
            <button
              type='button'
              onClick={() => setNewColOpen(false)}
              className='rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)]'
            >
              Cancel
            </button>
            <button
              type='button'
              disabled={!newColName.trim()}
              onClick={() => void handleAddColumn()}
              className='rounded-lg bg-[var(--text-primary)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-inverse)] disabled:opacity-45 dark:bg-white dark:text-[var(--bg)]'
            >
              Add Column
            </button>
          </div>
        }
      >
        <div className='flex flex-col gap-3'>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Column Name
            </label>
            <input
              type='text'
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder='e.g. score'
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[13px] text-[var(--text-primary)] outline-none'
            />
          </div>
          <div>
            <label className='mb-1 block text-[12px] font-medium text-[var(--text-secondary)]'>
              Data Type
            </label>
            <select
              value={newColType}
              onChange={(e) => setNewColType(e.target.value as TableColumnType)}
              className='w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none'
            >
              <option value='text'>text</option>
              <option value='number'>number</option>
              <option value='boolean'>boolean</option>
              <option value='select'>select</option>
              <option value='date'>date</option>
              <option value='json'>json</option>
            </select>
          </div>
        </div>
      </Modal>
    </div>
  )
}
