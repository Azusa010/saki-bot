import { useState } from 'react'
import { Check, ChevronRight, Clock, X } from 'lucide-react'
import { AsciiSpinner } from '@renderer/components/AsciiPrimitives'
import { summarizeFlowLines, type FlowLine } from '../flow'
import { cn } from '@renderer/lib/utils'
import { RawSpanDialog } from './RawSpanDialog'

export interface StepFlowProps {
  lines: FlowLine[]
  autoExpand?: boolean
  className?: string
}

function StepStatusIcon({ status }: { status: FlowLine['status'] }): React.JSX.Element {
  if (status === 'running') {
    return <AsciiSpinner className="text-[11px] text-foreground/80" />
  }
  if (status === 'failed') {
    return <X size={11} className="text-destructive/85" strokeWidth={2.2} />
  }
  if (status === 'pending') {
    return <Clock size={11} className="text-warning/85" />
  }
  return <Check size={11} className="text-muted-foreground/60" strokeWidth={2.2} />
}

/**
 * 执行叙述：支持执行中自动展开、出正文或完成后自动折叠为轻量摘要行，
 * 随时可点击展开查看每轮独立思考与工具原始载荷。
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
    <div className={cn('mb-2 flex w-full flex-col items-start', className)}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setUserOverride(!expanded)}
        className="-ml-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-surface-container/70 hover:text-foreground"
      >
        {autoExpand ? (
          <AsciiSpinner className="shrink-0 text-[11px] text-foreground/75" />
        ) : (
          <ChevronRight
            size={13}
            className={cn(
              'shrink-0 text-muted-foreground/70 transition-transform duration-150',
              expanded && 'rotate-90'
            )}
          />
        )}
        <span className="truncate font-sans tabular-nums">{summaryText}</span>
      </button>

      {expanded && (
        <div className="scroller mt-1.5 max-h-[260px] w-full overflow-y-auto rounded-xl border border-border/50 bg-surface-low/60 px-3 py-2">
          <div className="ml-1 flex flex-col gap-0.5 border-l border-border/60 pl-3">
            {lines.map((line) => {
              const isThought = line.step.type === 'thought'
              const hasFullThought =
                line.step.type === 'thought' && line.step.thinkingText.trim().length > 0
              const hasRaw = line.step.rawPayload !== undefined
              const clickable = isThought ? hasFullThought : hasRaw
              const isThoughtOpen = isThought && expandedThoughtId === line.id
              const showCap =
                line.cap !== undefined && line.cap !== 'thinking' && !line.text.includes(line.cap)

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
                      'flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] leading-[1.55] transition-colors',
                      line.status === 'running'
                        ? 'bg-surface-container/70 text-foreground'
                        : line.status === 'failed'
                          ? 'text-foreground/85'
                          : 'text-muted-foreground',
                      clickable &&
                        'cursor-pointer hover:bg-surface-container/60 hover:text-foreground'
                    )}
                  >
                    <span className="grid size-3.5 shrink-0 place-items-center">
                      <StepStatusIcon status={line.status} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{line.text}</span>
                    {showCap && (
                      <code className="shrink-0 font-mono text-[10px] leading-none text-muted-foreground/45">
                        {line.cap}
                      </code>
                    )}
                  </div>
                  {isThoughtOpen && line.step.type === 'thought' && (
                    <div className="mb-1 ml-5 mt-0.5 whitespace-pre-wrap rounded-lg border border-border/50 bg-surface-container/50 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
                      {line.step.thinkingText}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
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
