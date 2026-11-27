import { cn } from '@/src/utils/file-utils'

export function IntegrationIcon({
  id,
  size = 'md',
  className,
}: {
  id: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const boxSize =
    size === 'sm'
      ? 'size-5 rounded'
      : size === 'lg'
        ? 'size-10 rounded-xl'
        : 'size-9 rounded-[10px]'

  const svgSize = size === 'sm' ? 'size-4' : size === 'lg' ? 'size-6' : 'size-5'

  const renderGlyph = () => {
    switch (id) {
      case 'slack':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <path d='M6 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5z' fill='#E01E5A' />
            <path d='M9 6a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5z' fill='#36C5F0' />
            <path d='M18 9a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5z' fill='#2EB67D' />
            <path d='M15 18a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z' fill='#ECB22E' />
          </svg>
        )
      case 'gmail':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <path d='M3 6.5V18a1.5 1.5 0 0 0 1.5 1.5H7V11L3 8v-1.5z' fill='#4285F4' />
            <path d='M21 6.5V18a1.5 1.5 0 0 1-1.5 1.5H17V11l4-3v-1.5z' fill='#34A853' />
            <path d='M17 11V6.2L12 10 7 6.2V11l5 3.8L17 11z' fill='#EA4335' />
            <path d='M3 6.5A1.5 1.5 0 0 1 5.4 5.3L7 6.5V11L3 8V6.5z' fill='#C5221F' />
            <path d='M21 6.5A1.5 1.5 0 0 0 18.6 5.3L17 6.5V11l4-3V6.5z' fill='#FBBC04' />
          </svg>
        )
      case 'jira':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <path d='M11.6 3.5L6.2 8.9a.7.7 0 0 0 0 1l5.4 5.4V8.5l3.8-3.8a.7.7 0 0 0-.5-1.2h-3.3z' fill='#2684FF' />
            <path d='M12.4 20.5l5.4-5.4a.7.7 0 0 0 0-1l-5.4-5.4v6.8l-3.8 3.8a.7.7 0 0 0 .5 1.2h3.3z' fill='#0052CC' />
          </svg>
        )
      case 'github':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} fill='currentColor' aria-hidden='true'>
            <path
              fillRule='evenodd'
              clipRule='evenodd'
              d='M12 2C6.475 2 2 6.475 2 12a10.004 10.004 0 0 0 6.838 9.488c.5.087.687-.213.687-.475 0-.238-.012-1.025-.012-1.863-2.513.463-3.163-.612-3.363-1.175-.112-.288-.6-1.175-1.025-1.412-.35-.188-.85-.65-.012-.663.787-.012 1.35.725 1.537 1.025.9 1.512 2.338 1.087 2.913.825.087-.65.35-1.087.637-1.337-2.225-.25-4.55-1.113-4.55-4.938 0-1.087.388-1.987 1.025-2.687-.1-.25-.45-1.275.1-2.65 0 0 .837-.263 2.75 1.025A9.41 9.41 0 0 1 12 6.837c.85 0 1.7.113 2.5.338 1.912-1.3 2.75-1.025 2.75-1.025.55 1.375.2 2.4.1 2.65.637.7 1.025 1.588 1.025 2.687 0 3.838-2.338 4.688-4.563 4.938.363.312.675.912.675 1.85 0 1.337-.012 2.412-.012 2.75 0 .262.187.575.687.475A10.013 10.013 0 0 0 22 12c0-5.525-4.475-10-10-10Z'
            />
          </svg>
        )
      case 'google_sheets':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <rect x='4' y='3' width='16' height='18' rx='2' fill='#0F9D58' />
            <rect x='7' y='9' width='10' height='8' fill='none' stroke='#FFFFFF' strokeWidth='1.3' />
            <line x1='7' y1='13' x2='17' y2='13' stroke='#FFFFFF' strokeWidth='1.2' />
            <line x1='12' y1='9' x2='12' y2='17' stroke='#FFFFFF' strokeWidth='1.2' />
          </svg>
        )
      case 'hubspot':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <circle cx='14' cy='12' r='4.2' fill='none' stroke='#FFFFFF' strokeWidth='2.2' />
            <circle cx='14' cy='5' r='1.7' fill='#FFFFFF' />
            <circle cx='6.5' cy='16.5' r='2.1' fill='#FFFFFF' />
            <path d='M14 6.5v1.5M10.4 14.3l-2.3 1.4' stroke='#FFFFFF' strokeWidth='1.8' strokeLinecap='round' />
          </svg>
        )
      case 'outlook':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <rect x='4' y='5' width='16' height='14' rx='2' fill='#0078D4' />
            <path d='M4 8l8 5 8-5' stroke='#FFFFFF' strokeWidth='1.6' fill='none' />
          </svg>
        )
      case 'notion':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <rect x='4' y='4' width='16' height='16' rx='2.5' fill='#FFFFFF' stroke='#1A1A1A' strokeWidth='1.5' />
            <path d='M8.5 16V8h1.8l3.7 5.2V8H15.5v8h-1.7L10 10.7V16H8.5z' fill='#1A1A1A' />
          </svg>
        )
      case 'linear':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <circle cx='12' cy='12' r='8.5' fill='#5E6AD2' />
            <path d='M6 14.5l3.5 3.5M4.5 11.5l8 8M7 7.5l9.5 9.5' stroke='#FFFFFF' strokeWidth='1.6' strokeLinecap='round' />
          </svg>
        )
      case 'google_calendar':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <rect x='4' y='4' width='16' height='16' rx='2.5' fill='#FFFFFF' stroke='#4285F4' strokeWidth='1.6' />
            <rect x='4' y='4' width='16' height='4.5' rx='1' fill='#4285F4' />
            <text x='12' y='16.5' textAnchor='middle' fontSize='7.5' fontWeight='700' fill='#1A73E8'>
              31
            </text>
          </svg>
        )
      case 'airtable':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <path d='M12 4L4.5 7.4 12 10.8 19.5 7.4 12 4z' fill='#FCB400' />
            <path d='M4 9v7.2l7-3.2V11.6L4 9z' fill='#F82B60' />
            <path d='M20 9l-7 2.6v7.4l7-3.2V9z' fill='#18BFFF' />
          </svg>
        )
      case 'salesforce':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <path
              d='M9.5 7.5a4 4 0 0 1 7.4 1.3A3.4 3.4 0 0 1 17.5 15.5H7.2a3.2 3.2 0 0 1-.4-6.4 3.6 3.6 0 0 1 2.7-1.6z'
              fill='#00A1E0'
            />
          </svg>
        )
      case 'microsoft_teams':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <rect x='4' y='6' width='11' height='12' rx='2' fill='#464EB8' />
            <rect x='13' y='8.5' width='7' height='8' rx='1.5' fill='#7B83EB' />
            <text x='9.5' y='15' textAnchor='middle' fontSize='8.5' fontWeight='700' fill='#FFFFFF'>
              T
            </text>
          </svg>
        )
      case 'asana':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <circle cx='12' cy='8' r='2.8' fill='#F06A6A' />
            <circle cx='7.5' cy='15.5' r='2.8' fill='#F06A6A' />
            <circle cx='16.5' cy='15.5' r='2.8' fill='#F06A6A' />
          </svg>
        )
      case 'zendesk':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <rect x='4' y='4' width='16' height='16' rx='3' fill='#03363D' />
            <path d='M7.5 8.5h9l-9 7h9' stroke='#FFFFFF' strokeWidth='2' fill='none' strokeLinecap='round' strokeLinejoin='round' />
          </svg>
        )
      case 'dropbox':
        return (
          <svg viewBox='0 0 24 24' className={svgSize} aria-hidden='true'>
            <path d='M12 5L6.5 8.5 12 12l5.5-3.5L12 5zm-5.5 7L12 15.5 6.5 19 1 15.5 6.5 12zm11 0L23 15.5 17.5 19 12 15.5 17.5 12zm-5.5 4.5l5.5 3.5-5.5 3.5-5.5-3.5 5.5-3.5z' fill='#0061FF' />
          </svg>
        )
      default:
        return (
          <span className='text-[12px] font-bold uppercase text-white'>
            {id.slice(0, 2)}
          </span>
        )
    }
  }

  const bgClass =
    id === 'slack'
      ? 'bg-[#4A154B]'
      : id === 'github'
        ? 'bg-[#1f2328] text-white'
        : id === 'hubspot'
          ? 'bg-[#FF7A59]'
          : id === 'google_sheets'
            ? 'bg-[#0F9D58]'
            : 'bg-white border border-black/10'

  if (size === 'sm') {
    return <span className={cn('inline-flex shrink-0 items-center justify-center', className)}>{renderGlyph()}</span>
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center shadow-xs',
        boxSize,
        bgClass,
        className
      )}
    >
      {renderGlyph()}
    </span>
  )
}
