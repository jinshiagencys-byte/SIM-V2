import type { SVGAttributes } from 'react'
import { Plus } from 'lucide-react'
import { EmptyState, EmptyStateDocsLink, HAIRLINE, MASK_NO_REPEAT } from '@/src/components/files/FilesEmptyState'
import { Chip } from '@/src/components/ui/Chip'
import { cn } from '@/src/utils/file-utils'

const KNOWLEDGE_DOCS_URL = 'https://docs.sim.ai/knowledgebase'

const COS_30 = Math.cos(Math.PI / 6)
type Point = readonly [number, number]

function project(x: number, y: number, z: number): Point {
  return [(x - y) * COS_30, (x + y) * 0.5 - z]
}

function toPath(points: Point[]): string {
  return `${points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')} Z`
}

interface Box {
  x: number
  y: number
  z: number
  w: number
  d: number
  h: number
}

function boxFaces(box: Box) {
  const { x, y, z, w, d, h } = box
  const x1 = x + w
  const y1 = y + d
  const z1 = z + h
  return {
    top: [project(x, y, z1), project(x1, y, z1), project(x1, y1, z1), project(x, y1, z1)],
    right: [project(x1, y, z1), project(x1, y1, z1), project(x1, y1, z), project(x1, y, z)],
    left: [project(x, y1, z1), project(x1, y1, z1), project(x1, y1, z), project(x, y1, z)],
  }
}

const ISO_STROKE_BASE = 'color-mix(in srgb, var(--text-subtle) 76%, var(--text-muted))'
const ISO_STROKE = `color-mix(in srgb, ${ISO_STROKE_BASE} 55%, var(--border))`
const ISO_FILL_LOW = 'var(--surface-6)'
const ISO_FILL_MID = 'color-mix(in srgb, var(--surface-3) 58%, var(--surface-6))'
const ISO_FILL_HIGH = 'var(--surface-3)'
const ISO_FILL_BORE = 'color-mix(in srgb, var(--surface-6) 72%, var(--surface-7))'
const KNOWLEDGE_STROKE_WIDTH = 1.9
const MARK_HEIGHT = 148

const SLABS: Box[] = [0, 90, 180].map((offset) => ({
  x: 0,
  y: offset,
  z: 0,
  w: 208,
  d: 46,
  h: 236,
}))

const COVER = SLABS[SLABS.length - 1]
const COVER_PLANE = (() => {
  const [originX, originY] = project(COVER.x, COVER.y + COVER.d, COVER.z)
  return `matrix(${COS_30.toFixed(4)} 0.5 0 1 ${originX.toFixed(3)} ${(originY - COVER.h).toFixed(3)})`
})()

const BORE_RADIUS = 62
const BORE_CX = COVER.w / 2
const BORE_CY = COVER.h / 2
const FAR_CX = BORE_CX + COVER.d
const FAR_CY = BORE_CY - COVER.d
const BORE_MASK_ID = 'knowledge-iso-bore-mask'
const BORE_CLIP_ID = 'knowledge-iso-bore-clip'

const ALL_POINTS: Point[] = SLABS.flatMap((box) => Object.values(boxFaces(box)).flat())

const SLAB_PATHS = SLABS.map((box) => {
  const faces = boxFaces(box)
  return {
    key: `${box.x}-${box.y}`,
    left: toPath(faces.left),
    right: toPath(faces.right),
    top: toPath(faces.top),
  }
})

const PADDING = 14
const MIN_X = Math.min(...ALL_POINTS.map(([x]) => x)) - PADDING
const MAX_X = Math.max(...ALL_POINTS.map(([x]) => x)) + PADDING
const MIN_Y = Math.min(...ALL_POINTS.map(([, y]) => y)) - PADDING
const MAX_Y = Math.max(...ALL_POINTS.map(([, y]) => y)) + PADDING
const VIEW_BOX = `${MIN_X.toFixed(2)} ${MIN_Y.toFixed(2)} ${(MAX_X - MIN_X).toFixed(2)} ${(MAX_Y - MIN_Y).toFixed(2)}`

const KNOWLEDGE_STACK_FADE =
  '[-webkit-mask-image:linear-gradient(to_right,#000_56%,transparent_100%),linear-gradient(to_bottom,transparent_0%,#000_40%)] [mask-image:linear-gradient(to_right,#000_56%,transparent_100%),linear-gradient(to_bottom,transparent_0%,#000_40%)] [-webkit-mask-composite:source-in] [mask-composite:intersect]'

const LINE_PROPS: SVGAttributes<SVGElement> = {
  fill: 'none',
  pathLength: 1,
  pointerEvents: 'none',
  opacity: 1,
  stroke: ISO_STROKE,
  strokeWidth: KNOWLEDGE_STROKE_WIDTH,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

function BoreInterior() {
  return (
    <g clipPath={`url(#${BORE_CLIP_ID})`}>
      <circle
        cx={BORE_CX}
        cy={BORE_CY}
        r={BORE_RADIUS}
        transform={COVER_PLANE}
        fill={ISO_FILL_BORE}
        stroke='none'
      />
      <circle
        cx={FAR_CX}
        cy={FAR_CY}
        r={BORE_RADIUS}
        transform={COVER_PLANE}
        fill={ISO_FILL_MID}
        stroke='none'
      />
      <circle cx={FAR_CX} cy={FAR_CY} r={BORE_RADIUS} transform={COVER_PLANE} {...LINE_PROPS} />
    </g>
  )
}

export function KnowledgeIsoMark({ className }: { className?: string }) {
  const width = MARK_HEIGHT * ((MAX_X - MIN_X) / (MAX_Y - MIN_Y))
  return (
    <svg
      viewBox={VIEW_BOX}
      width={width}
      height={MARK_HEIGHT}
      fill='none'
      aria-hidden='true'
      focusable='false'
      className={cn('block max-w-none shrink-0', KNOWLEDGE_STACK_FADE, MASK_NO_REPEAT, className)}
    >
      <defs>
        <mask id={BORE_MASK_ID}>
          <rect x={MIN_X} y={MIN_Y} width={MAX_X - MIN_X} height={MAX_Y - MIN_Y} fill='white' />
          <circle cx={BORE_CX} cy={BORE_CY} r={BORE_RADIUS} transform={COVER_PLANE} fill='black' />
        </mask>
        <clipPath id={BORE_CLIP_ID}>
          <circle cx={BORE_CX} cy={BORE_CY} r={BORE_RADIUS} transform={COVER_PLANE} />
        </clipPath>
      </defs>
      <g mask={`url(#${BORE_MASK_ID})`}>
        {SLAB_PATHS.map((slab) => (
          <g key={slab.key}>
            <path d={slab.left} fill={ISO_FILL_MID} stroke='none' />
            <path d={slab.right} fill={ISO_FILL_LOW} stroke='none' />
            <path d={slab.top} fill={ISO_FILL_HIGH} stroke='none' />
            <path d={slab.left} {...LINE_PROPS} />
            <path d={slab.right} {...LINE_PROPS} />
            <path d={slab.top} {...LINE_PROPS} />
          </g>
        ))}
      </g>
      <BoreInterior />
      <circle cx={BORE_CX} cy={BORE_CY} r={BORE_RADIUS} transform={COVER_PLANE} {...LINE_PROPS} />
    </svg>
  )
}

export function KnowledgeEmptyState({
  isFolder,
  onCreateBase,
  createDisabled = false,
}: {
  isFolder?: boolean
  onCreateBase: () => void
  createDisabled?: boolean
}) {
  return (
    <EmptyState
      graphic={<KnowledgeIsoMark />}
      title={isFolder ? 'This folder is empty' : 'Knowledge bases'}
      description={
        isFolder
          ? 'Create a knowledge base inside this folder or move existing bases here.'
          : 'Upload documents to give your agents a memory they can search.'
      }
      action={
        <>
          <Chip
            variant='primary'
            onClick={onCreateBase}
            disabled={createDisabled}
            leftIcon={Plus}
          >
            New base
          </Chip>
          <EmptyStateDocsLink href={KNOWLEDGE_DOCS_URL} />
        </>
      }
    />
  )
}

const INK = {
  heading: 'color-mix(in srgb, var(--text-secondary) 30%, transparent)',
  body: 'color-mix(in srgb, var(--text-secondary) 15%, transparent)',
} as const

const BODY_LINES = [
  { y: 84, width: 62 },
  { y: 98, width: 54 },
  { y: 112, width: 66 },
] as const

const SHEET = [
  'M 58 34',
  'H 128',
  'L 148 54',
  'V 140',
  'Q 148 146 142 146',
  'H 58',
  'Q 52 146 52 140',
  'V 40',
  'Q 52 34 58 34',
  'Z',
].join(' ')

const DOG_EAR = ['M 128 34', 'L 148 54', 'H 134', 'Q 128 54 128 48', 'Z'].join(' ')

const DOC_STACK_FADE =
  '[-webkit-mask-image:linear-gradient(to_top,#000_56%,transparent_100%)] [mask-image:linear-gradient(to_top,#000_56%,transparent_100%)]'

const DOC_ART = { minX: 52, maxX: 166, minY: 18, maxY: 146 } as const
const DOC_PADDING = 10
const DOC_VIEW_BOX_W = DOC_ART.maxX - DOC_ART.minX + DOC_PADDING * 2
const DOC_VIEW_BOX_H = DOC_ART.maxY - DOC_ART.minY + DOC_PADDING * 2
const DOC_VIEW_BOX = `${DOC_ART.minX - DOC_PADDING} ${DOC_ART.minY - DOC_PADDING} ${DOC_VIEW_BOX_W} ${DOC_VIEW_BOX_H}`

function DocumentsGraphic() {
  return (
    <svg
      viewBox={DOC_VIEW_BOX}
      width={(MARK_HEIGHT * DOC_VIEW_BOX_W) / DOC_VIEW_BOX_H}
      height={MARK_HEIGHT}
      fill='none'
      aria-hidden='true'
      focusable='false'
      className={cn('block max-w-none shrink-0', DOC_STACK_FADE, MASK_NO_REPEAT)}
    >
      <rect x='70' y='18' width='96' height='112' rx='6' fill='var(--surface-4)' {...HAIRLINE} />
      <rect x='61' y='26' width='96' height='112' rx='6' fill='var(--surface-3)' {...HAIRLINE} />
      <path d={SHEET} fill='var(--surface-2)' {...HAIRLINE} />
      <path d={DOG_EAR} fill='var(--surface-4)' {...HAIRLINE} />
      <rect x='68' y='64' width='44' height='6' rx='3' fill={INK.heading} />
      {BODY_LINES.map((line) => (
        <rect
          key={line.y}
          x='68'
          y={line.y}
          width={line.width}
          height='5'
          rx='2.5'
          fill={INK.body}
        />
      ))}
    </svg>
  )
}

export function DocumentsEmptyState({
  onAddDocuments,
  addDisabled = false,
}: {
  onAddDocuments: () => void
  addDisabled?: boolean
}) {
  return (
    <EmptyState
      graphic={<DocumentsGraphic />}
      title='Documents'
      description='Upload documents so your agents can search this base.'
      action={
        <>
          <Chip
            variant='primary'
            onClick={onAddDocuments}
            disabled={addDisabled}
            leftIcon={Plus}
          >
            New documents
          </Chip>
          <EmptyStateDocsLink href={KNOWLEDGE_DOCS_URL} />
        </>
      }
    />
  )
}

export function KnowledgeNoResults({
  label = 'items',
  search,
  filterCount,
  onClear,
}: {
  label?: string
  search: string
  filterCount: number
  onClear: () => void
}) {
  return (
    <EmptyState
      title='No results'
      description={
        search
          ? `No ${label} match "${search}"${filterCount > 0 ? ' with the active filters' : ''}.`
          : `No ${label} match the active filters.`
      }
      action={
        <Chip variant='border' onClick={onClear}>
          Clear filters
        </Chip>
      }
    />
  )
}
