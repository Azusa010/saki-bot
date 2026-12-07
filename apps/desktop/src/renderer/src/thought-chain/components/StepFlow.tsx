import { useState } from 'react'
import { AsciiSpinner } from '@renderer/components/AsciiPrimitives'
import { ASCII_STATUS_GLYPHS, getTreeConnector } from '@renderer/lib/ascii-micro'
import { summarizeFlowLines, type FlowLine } from '../flow'
import { cn } from '@renderer/lib/utils'
import { RawSpanDialog } from './RawSpanDialog'

const GLYPHS = {
  success: ASCII_STATUS_GLYPHS.success,
  pending: '◷',
  failed: ASCII_STATUS_GLYPHS.failed
} as const

const ICON_TONE: Record<FlowLine['status'], string> = {
  success: 'text-muted-foreground/60',
  running: 'text-gold',
  pending: 'text-warning',
  failed: 'text-destructive'
}

export interface StepFlowProps {
  lines: FlowLine[]
  autoExpand?: boolean
  className?: string
}

/**
 * 执行叙述：支持执行中自动展开、出正文或完成后自动折叠为轻量摘要胶囊，
 * 随时可点击展开查看每轮独立思考（首次思考与工具后思考）与工具原始载荷。
 */
export function StepFlow({
  lines,
  autoExpand = false,
  className
}: StepFlowProps): React.JSX.Element | null {
  const [userOverride, setUserOverride] = useState<boolean | null>(null)
  const [expandedThoughtId, setExpandedThoughtId] = useState<string | null>(null)
  const [inspect, setInspect] = useState<FlowLine | null>(null)

  if (lines.length === 0) return null

  const expanded = userOverride ?? autoExpand
  const summaryText = summarizeFlowLines(lines, autoExpand)

  return (
    <div className={cn('mb-2.5 flex flex-col items-start', className)}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setUserOverride(!expanded)}
        className="inline-flex max-w-full items-center gap-2 rounded-full m3-state bg-surface-container/70 px-3 py-1 font-mono text-[11px] text-muted-foreground hover:bg-surface-high hover:text-foreground"
      >
        {autoExpand ? (
          <AsciiSpinner className="text-gold" />
        ) : (
          <span aria-hidden="true" className="text-gold">
            {expanded ? '▾' : '▸'}
          </span>
        )}
        <span className="truncate">{summaryText}</span>
      </button>

      {expanded && (
        <div className="mt-1.5 flex w-full flex-col gap-0.5 pl-1">
          {lines.map((line, idx) => {
            const isThought = line.step.type === 'thought'
            const hasFullThought =
              line.step.type === 'thought' && line.step.thinkingText.trim().length > 0
            const hasRaw = line.step.rawPayload !== undefined
            const clickable = isThought ? hasFullThought : hasRaw
            const isThoughtOpen = isThought && expandedThoughtId === line.id

            return (
              <div key={line.id} className="flex flex-col">
                <div
                  role={clickable ? 'button' : undefined}
                  title={
                    isThought
                      ? hasFullThought
                        ? '展开或收起完整思考'
                        : undefined
                      : hasRaw
                        ? '查看这一步的原始参数'
                        : undefined
                  }
                  onClick={
                    clickable
                      ? () => {
                          if (isThought) {
                            setExpandedThoughtId((prev) => (prev === line.id ? null : line.id))
                          } else {
                            setInspect(line)
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    'flex items-start gap-2 text-[13px] leading-[1.75] text-foreground/90',
                    line.status === 'running' &&
                      '-mx-2 rounded-full bg-linear-to-r from-info/10 to-transparent px-2',
                    clickable && 'cursor-pointer hover:text-foreground'
                  )}
                >
                  {lines.length > 1 && (
                    <span
                      aria-hidden="true"
                      className="mt-[6px] shrink-0 font-mono text-[10px] leading-none text-muted-foreground/45"
                    >
                      {getTreeConnector(idx, lines.length)}
                    </span>
                  )}
                  <span
                    className={cn(
                      'mt-[5px] w-[1.2ch] shrink-0 text-center font-mono text-[11px] leading-none',
                      ICON_TONE[line.status]
                    )}
                  >
                    {line.status === 'running' ? (
                      <AsciiSpinner />
                    ) : (
                      <span aria-hidden="true">{GLYPHS[line.status]}</span>
                    )}
                  </span>
                  <span className={cn('min-w-0', line.status === 'failed' && 'text-foreground')}>
                    {line.text}
                  </span>
                  {line.cap !== undefined && (
                    <code className="ml-auto shrink-0 self-center pl-2.5 font-mono text-[9.5px] leading-none text-muted-foreground/50">
                      {line.cap}
                    </code>
                  )}
                </div>
                {isThoughtOpen && line.step.type === 'thought' && (
                  <div className="mb-1.5 ml-6 mt-1 whitespace-pre-wrap rounded-xl bg-surface-container/60 px-3 py-2 font-mono text-[11.5px] leading-relaxed text-muted-foreground">
                    {line.step.thinkingText}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <RawSpanDialog
        step={inspect?.step ?? null}
        open={inspect !== null}
        onOpenChange={(open) => {
          if (!open) setInspect(null)
        }}
      />
    </div>
  )
}
