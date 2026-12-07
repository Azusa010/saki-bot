import { useEffect, useState } from 'react'
import {
  ASCII_EMPTY_ART,
  ASCII_SPINNER_FRAMES,
  type AsciiEmptyKind,
  formatAsciiBar
} from '@renderer/lib/ascii-micro'
import { cn } from '@renderer/lib/utils'

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function AsciiSpinner({ className }: { className?: string }): React.JSX.Element {
  const [frameIdx, setFrameIdx] = useState(0)
  const reduced = prefersReducedMotion()

  useEffect(() => {
    if (reduced) return
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % ASCII_SPINNER_FRAMES.length)
    }, 85)
    return () => window.clearInterval(timer)
  }, [reduced])

  const frame = reduced ? '◈' : ASCII_SPINNER_FRAMES[frameIdx]

  return (
    <span
      aria-hidden="true"
      className={cn('inline-block w-[1ch] shrink-0 text-center font-mono leading-none', className)}
    >
      {frame}
    </span>
  )
}

export interface AsciiProgressBarProps {
  value: number
  max: number
  width?: number
  showPercent?: boolean
  label: string
  className?: string
}

export function AsciiProgressBar({
  value,
  max,
  width = 10,
  showPercent = false,
  label,
  className
}: AsciiProgressBarProps): React.JSX.Element {
  const clampedRatio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  const percent = Math.round(clampedRatio * 100)

  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.max(0, Math.min(max, value))}
      className={cn('inline-flex items-center gap-1.5 font-mono', className)}
    >
      <span aria-hidden="true" className="tracking-[0.04em]">
        [{formatAsciiBar(value, max, width)}]
      </span>
      {showPercent && <span className="tabular-nums">{percent}%</span>}
    </span>
  )
}

export interface AsciiEmptyStateProps {
  kind: AsciiEmptyKind
  message: string
  className?: string
}

export function AsciiEmptyState({
  kind,
  message,
  className
}: AsciiEmptyStateProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'rounded-2xl border border-dashed border-border/70 bg-surface-container/50 px-4 py-5 text-center',
        className
      )}
    >
      <pre
        aria-hidden="true"
        className="m-0 mb-2 select-none font-mono text-[10px] leading-[1.2] text-muted-foreground/70"
      >
        {ASCII_EMPTY_ART[kind]}
      </pre>
      <p className="m-0 font-mono text-[11.5px] text-muted-foreground">{message}</p>
    </div>
  )
}
