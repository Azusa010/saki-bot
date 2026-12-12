import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ASCII_PLATES,
  ASCII_PLATE_KEYS,
  renderAsciiFrame,
  renderAsciiPlate,
  type AsciiPlateKey
} from '@renderer/lib/ascii-plates'
import { resolveCircadianMood, type CircadianMood } from '@renderer/lib/circadian'
import { cn } from '@renderer/lib/utils'

export interface AsciiArtExhibitProps {
  plate: AsciiPlateKey
  variant?: 'hero' | 'mini'
  animated?: boolean
  mood?: CircadianMood
  onSelectPlate?: (plate: AsciiPlateKey) => void
  /** 兼容保留参数，现代极简画框默认不叠加竖排题诗 */
  inscription?: boolean
}

const ROMAN_NUMERALS: Record<AsciiPlateKey, string> = {
  shanshui: 'I',
  saturn: 'II',
  flora: 'III',
  orb: 'IV',
  moth: 'V'
}

export function AsciiArtExhibit({
  plate,
  variant = 'hero',
  animated,
  mood,
  onSelectPlate
}: AsciiArtExhibitProps): React.JSX.Element {
  const shouldAnimate = animated ?? variant === 'hero'
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [paused, setPaused] = useState(() => reducedMotion)
  const [containerWidth, setContainerWidth] = useState(680)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const parallaxRef = useRef<HTMLDivElement | null>(null)
  const phaseRef = useRef(0)
  const hoverRef = useRef<{ x: number; y: number } | null>(null)
  const activeMood = mood ?? resolveCircadianMood(new Date().getHours())
  const themeColorsRef = useRef<{ fg: string; gold: string; moon: string }>({
    fg: '#f1f2f4',
    gold: '#a1adc2',
    moon: '#7c8fa6'
  })

  const meta = ASCII_PLATES[plate]

  const refreshThemeColors = useCallback(() => {
    if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return
    const styles = getComputedStyle(document.documentElement)
    const fg = styles.getPropertyValue('--foreground').trim() || '#f1f2f4'
    const gold = styles.getPropertyValue('--gold').trim() || '#a1adc2'
    const moon = styles.getPropertyValue('--moon').trim() || '#7c8fa6'
    themeColorsRef.current = { fg, gold, moon }
  }, [])

  useEffect(() => {
    if (variant !== 'hero' || typeof ResizeObserver === 'undefined') return
    const el = containerRef.current
    if (!el) return
    const update = (): void => {
      const w = el.clientWidth
      if (w > 0) setContainerWidth(w)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [variant])

  const isShanshui = plate === 'shanshui'
  const cols = isShanshui ? 156 : 72
  const rows = isShanshui ? 34 : 18
  const logicalW = isShanshui ? Math.max(480, Math.round(containerWidth)) : 540
  const logicalH = isShanshui ? Math.round(Math.min(188, Math.max(144, logicalW * 0.26))) : 172
  const cellW = logicalW / cols
  const cellH = logicalH / rows

  const drawFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const targetW = Math.round(logicalW * dpr)
      const targetH = Math.round(logicalH * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, logicalW, logicalH)

      const fontSize = isShanshui ? Math.max(5.5, Math.min(8, cellH * 1.14)) : 11
      ctx.font = `${fontSize.toFixed(1)}px "JetBrains Mono", "Cascadia Mono", Consolas, ui-monospace, monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const frame = renderAsciiFrame(plate, t, cols, rows, hoverRef.current, activeMood)
      const { fg, gold, moon } = themeColorsRef.current

      let prevAlpha = -1
      let prevTone = -1
      for (let y = 0; y < frame.height; y++) {
        const py = y * cellH + cellH * 0.5
        for (let x = 0; x < frame.width; x++) {
          const i = y * frame.width + x
          const ch = frame.chars[i]
          if (ch === ' ') continue
          const alpha = Math.round(frame.alphas[i] * 12) / 12
          // 0 = 前景墨色，1 = 泥金，2 = 月白
          const tone = frame.golds[i] === 1 ? 1 : frame.moons[i] === 1 ? 2 : 0
          if (alpha !== prevAlpha) {
            ctx.globalAlpha = alpha
            prevAlpha = alpha
          }
          if (tone !== prevTone) {
            ctx.fillStyle = tone === 1 ? gold : tone === 2 ? moon : fg
            prevTone = tone
          }
          ctx.fillText(ch, x * cellW + cellW * 0.5, py)
        }
      }
      ctx.globalAlpha = 1
    },
    [plate, isShanshui, cols, rows, cellW, cellH, logicalW, logicalH, activeMood]
  )

  useEffect(() => {
    if (variant !== 'hero') return
    refreshThemeColors()
    drawFrame(phaseRef.current)

    const observer = new MutationObserver(() => {
      refreshThemeColors()
      drawFrame(phaseRef.current)
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    })

    if (!shouldAnimate || paused) {
      return () => observer.disconnect()
    }

    let rafId = 0
    let lastTick = 0
    const tick = (now: number): void => {
      if (now - lastTick >= 75) {
        lastTick = now
        phaseRef.current += 0.11
        drawFrame(phaseRef.current)
      }
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)

    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(rafId)
    }
  }, [variant, shouldAnimate, paused, drawFrame, refreshThemeColors])

  if (variant === 'mini') {
    const asciiText = renderAsciiPlate(plate, 0, 34, 10, null)
    return (
      <div className="rounded-xl border border-border/70 bg-card p-2">
        <div className="ascii-dot-grid relative overflow-hidden rounded-lg border border-border/40 bg-surface-lowest px-2.5 py-3">
          <pre
            aria-label={`${meta.no} ${meta.zh}`}
            className="m-0 overflow-hidden whitespace-pre text-center font-mono text-[9px] leading-[1.12] tracking-[0.06em] text-foreground/90 select-none"
          >
            {asciiText}
          </pre>
        </div>
        <div className="flex items-center justify-between px-1.5 pt-2 font-mono text-[10px] text-muted-foreground">
          <span className="text-foreground/80">{meta.no}</span>
          <span>{meta.zh}</span>
        </div>
        {onSelectPlate && (
          <div
            className="mt-2 grid grid-cols-5 gap-1 rounded-lg bg-surface-container p-1"
            role="group"
            aria-label="切换 ASCII 展品"
          >
            {ASCII_PLATE_KEYS.map((key) => {
              const active = key === plate
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectPlate(key)}
                  className={cn(
                    'rounded-md py-0.5 font-mono text-[10px] uppercase transition-colors',
                    active
                      ? 'bg-card font-medium text-foreground shadow-[var(--elevation-1)]'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {ROMAN_NUMERALS[key]}
                </button>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div ref={containerRef} className="w-full">
      <div
        role="button"
        tabIndex={0}
        title={paused ? '点击继续动画' : '点击暂停动画'}
        aria-label={`${meta.zh}，${paused ? '已暂停，点击继续' : '流动中，点击暂停'}`}
        onClick={() => setPaused((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            setPaused((v) => !v)
          }
        }}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          const nx = (event.clientX - rect.left) / Math.max(1, rect.width)
          const ny = (event.clientY - rect.top) / Math.max(1, rect.height)
          hoverRef.current = { x: nx, y: ny }
          if (!reducedMotion && parallaxRef.current) {
            const px = ((nx - 0.5) * -4).toFixed(2)
            const py = ((ny - 0.5) * -3).toFixed(2)
            parallaxRef.current.style.transform = `translate3d(${px}px, ${py}px, 0)`
          }
          if (paused || !shouldAnimate) drawFrame(phaseRef.current)
        }}
        onMouseLeave={() => {
          hoverRef.current = null
          if (parallaxRef.current) {
            parallaxRef.current.style.transform = 'translate3d(0px, 0px, 0)'
          }
          if (paused || !shouldAnimate) drawFrame(phaseRef.current)
        }}
        className="ascii-fade-mask relative flex w-full cursor-pointer select-none justify-center overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <div
          ref={parallaxRef}
          className="w-full opacity-90 transition-transform duration-300 ease-out"
          style={isShanshui ? undefined : { maxWidth: `${logicalW}px` }}
        >
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            width={logicalW}
            height={logicalH}
            className="block h-auto w-full"
          />
        </div>
      </div>
    </div>
  )
}
