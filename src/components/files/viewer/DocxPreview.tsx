import { createElement, memo, type ReactNode, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileWarning,
  Loader2,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import mammoth from 'mammoth'
import { Chip } from '@/src/components/ui/Chip'
import { useToast } from '@/src/components/ui/OverlayPrimitives'
import { formatFileSize } from '@/src/utils/file-utils'

const ALLOWED_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'sup',
  'sub',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'img',
  'span',
  'div',
])

const VOID_TAGS = new Set(['br', 'hr', 'img'])

function isSafeLinkHref(raw: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (trimmed.startsWith('#')) return trimmed
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return trimmed
    }
  } catch {
    return null
  }
  return null
}

function isSafeImageSrc(raw: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed
    }
  } catch {
    return null
  }
  return null
}

function highlightTextMatches(text: string, query: string, keyPrefix: string): ReactNode {
  if (!query) return text
  const lower = text.toLowerCase()
  const q = query.toLowerCase()
  if (!lower.includes(q)) return text

  const parts: ReactNode[] = []
  let cursor = 0
  let idx = lower.indexOf(q, cursor)
  let partIdx = 0

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push(text.slice(cursor, idx))
    }
    parts.push(
      <mark
        key={`${keyPrefix}-m-${partIdx++}`}
        className='rounded-xs bg-[var(--highlight-search)] px-0.5 text-[var(--text-primary)]'
      >
        {text.slice(idx, idx + q.length)}
      </mark>
    )
    cursor = idx + q.length
    idx = lower.indexOf(q, cursor)
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor))
  }
  return parts
}

function renderSafeDocxDomNode(
  node: ChildNode,
  query: string,
  keyPath: string
): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = node.textContent || ''
    return highlightTextMatches(val, query, keyPath)
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null
  }

  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  if (!ALLOWED_TAGS.has(tag)) {
    // Unwrap unknown formatting containers cleanly instead of dropping text
    if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
      return null
    }
    return Array.from(el.childNodes).map((child, idx) =>
      renderSafeDocxDomNode(child, query, `${keyPath}-${idx}`)
    )
  }

  const props: Record<string, unknown> = { key: keyPath }

  if (tag === 'a') {
    const safeHref = isSafeLinkHref(el.getAttribute('href'))
    if (safeHref) {
      props.href = safeHref
      if (!safeHref.startsWith('#')) {
        props.target = '_blank'
        props.rel = 'noopener noreferrer'
      }
    }
  } else if (tag === 'img') {
    const safeSrc = isSafeImageSrc(el.getAttribute('src'))
    if (!safeSrc) return null
    props.src = safeSrc
    props.alt = el.getAttribute('alt') || 'Embedded document image'
  } else if (tag === 'td' || tag === 'th') {
    const colspan = Number.parseInt(el.getAttribute('colspan') || '', 10)
    const rowspan = Number.parseInt(el.getAttribute('rowspan') || '', 10)
    if (colspan > 1) props.colSpan = colspan
    if (rowspan > 1) props.rowSpan = rowspan
  } else if (tag === 'u') {
    props.className = 'underline'
  } else if (tag === 's' || tag === 'del') {
    props.className = 'line-through'
  }

  if (VOID_TAGS.has(tag)) {
    return createElement(tag, props)
  }

  const children = Array.from(el.childNodes).map((child, idx) =>
    renderSafeDocxDomNode(child, query, `${keyPath}-${idx}`)
  )
  return createElement(tag, props, ...children)
}

interface DocxPreviewProps {
  url: string
  filename: string
  fileSize: number
  onDownload?: () => void
}

export const DocxPreview = memo(function DocxPreview({
  url,
  filename,
  fileSize,
  onDownload,
}: DocxPreviewProps) {
  const toast = useToast()
  const [html, setHtml] = useState('')
  const [rawText, setRawText] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [zoom, setZoom] = useState(1)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setHtml('')
    setRawText('')

    async function loadDocx() {
      try {
        const res = await fetch(url)
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} while loading document`)
        }
        const arrayBuffer = await res.arrayBuffer()
        if (cancelled) return

        const [htmlRes, textRes] = await Promise.all([
          mammoth.convertToHtml({ arrayBuffer }),
          mammoth.extractRawText({ arrayBuffer }),
        ])
        if (cancelled) return

        setHtml(htmlRes.value || '')
        setRawText(textRes.value || '')
        setLoading(false)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to parse this DOCX file.')
          setLoading(false)
        }
      }
    }

    void loadDocx()
    return () => {
      cancelled = true
    }
  }, [url])

  const parsedBody = useMemo(() => {
    if (!html) return null
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return doc.body
  }, [html])

  const renderedNodes = useMemo(() => {
    if (!parsedBody) return null
    return Array.from(parsedBody.childNodes).map((child, idx) =>
      renderSafeDocxDomNode(child, search.trim(), `docx-${idx}`)
    )
  }, [parsedBody, search])

  const wordCount = useMemo(() => {
    const trimmed = rawText.trim()
    if (!trimmed) return 0
    return trimmed.split(/\s+/).length
  }, [rawText])

  const matchCount = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q || !rawText) return 0
    const lower = rawText.toLowerCase()
    let count = 0
    let idx = lower.indexOf(q, 0)
    while (idx !== -1) {
      count++
      idx = lower.indexOf(q, idx + q.length)
    }
    return count
  }, [rawText, search])

  const handleCopyAll = async () => {
    if (!rawText) return
    try {
      await navigator.clipboard.writeText(rawText)
      setCopied(true)
      toast.success('Copied document text')
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Unable to copy text to clipboard')
    }
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col bg-[var(--surface-1)]'>
      {/* DOCX Toolbar */}
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2'>
        <div className='flex min-w-0 flex-1 items-center gap-2'>
          <div className='flex w-full max-w-[260px] items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1'>
            <Search className='size-3.5 shrink-0 text-[var(--text-muted)]' />
            <input
              type='text'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search in document...'
              className='min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]'
            />
            {search.trim() && (
              <span className='font-mono text-[11px] text-[var(--text-muted)] tabular-nums'>
                {matchCount}
              </span>
            )}
          </div>
          {!loading && !error && (
            <span className='hidden font-mono text-xs text-[var(--text-muted)] tabular-nums sm:inline'>
              {wordCount.toLocaleString()} words
            </span>
          )}
        </div>

        <div className='flex items-center gap-1'>
          <button
            type='button'
            aria-label='Zoom out'
            disabled={loading || Boolean(error)}
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <ZoomOut className='size-3.5' />
          </button>
          <span className='min-w-[44px] text-center font-mono text-xs text-[var(--text-secondary)] tabular-nums'>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type='button'
            aria-label='Zoom in'
            disabled={loading || Boolean(error)}
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <ZoomIn className='size-3.5' />
          </button>

          {rawText && (
            <button
              type='button'
              onClick={() => void handleCopyAll()}
              className='ml-1 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
            >
              {copied ? <Check className='size-3.5 text-emerald-500' /> : <Copy className='size-3.5' />}
              <span className='hidden sm:inline'>{copied ? 'Copied' : 'Copy text'}</span>
            </button>
          )}

          {onDownload && (
            <button
              type='button'
              onClick={onDownload}
              className='inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
            >
              <Download className='size-3.5' />
              <span className='hidden sm:inline'>Download</span>
            </button>
          )}
        </div>
      </div>

      {/* Document Viewport */}
      <div className='flex-1 overflow-auto bg-[var(--surface-1)] p-6'>
        {loading ? (
          <div className='flex flex-col items-center justify-center gap-2.5 py-16 text-sm text-[var(--text-muted)]'>
            <Loader2 className='size-5 animate-spin text-[var(--text-icon)]' />
            <span>Rendering Word document...</span>
          </div>
        ) : error ? (
          <div className='flex flex-col items-center justify-center gap-3 py-16 text-center'>
            <div className='flex size-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-3)] text-[var(--text-icon)]'>
              <FileWarning className='size-5' />
            </div>
            <div>
              <p className='text-sm font-medium text-[var(--text-primary)]'>{filename}</p>
              <p className='mt-1 max-w-[360px] text-[13px] text-[var(--text-muted)]'>
                {error} ({formatFileSize(fileSize)})
              </p>
            </div>
            {onDownload && (
              <Chip variant='primary' leftIcon={Download} onClick={onDownload}>
                Download DOCX
              </Chip>
            )}
          </div>
        ) : (
          <div className='mx-auto max-w-[820px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-8 py-7 shadow-[var(--shadow-subtle)] select-text'>
            {renderedNodes && renderedNodes.length > 0 ? (
              <div
                style={{ fontSize: `${Math.round(15 * zoom)}px` }}
                className='sim-markdown-prose select-text'
              >
                {renderedNodes}
              </div>
            ) : (
              <div className='py-8 text-center text-sm text-[var(--text-muted)]'>
                This Word document contains no readable text content.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
})
