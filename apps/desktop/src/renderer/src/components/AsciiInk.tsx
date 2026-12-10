import { useMemo } from 'react'
import { BOX_GLYPHS, seal, type BoxStyle, type RuleAlign } from '@renderer/lib/ascii-frame'
import { cn } from '@renderer/lib/utils'

/** 一条足够长的字符线，配合 .ascii-fill 靠 overflow 截断，省掉宽度测量。 */
const FILL_LENGTH = 400

export interface AsciiRuleProps {
  label?: string
  align?: RuleAlign
  style?: BoxStyle
  ornament?: string
  className?: string
  labelClassName?: string
}

/**
 * 带标题的字符分隔线：`──── ◆ 展品 ◆ ────`。
 * 线宽由 flex 决定，标题永远居中（或贴左 / 贴右），不需要知道容器宽度。
 */
export function AsciiRule({
  label,
  align = 'center',
  style = 'light',
  ornament = '◆',
  className,
  labelClassName
}: AsciiRuleProps): React.JSX.Element {
  const glyph = BOX_GLYPHS[style].h
  const fill = glyph.repeat(FILL_LENGTH)
  const hasLabel = label !== undefined && label !== ''

  if (!hasLabel) {
    return (
      <div aria-hidden="true" className={cn('ascii-fill text-ink-faint', className)}>
        {fill}
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className={cn('flex w-full min-w-0 items-center gap-2 font-mono text-[10px]', className)}
    >
      {align !== 'left' && <span className="ascii-fill text-ink-faint">{fill}</span>}
      <span className={cn('flex shrink-0 items-center gap-1.5 text-ink', labelClassName)}>
        {ornament !== '' && <span className="text-gold">{ornament}</span>}
        <span className="tracking-[0.14em]">{label}</span>
        {ornament !== '' && <span className="text-gold">{ornament}</span>}
      </span>
      {align !== 'right' && <span className="ascii-fill text-ink-faint">{fill}</span>}
    </div>
  )
}

export interface AsciiSealProps {
  text: string
  style?: BoxStyle
  className?: string
}

/** 朱文小印：朱砂色双线框，落在标题、审批卡与落款处。 */
export function AsciiSeal({
  text,
  style = 'double',
  className
}: AsciiSealProps): React.JSX.Element {
  const rows = useMemo(() => seal(text, { style }), [text, style])
  return (
    <pre
      aria-label={`印章：${text}`}
      className={cn(
        'ascii-glyph m-0 inline-block text-[10px] leading-[1.18] tracking-[0.08em] text-seal',
        className
      )}
    >
      {rows.join('\n')}
    </pre>
  )
}
