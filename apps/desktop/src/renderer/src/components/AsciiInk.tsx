import { useMemo } from 'react'
import {
  BOX_GLYPHS,
  fineMeter,
  hairline,
  microBanner,
  panelLines,
  seal,
  sparkline,
  treePrefix,
  type BoxStyle,
  type RuleAlign
} from '@renderer/lib/ascii-frame'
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

export interface AsciiFrameProps {
  /** 嵌在上边框的标题 */
  title?: string
  /** 四角与上下边用的线型 */
  style?: BoxStyle
  /** 侧边是否也用字符（默认用 1px 细线，视觉上与 │ 等价且更稳） */
  className?: string
  children: React.ReactNode
}

/**
 * 册页框：四角是真实字符，上下边是字符线，左右是 1px 细线。
 * 字符角 + 细线的组合既保留「字」的质感，又不会因为容器变窄而错位。
 */
export function AsciiFrame({
  title,
  style = 'round',
  className,
  children
}: AsciiFrameProps): React.JSX.Element {
  const g = BOX_GLYPHS[style]
  const fill = g.h.repeat(FILL_LENGTH)

  return (
    <div className={cn('relative pt-[1.15em]', className)}>
      {/* 上边：角 + 字符线 + 标题 */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 flex items-center gap-1 font-mono text-[10px] leading-none text-ink-faint"
      >
        <span>{g.tl}</span>
        <span className="ascii-fill">{fill}</span>
        {title !== undefined && title !== '' && (
          <span className="shrink-0 px-1 font-mono text-[10px] tracking-[0.14em] text-ink">
            {title}
          </span>
        )}
        <span className="ascii-fill">{fill}</span>
        <span>{g.tr}</span>
      </div>
      <div className="border-x border-border/45 px-3.5 pb-3 pt-2">{children}</div>
      {/* 下边 */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 flex items-center font-mono text-[10px] leading-none text-ink-faint"
      >
        <span className="-translate-y-1/2">{g.bl}</span>
        <span className="ascii-fill -translate-y-1/2">{fill}</span>
        <span className="-translate-y-1/2">{g.br}</span>
      </div>
    </div>
  )
}

export interface AsciiPanelProps {
  lines: readonly string[]
  title?: string
  subtitle?: string
  /** 面板总宽（列） */
  width?: number
  style?: BoxStyle
  ornament?: string
  className?: string
  /** 标题与正文的着色 */
  tone?: 'ink' | 'gold' | 'seal'
}

/**
 * 定宽字符面板：真正的 box-drawing 框，内容按显示宽度硬折。
 * 用在审批卡抬头、诊断摘要这类「一份公文」上。
 */
export function AsciiPanel({
  lines,
  title,
  subtitle,
  width = 44,
  style = 'double',
  ornament = '',
  className,
  tone = 'ink'
}: AsciiPanelProps): React.JSX.Element {
  const rows = useMemo(
    () => panelLines(lines, { width, title, subtitle, style, ornament }),
    [lines, width, title, subtitle, style, ornament]
  )
  const toneClass =
    tone === 'gold' ? 'text-gold' : tone === 'seal' ? 'text-seal' : 'text-foreground/85'

  return (
    <pre
      aria-label={title ?? '字符面板'}
      className={cn(
        'ascii-glyph m-0 overflow-x-auto text-[11px] leading-[1.35] tracking-[0.02em]',
        toneClass,
        className
      )}
    >
      {rows.join('\n')}
    </pre>
  )
}

export interface AsciiSealProps {
  text: string
  style?: BoxStyle
  className?: string
}

/** 朱文小印：朱砂色双线框，落在标题、审批卡与落款处。 */
export function AsciiSeal({ text, style = 'double', className }: AsciiSealProps): React.JSX.Element {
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

export interface AsciiMeterProps {
  value: number
  max: number
  width?: number
  label: string
  showPercent?: boolean
  className?: string
}

/** 细粒度字符进度条：整格 + 八分之一余量，空位是「·」。 */
export function AsciiMeter({
  value,
  max,
  width = 12,
  label,
  showPercent = false,
  className
}: AsciiMeterProps): React.JSX.Element {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.max(0, Math.min(max, value))}
      className={cn('inline-flex items-center gap-1.5 font-mono', className)}
    >
      <span aria-hidden="true" className="tracking-[0.06em]">
        {fineMeter(value, max, width)}
      </span>
      {showPercent && <span className="tabular-nums">{Math.round(ratio * 100)}%</span>}
    </span>
  )
}

export interface AsciiSparklineProps {
  values: readonly number[]
  width?: number
  label: string
  className?: string
}

/** 火花线：一行 8 级高度字符，右对齐，最新的贴右。 */
export function AsciiSparkline({
  values,
  width = 16,
  label,
  className
}: AsciiSparklineProps): React.JSX.Element {
  const text = useMemo(() => sparkline(values, width), [values, width])
  return (
    <span
      role="img"
      aria-label={`${label}：${values.length} 个采样`}
      className={cn('ascii-glyph inline-block text-[11px] text-gold', className)}
    >
      {text}
    </span>
  )
}

export interface AsciiTreeLineProps {
  depth?: number
  isLast?: boolean
  ancestorsLast?: readonly boolean[]
  className?: string
  children: React.ReactNode
}

/** 树形行：前缀是真实字符（`│  ├─ `），内容跟着排。 */
export function AsciiTreeLine({
  depth = 1,
  isLast = false,
  ancestorsLast = [],
  className,
  children
}: AsciiTreeLineProps): React.JSX.Element {
  const prefix = treePrefix(depth, isLast, ancestorsLast)
  return (
    <div className={cn('flex items-start gap-1.5', className)}>
      <span aria-hidden="true" className="ascii-glyph shrink-0 text-[10px] leading-[1.9] text-ink-faint">
        {prefix}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export interface AsciiBannerProps {
  text: string
  gap?: number
  className?: string
}

/** 微型字标：4×6 像素字形压成 3 行半格块字符。 */
export function AsciiBanner({ text, gap = 1, className }: AsciiBannerProps): React.JSX.Element {
  const rows = useMemo(() => microBanner(text, gap), [text, gap])
  return (
    <pre
      aria-label={text}
      className={cn('ascii-glyph m-0 text-[10px] leading-[1.05] tracking-[0.02em]', className)}
    >
      {rows.join('\n')}
    </pre>
  )
}

export interface AsciiHairlineProps {
  width?: number
  style?: BoxStyle
  className?: string
}

/** 定宽纯字符线，给字符画里的分隔用。 */
export function AsciiHairline({
  width = 24,
  style = 'light',
  className
}: AsciiHairlineProps): React.JSX.Element {
  return (
    <span aria-hidden="true" className={cn('ascii-glyph text-ink-faint', className)}>
      {hairline(width, style)}
    </span>
  )
}

export interface AsciiCursorProps {
  className?: string
}

/** 块状光标：`▍` 稳定闪烁。 */
export function AsciiCursor({ className }: AsciiCursorProps): React.JSX.Element {
  return (
    <span aria-hidden="true" className={cn('ascii-cursor inline-block text-gold', className)}>
      ▍
    </span>
  )
}

export interface AsciiKbdProps {
  children: React.ReactNode
  className?: string
}

/** 字符键帽：用方括号代替圆角胶囊，与整体字符语言一致。 */
export function AsciiKbd({ children, className }: AsciiKbdProps): React.JSX.Element {
  return (
    <kbd
      className={cn(
        'inline-flex items-center gap-1 font-mono text-[10px] leading-none text-ink',
        className
      )}
    >
      <span aria-hidden="true" className="text-ink-faint">
        [
      </span>
      <span>{children}</span>
      <span aria-hidden="true" className="text-ink-faint">
        ]
      </span>
    </kbd>
  )
}
