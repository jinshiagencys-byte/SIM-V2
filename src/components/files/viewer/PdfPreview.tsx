import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import * as pdfjsLib from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Chip } from '@/src/components/ui/Chip'
import { cn, formatFileSize } from '@/src/utils/file-utils'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

interface PdfPageCanvasProps {
  doc: PDFDocumentProxy
  pageNumber: number
  scale: number
  defaultWidth: number
  defaultHeight: number
  registerContainer: (pageNum: number, el: HTMLDivElement | null) => void
}

const PdfPageCanvas = memo(function PdfPageCanvas({
  doc,
  pageNumber,
  scale,
  defaultWidth,
  defaultHeight,
  registerContainer,
}: PdfPageCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const textLayerRef = useRef<HTMLDivElement | null>(null)
  const [isVisible, setIsVisible] = useState(pageNumber <= 3)
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: Math.round(defaultWidth * scale),
    height: Math.round(defaultHeight * scale),
  })

  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      containerRef.current = el
      registerContainer(pageNumber, el)
    },
    [pageNumber, registerContainer]
  )

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsVisible(entry.isIntersecting || doc.numPages <= 15)
        }
      },
      { rootMargin: '1200px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [doc.numPages])

  useEffect(() => {
    setSize({
      width: Math.round(defaultWidth * scale),
      height: Math.round(defaultHeight * scale),
    })
  }, [defaultWidth, defaultHeight, scale])

  useEffect(() => {
    if (!isVisible) return
    let cancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    let textLayer: pdfjsLib.TextLayer | null = null

    async function renderPage() {
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return

        const viewport = page.getViewport({ scale })
        const logicalW = Math.round(viewport.width)
        const logicalH = Math.round(viewport.height)
        setSize((prev) =>
          prev.width === logicalW && prev.height === logicalH
            ? prev
            : { width: logicalW, height: logicalH }
        )

        const pageEl = containerRef.current
        if (pageEl) {
          pageEl.style.setProperty('--scale-factor', String(viewport.scale))
        }

        const canvas = canvasRef.current
        if (!canvas || cancelled) return
        const ctx = canvas.getContext('2d')
        if (!ctx) return

        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, viewport.width, viewport.height)

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        })

        const textEl = textLayerRef.current
        let textPromise: Promise<void> = Promise.resolve()
        if (textEl) {
          textEl.replaceChildren()
          pdfjsLib.setLayerDimensions(textEl, viewport)
          textLayer = new pdfjsLib.TextLayer({
            textContentSource: page.streamTextContent(),
            container: textEl,
            viewport,
          })
          textPromise = textLayer.render().then(() => {
            if (cancelled || !textEl) return
            const endOfContent = document.createElement('div')
            endOfContent.className = 'endOfContent'
            textEl.append(endOfContent)
          })
        }

        await Promise.all([renderTask.promise, textPromise])
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          // ignore cancelled renders on fast zoom/scroll
        }
      }
    }

    void renderPage()
    return () => {
      cancelled = true
      try {
        renderTask?.cancel()
      } catch {
        // ignore
      }
      try {
        textLayer?.cancel()
      } catch {
        // ignore
      }
    }
  }, [doc, pageNumber, scale, isVisible])

  useEffect(() => {
    const textEl = textLayerRef.current
    if (!textEl) return
    const onMouseDown = () => textEl.classList.add('selecting')
    const onMouseUp = () => textEl.classList.remove('selecting')
    textEl.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      textEl.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [])

  return (
    <div
      ref={setRefs}
      data-page-number={pageNumber}
      style={{ width: size.width, height: size.height }}
      className='sim-pdf-page relative shrink-0 overflow-hidden rounded-sm border border-[var(--border)] bg-white shadow-[var(--shadow-subtle)]'
    >
      <canvas ref={canvasRef} className='block h-full w-full' />
      <div ref={textLayerRef} className='textLayer' />
    </div>
  )
})

interface PdfPreviewProps {
  url: string
  filename: string
  fileSize: number
  onDownload?: () => void
}

export const PdfPreview = memo(function PdfPreview({
  url,
  filename,
  fileSize,
  onDownload,
}: PdfPreviewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map())

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [baseSize, setBaseSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  })
  const [zoom, setZoom] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const registerContainer = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) pageElementsRef.current.set(pageNum, el)
    else pageElementsRef.current.delete(pageNum)
  }, [])

  useEffect(() => {
    let cancelled = false
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null
    setLoading(true)
    setError(null)
    setDoc(null)
    setNumPages(0)
    setCurrentPage(1)
    setPageInput('1')

    async function loadPdf() {
      try {
        const res = await fetch(url)
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} while loading PDF`)
        }
        const buffer = await res.arrayBuffer()
        if (cancelled) return

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          useSystemFonts: true,
        })
        activeTask = loadingTask
        const pdf = await loadingTask.promise
        if (cancelled) {
          void loadingTask.destroy()
          return
        }
        const firstPage = await pdf.getPage(1)
        const vp = firstPage.getViewport({ scale: 1 })

        // Auto fit nicely into the preview pane width
        const containerW = scrollContainerRef.current?.clientWidth || 900
        const targetZoom = Math.min(1.35, Math.max(0.65, Number(((containerW - 96) / vp.width).toFixed(2))))

        if (!cancelled) {
          setBaseSize({ width: vp.width, height: vp.height })
          setZoom(targetZoom)
          setNumPages(pdf.numPages)
          setDoc(pdf)
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render this PDF file.')
          setLoading(false)
        }
      }
    }

    void loadPdf()
    return () => {
      cancelled = true
      if (activeTask) {
        void activeTask.destroy()
      }
    }
  }, [url])

  // Track visible page on scroll
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container || numPages === 0) return

    const onScroll = () => {
      const containerTop = container.getBoundingClientRect().top
      let closestPage = 1
      let closestDist = Infinity

      pageElementsRef.current.forEach((el, pNum) => {
        const rect = el.getBoundingClientRect()
        const dist = Math.abs(rect.top - containerTop - 24)
        if (dist < closestDist) {
          closestDist = dist
          closestPage = pNum
        }
      })

      setCurrentPage(closestPage)
      setPageInput(String(closestPage))
    }

    container.addEventListener('scroll', onScroll, { passive: true })
    return () => container.removeEventListener('scroll', onScroll)
  }, [numPages])

  const jumpToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, target))
      setCurrentPage(clamped)
      setPageInput(String(clamped))
      const el = pageElementsRef.current.get(clamped)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    },
    [numPages]
  )

  const handleFitWidth = () => {
    const containerW = scrollContainerRef.current?.clientWidth || 900
    const nextZoom = Math.min(2.5, Math.max(0.5, Number(((containerW - 72) / baseSize.width).toFixed(2))))
    setZoom(nextZoom)
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col bg-[var(--surface-1)]'>
      {/* PDF Toolbar */}
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2'>
        <div className='flex items-center gap-1.5'>
          <button
            type='button'
            aria-label='Previous page'
            disabled={!doc || currentPage <= 1}
            onClick={() => jumpToPage(currentPage - 1)}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <ChevronLeft className='size-4' />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const parsed = Number.parseInt(pageInput, 10)
              if (!Number.isNaN(parsed)) jumpToPage(parsed)
            }}
            className='flex items-center gap-1.5 text-xs text-[var(--text-secondary)]'
          >
            <input
              type='text'
              inputMode='numeric'
              aria-label='Page number'
              disabled={!doc}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = Number.parseInt(pageInput, 10)
                if (!Number.isNaN(parsed)) jumpToPage(parsed)
                else setPageInput(String(currentPage))
              }}
              className='h-6 w-11 rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 text-center font-mono text-xs text-[var(--text-primary)] tabular-nums outline-none focus:border-[var(--text-subtle)]'
            />
            <span className='font-mono text-[var(--text-muted)] tabular-nums'>
              / {numPages || '—'}
            </span>
          </form>
          <button
            type='button'
            aria-label='Next page'
            disabled={!doc || currentPage >= numPages}
            onClick={() => jumpToPage(currentPage + 1)}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <ChevronRight className='size-4' />
          </button>
        </div>

        <div className='flex items-center gap-1'>
          <button
            type='button'
            aria-label='Zoom out'
            disabled={!doc}
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <ZoomOut className='size-3.5' />
          </button>
          <span className='min-w-[46px] text-center font-mono text-xs text-[var(--text-secondary)] tabular-nums'>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type='button'
            aria-label='Zoom in'
            disabled={!doc}
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <ZoomIn className='size-3.5' />
          </button>
          <button
            type='button'
            title='Fit width'
            aria-label='Fit width'
            disabled={!doc}
            onClick={handleFitWidth}
            className='flex size-7 items-center justify-center rounded-md text-[var(--text-icon)] hover:bg-[var(--surface-hover)] disabled:opacity-40'
          >
            <Maximize2 className='size-3.5' />
          </button>
          {onDownload && (
            <button
              type='button'
              onClick={onDownload}
              className='ml-1 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
            >
              <Download className='size-3.5' />
              <span className='hidden sm:inline'>Download</span>
            </button>
          )}
        </div>
      </div>

      {/* PDF Canvas Viewport */}
      <div
        ref={scrollContainerRef}
        className={cn(
          'flex flex-1 flex-col items-center gap-4 overflow-auto p-6',
          'bg-[var(--surface-1)]'
        )}
      >
        {loading ? (
          <div className='flex flex-1 flex-col items-center justify-center gap-2.5 py-16 text-sm text-[var(--text-muted)]'>
            <Loader2 className='size-5 animate-spin text-[var(--text-icon)]' />
            <span>Rendering PDF...</span>
          </div>
        ) : error ? (
          <div className='flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center'>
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
                Download PDF
              </Chip>
            )}
          </div>
        ) : doc ? (
          Array.from({ length: numPages }, (_, idx) => (
            <PdfPageCanvas
              key={`${url}-page-${idx + 1}`}
              doc={doc}
              pageNumber={idx + 1}
              scale={zoom}
              defaultWidth={baseSize.width}
              defaultHeight={baseSize.height}
              registerContainer={registerContainer}
            />
          ))
        ) : null}
      </div>
    </div>
  )
})
