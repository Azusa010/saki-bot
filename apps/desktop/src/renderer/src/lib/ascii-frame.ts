/**
 * 墨与字 · ASCII 结构语言纯函数引擎。
 *
 * 这里是全站「字符即墨线」的地基：框线、分隔线、刻度尺、树形前缀、细粒度进度、
 * 火花线、印章与微型字标，全部是纯函数，不碰 DOM / React，单元测试直接断输出。
 *
 * 约定：所有涉及「宽度」的函数都按显示宽度算（中日韩全角字符记 2 列），
 * 这样中英混排的框线才不会被撑歪。
 */

/* ───────────────────────── 宽度 ───────────────────────── */

/** 全角区段：这些码位在等宽字体里占 2 列。 */
const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f900, 0x1f9ff],
  [0x20000, 0x3fffd]
]

/** 零宽：组合用变音符与零宽连接符。 */
const ZERO_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0300, 0x036f],
  [0x200b, 0x200f],
  [0xfe00, 0xfe0f],
  [0xfe20, 0xfe2f]
]

function inRanges(code: number, ranges: ReadonlyArray<readonly [number, number]>): boolean {
  for (const [lo, hi] of ranges) {
    if (code >= lo && code <= hi) return true
  }
  return false
}

/** 单个码位的显示列宽：全角 2、零宽 0、其余 1。 */
export function charWidth(codePoint: number): number {
  if (inRanges(codePoint, ZERO_RANGES)) return 0
  return inRanges(codePoint, WIDE_RANGES) ? 2 : 1
}

/** 字符串的显示列宽（按码位逐个累加，代理对不会被拆开算错）。 */
export function displayWidth(text: string): number {
  let width = 0
  for (const ch of text) {
    const code = ch.codePointAt(0)
    if (code !== undefined) width += charWidth(code)
  }
  return width
}

/** 右侧补齐到指定显示宽度；已超宽则原样返回。 */
export function padEndWidth(text: string, width: number, fill = ' '): string {
  const gap = width - displayWidth(text)
  if (gap <= 0) return text
  return text + fill.repeat(gap)
}

/** 左侧补齐到指定显示宽度。 */
export function padStartWidth(text: string, width: number, fill = ' '): string {
  const gap = width - displayWidth(text)
  if (gap <= 0) return text
  return fill.repeat(gap) + text
}

/** 居中：左右余量均分，奇数余量偏右。 */
export function centerWidth(text: string, width: number, fill = ' '): string {
  const gap = width - displayWidth(text)
  if (gap <= 0) return text
  const left = Math.floor(gap / 2)
  return fill.repeat(left) + text + fill.repeat(gap - left)
}

/** 按显示宽度截断，超长时以省略号收尾（省略号本身占 1 列）。 */
export function truncateWidth(text: string, width: number, ellipsis = '…'): string {
  if (width <= 0) return ''
  if (displayWidth(text) <= width) return text
  const budget = Math.max(0, width - displayWidth(ellipsis))
  let out = ''
  let used = 0
  for (const ch of text) {
    const code = ch.codePointAt(0)
    const w = code === undefined ? 1 : charWidth(code)
    if (used + w > budget) break
    out += ch
    used += w
  }
  return out + ellipsis
}

/* ───────────────────────── 框线 ───────────────────────── */

export type BoxStyle = 'light' | 'heavy' | 'double' | 'round' | 'dash' | 'dots'

export interface BoxGlyphSet {
  tl: string
  tr: string
  bl: string
  br: string
  h: string
  v: string
}

export const BOX_GLYPHS: Readonly<Record<BoxStyle, BoxGlyphSet>> = {
  light: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' },
  heavy: { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║' },
  round: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' },
  dash: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '┄', v: '┆' },
  dots: { tl: '·', tr: '·', bl: '·', br: '·', h: '·', v: ':' }
}

export interface FrameOptions {
  style?: BoxStyle
  /** 嵌在上边框里的标题；空串 = 无标题 */
  title?: string
  /** 左右内边距（列） */
  padX?: number
  /** 最小内宽；实际内宽取「最长行」与它的较大者 */
  minWidth?: number
  /** 标题两侧的装饰字符 */
  ornament?: string
}

/**
 * 给若干行内容套一个字符框。返回的每一行显示宽度严格相等，
 * 因此放进 <pre> 里永远是对齐的。
 */
export function frameLines(lines: readonly string[], options: FrameOptions = {}): string[] {
  const g = BOX_GLYPHS[options.style ?? 'light']
  const padX = Math.max(0, Math.floor(options.padX ?? 1))
  const ornament = options.ornament ?? ''
  const title = options.title ?? ''

  const contentWidth = lines.reduce((max, line) => Math.max(max, displayWidth(line)), 0)
  const titleBlock = title === '' ? '' : ` ${ornament}${ornament === '' ? '' : ' '}${title} `
  const inner = Math.max(
    contentWidth + padX * 2,
    Math.floor(options.minWidth ?? 0),
    displayWidth(titleBlock) + 2
  )

  const pad = ' '.repeat(padX)
  const body = lines.map((line) => `${g.v}${pad}${padEndWidth(line, inner - padX * 2)}${pad}${g.v}`)

  const topFill = Math.max(0, inner - displayWidth(titleBlock))
  const top =
    title === ''
      ? `${g.tl}${g.h.repeat(inner)}${g.tr}`
      : `${g.tl}${g.h}${titleBlock}${g.h.repeat(Math.max(0, topFill - 1))}${g.tr}`
  const bottom = `${g.bl}${g.h.repeat(inner)}${g.br}`

  return [top, ...body, bottom]
}

/** frameLines 的单行便捷版：给一段文字套框。 */
export function frameText(text: string, options: FrameOptions = {}): string[] {
  return frameLines(text.split('\n'), options)
}

/* ───────────────────────── 分隔线 ───────────────────────── */

export type RuleAlign = 'left' | 'center' | 'right'

export interface RuleOptions {
  /** 总显示宽度（列） */
  width: number
  align?: RuleAlign
  style?: BoxStyle
  /** 标题两侧的装饰字符，默认 ◆ */
  ornament?: string
  /** 是否保留标题两侧的空格 */
  spaced?: boolean
}

/**
 * 带标题的字符分隔线。
 * 例：width=34, label='展品', align='center'
 * → `───────── ◆ 展品 ◆ ─────────`
 * 输出显示宽度恒等于 width（标题过长时按 width 截断）。
 */
export function ruleLine(label: string, options: RuleOptions): string {
  const width = Math.max(0, Math.floor(options.width))
  if (width === 0) return ''
  const g = BOX_GLYPHS[options.style ?? 'light']
  const align = options.align ?? 'center'
  const ornament = options.ornament ?? '◆'
  const spaced = options.spaced ?? true

  if (label === '') return g.h.repeat(width)

  const gap = spaced ? ' ' : ''
  const head = ornament === '' ? '' : `${ornament}${gap}`
  const tail = ornament === '' ? '' : `${gap}${ornament}`
  const block = `${head}${label}${tail}`
  const blockWidth = displayWidth(block)

  if (blockWidth >= width) {
    // 标题比线还长：只留标题，两侧各补一格线
    const room = width - 2
    if (room <= 0) return truncateWidth(label, width)
    return `${g.h}${padEndWidth(truncateWidth(block, room), room)}${g.h}`
  }

  const fill = width - blockWidth
  const left = align === 'left' ? 0 : align === 'right' ? fill : Math.floor(fill / 2)
  const right = fill - left
  return `${g.h.repeat(left)}${block}${g.h.repeat(right)}`
}

/** 无标题的纯字符线（可指定样式），用于卡片之间的呼吸。 */
export function hairline(width: number, style: BoxStyle = 'light'): string {
  const w = Math.max(0, Math.floor(width))
  return BOX_GLYPHS[style].h.repeat(w)
}

/* ───────────────────────── 刻度尺 ───────────────────────── */

/**
 * 横向刻度尺：`├────┼────┼────┤`。
 * every = 相邻刻度之间的列数；两端恒为端点字符。
 */
export function tickRuler(width: number, every = 4, style: BoxStyle = 'light'): string {
  const w = Math.max(0, Math.floor(width))
  if (w === 0) return ''
  if (w < 3) return BOX_GLYPHS[style].h.repeat(w)
  const step = Math.max(2, Math.floor(every))
  const inner = w - 2
  let body = ''
  for (let i = 0; i < inner; i++) {
    body += i % step === step - 1 ? '┼' : BOX_GLYPHS[style].h
  }
  return `├${body}┤`
}

/* ───────────────────────── 树 ───────────────────────── */

/**
 * 多级树形前缀。
 * ancestorsLast[i] 表示第 i 级祖先是否已是末项（末项之下不再画竖线）。
 * depth=0 返回空串；depth=1 返回 `├─ ` 或 `└─ `。
 */
export function treePrefix(
  depth: number,
  isLast: boolean,
  ancestorsLast: readonly boolean[] = []
): string {
  const d = Math.max(0, Math.floor(depth))
  if (d === 0) return ''
  let out = ''
  for (let level = 0; level < d - 1; level++) {
    out += ancestorsLast[level] === true ? '   ' : '│  '
  }
  return out + (isLast ? '└─ ' : '├─ ')
}

/** 竖轨字符：思考链的「脊」，用于在两行之间延续。 */
export function treeSpine(depth: number, ancestorsLast: readonly boolean[] = []): string {
  const d = Math.max(1, Math.floor(depth))
  let out = ''
  for (let level = 0; level < d - 1; level++) {
    out += ancestorsLast[level] === true ? '   ' : '│  '
  }
  return out + '│  '
}

/* ───────────────────────── 度量 ───────────────────────── */

const FINE_BLOCKS = ['▏', '▎', '▍', '▌', '▋', '▊', '▉'] as const

/**
 * 细粒度进度条：整格 `█` + 最多一格八分之一的余量 + 空位 `·`。
 * 比 ▓/░ 二值条更克制，适合审批倒计时与工作流进度。
 */
export function fineMeter(value: number, max: number, width = 12): string {
  const w = Math.max(0, Math.floor(width))
  if (w === 0) return ''
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return '·'.repeat(w)
  const ratio = Math.max(0, Math.min(1, value / max))
  const exact = ratio * w
  const full = Math.floor(exact)
  const rest = exact - full
  const eighths = Math.floor(rest * 8)
  // 不足八分之一格就不画余量块：否则 0 进度也会露出一根「▏」
  const partial =
    full < w && eighths >= 1 ? FINE_BLOCKS[Math.min(FINE_BLOCKS.length - 1, eighths - 1)] : ''
  const used = full + (partial === '' ? 0 : 1)
  return '█'.repeat(full) + partial + '·'.repeat(Math.max(0, w - used))
}

const SPARK_LEVELS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'] as const

/**
 * 火花线：把一串数值压成一行 8 级高度字符。
 * 样本多于 width 时按桶取均值；少于 width 时左侧留空（保持时间轴右对齐）。
 */
export function sparkline(values: readonly number[], width?: number): string {
  const clean = values.filter((v) => Number.isFinite(v))
  if (clean.length === 0) return ''
  const w = Math.max(1, Math.floor(width ?? clean.length))

  let buckets: number[]
  if (clean.length <= w) {
    // 样本不足：不拉伸，右对齐，让时间轴的「最近」永远贴在右边
    buckets = [...clean]
  } else {
    buckets = []
    for (let i = 0; i < w; i++) {
      const lo = Math.floor((i * clean.length) / w)
      const hi = Math.max(lo + 1, Math.floor(((i + 1) * clean.length) / w))
      const slice = clean.slice(lo, hi)
      if (slice.length === 0) continue
      buckets.push(slice.reduce((sum, v) => sum + v, 0) / slice.length)
    }
  }
  if (buckets.length === 0) return ''

  const min = Math.min(...buckets)
  const max = Math.max(...buckets)
  const span = max - min
  const body = buckets
    .map((v) => {
      const ratio = span === 0 ? 0.5 : (v - min) / span
      return SPARK_LEVELS[
        Math.min(SPARK_LEVELS.length - 1, Math.floor(ratio * SPARK_LEVELS.length))
      ]
    })
    .join('')
  return ' '.repeat(Math.max(0, w - body.length)) + body
}

/* ───────────────────────── 印章 ───────────────────────── */

/**
 * 朱文小印：把 1–4 个字框成一枚方章（双线框）。
 * 例：seal('批准') → 三行，宽度一致。
 */
export function seal(text: string, options: { style?: BoxStyle; padX?: number } = {}): string[] {
  const glyphs = BOX_GLYPHS[options.style ?? 'double']
  const padX = Math.max(0, Math.floor(options.padX ?? 1))
  const label = truncateWidth(text.trim(), 8)
  const inner = displayWidth(label) + padX * 2
  const pad = ' '.repeat(padX)
  return [
    `${glyphs.tl}${glyphs.h.repeat(inner)}${glyphs.tr}`,
    `${glyphs.v}${pad}${label}${pad}${glyphs.v}`,
    `${glyphs.bl}${glyphs.h.repeat(inner)}${glyphs.br}`
  ]
}

/* ───────────────────────── 微型字标 ───────────────────────── */

/**
 * 4×6 像素字形，用半格块字符压成 3 行。
 * 每个字形是 6 行像素串（'#' 亮 / '.' 灭），行宽即字宽。
 */
const PIXEL_FONT: Readonly<Record<string, readonly string[]>> = {
  A: ['.##.', '#..#', '#..#', '####', '#..#', '#..#'],
  B: ['###.', '#..#', '###.', '#..#', '#..#', '###.'],
  C: ['.###', '#...', '#...', '#...', '#...', '.###'],
  D: ['###.', '#..#', '#..#', '#..#', '#..#', '###.'],
  E: ['####', '#...', '###.', '#...', '#...', '####'],
  F: ['####', '#...', '###.', '#...', '#...', '#...'],
  G: ['.###', '#...', '#.##', '#..#', '#..#', '.###'],
  H: ['#..#', '#..#', '####', '#..#', '#..#', '#..#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..##', '...#', '...#', '...#', '#..#', '.##.'],
  K: ['#..#', '#.#.', '##..', '#.#.', '#..#', '#..#'],
  L: ['#...', '#...', '#...', '#...', '#...', '####'],
  M: ['#..#', '####', '####', '#..#', '#..#', '#..#'],
  N: ['#..#', '##.#', '##.#', '#.##', '#.##', '#..#'],
  O: ['.##.', '#..#', '#..#', '#..#', '#..#', '.##.'],
  P: ['###.', '#..#', '#..#', '###.', '#...', '#...'],
  Q: ['.##.', '#..#', '#..#', '#..#', '#.##', '.###'],
  R: ['###.', '#..#', '#..#', '###.', '#.#.', '#..#'],
  S: ['.###', '#...', '.##.', '...#', '...#', '###.'],
  T: ['####', '.#..', '.#..', '.#..', '.#..', '.#..'],
  U: ['#..#', '#..#', '#..#', '#..#', '#..#', '.##.'],
  V: ['#..#', '#..#', '#..#', '#..#', '.##.', '.##.'],
  W: ['#..#', '#..#', '#..#', '####', '####', '#..#'],
  X: ['#..#', '#..#', '.##.', '.##.', '#..#', '#..#'],
  Y: ['#..#', '#..#', '.##.', '.#..', '.#..', '.#..'],
  Z: ['####', '...#', '..#.', '.#..', '#...', '####'],
  0: ['.##.', '#..#', '#.##', '##.#', '#..#', '.##.'],
  1: ['.#.', '##.', '.#.', '.#.', '.#.', '###'],
  2: ['.##.', '#..#', '...#', '..#.', '.#..', '####'],
  3: ['###.', '...#', '.##.', '...#', '...#', '###.'],
  4: ['#..#', '#..#', '####', '...#', '...#', '...#'],
  5: ['####', '#...', '###.', '...#', '...#', '###.'],
  6: ['.##.', '#...', '###.', '#..#', '#..#', '.##.'],
  7: ['####', '...#', '..#.', '..#.', '..#.', '..#.'],
  8: ['.##.', '#..#', '.##.', '#..#', '#..#', '.##.'],
  9: ['.##.', '#..#', '.###', '...#', '...#', '.##.'],
  '-': ['....', '....', '....', '####', '....', '....'],
  '.': ['.', '.', '.', '.', '.', '#'],
  ' ': ['..', '..', '..', '..', '..', '..']
}

function encodePixelPair(top: string, bottom: string): string {
  const t = top === '#'
  const b = bottom === '#'
  if (t && b) return '█'
  if (t) return '▀'
  if (b) return '▄'
  return ' '
}

/**
 * 微型字标：把 ASCII 文本排成 3 行半格块字符画。
 * 不认识的字符按空格处理；字间留 1 列间隙。返回的 3 行显示宽度一致。
 */
export function microBanner(text: string, gap = 1): string[] {
  const rows = ['', '', '']
  let first = true
  for (const raw of text.toUpperCase()) {
    const glyph = PIXEL_FONT[raw] ?? PIXEL_FONT[' ']
    if (glyph === undefined) continue
    if (!first) {
      for (let r = 0; r < 3; r++) rows[r] += ' '.repeat(Math.max(0, gap))
    }
    first = false
    for (let r = 0; r < 3; r++) {
      const top = glyph[r * 2] ?? ''
      const bottom = glyph[r * 2 + 1] ?? ''
      let line = ''
      const width = Math.max(top.length, bottom.length)
      for (let i = 0; i < width; i++) {
        line += encodePixelPair(top[i] ?? '.', bottom[i] ?? '.')
      }
      rows[r] += line
    }
  }
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0)
  return rows.map((row) => row.padEnd(width, ' '))
}

/* ───────────────────────── 组合 ───────────────────────── */

export interface PanelOptions extends FrameOptions {
  /** 面板总宽度（列），含框线 */
  width: number
  /** 标题行下方的副标题（可选） */
  subtitle?: string
}

/**
 * 带标题栏的字符面板：标题嵌在上边框里，正文按 width 折行。
 * 用于审批卡、诊断摘要等需要「一份公文」观感的对象。
 */
export function panelLines(lines: readonly string[], options: PanelOptions): string[] {
  const width = Math.max(6, Math.floor(options.width))
  const padX = Math.max(0, Math.floor(options.padX ?? 1))
  const frameInner = width - 2
  const wrapWidth = Math.max(1, frameInner - padX * 2)
  const wrapped: string[] = []
  for (const line of lines) {
    if (displayWidth(line) <= wrapWidth) {
      wrapped.push(line)
      continue
    }
    // 按显示宽度硬折：中文没有词边界，按列切比按词切更不容易撑破框
    let chunk = ''
    let used = 0
    for (const ch of line) {
      const code = ch.codePointAt(0)
      const w = code === undefined ? 1 : charWidth(code)
      if (used + w > wrapWidth) {
        wrapped.push(chunk)
        chunk = ''
        used = 0
      }
      chunk += ch
      used += w
    }
    if (chunk !== '') wrapped.push(chunk)
  }
  if (options.subtitle !== undefined && options.subtitle !== '') {
    wrapped.unshift(truncateWidth(options.subtitle, wrapWidth))
    wrapped.unshift('')
  }
  const ornament = options.ornament ?? ''
  const title =
    options.title === undefined || options.title === ''
      ? ''
      : truncateWidth(options.title, Math.max(1, frameInner - displayWidth(ornament) * 2 - 4))
  return frameLines(wrapped, { ...options, title, padX, minWidth: frameInner })
}
