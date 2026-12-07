/**
 * 全站 ASCII 微交互与字符排版纯函数引擎。
 * 无 DOM / React 依赖，供侧栏、消息流、检查器、工作流、审批卡与弹窗共用。
 */

export const ASCII_SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const

export const ASCII_STATUS_GLYPHS = {
  ready: '◉',
  starting: '◌',
  crashed: '×',
  stopped: '○',
  success: '✓',
  pending: '·',
  failed: '×'
} as const

export function formatAsciiBar(current: number, total: number, width = 10): string {
  const safeWidth = Math.max(0, Math.floor(width))
  if (safeWidth === 0) return ''
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(current)) {
    return '░'.repeat(safeWidth)
  }
  const ratio = Math.max(0, Math.min(1, current / total))
  const filled = Math.round(ratio * safeWidth)
  return '▓'.repeat(filled) + '░'.repeat(safeWidth - filled)
}

export function getTreeConnector(index: number, total: number): '├─' | '└─' {
  return index >= total - 1 ? '└─' : '├─'
}

export const ASCII_EMPTY_ART = {
  trace: '· ─ ◌ ─ ·\n│       │\n└ · · · ┘',
  facts: '┌ · · · ┐\n│  ::   │\n└ ─ ─ ─ ┘',
  docs: '╭───╮\n│:::│\n╰───╯',
  chat: '  · ◈ ·  \n· ───── ·'
} as const

export type AsciiEmptyKind = keyof typeof ASCII_EMPTY_ART
