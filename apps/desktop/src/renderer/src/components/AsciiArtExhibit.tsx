import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ASCII_PLATES,
  ASCII_PLATE_KEYS,
  renderAsciiFrame,
  renderAsciiPlate,
  type AsciiPlateKey
} from '@renderer/lib/ascii-plates'
import { resolveCircadianMood, type CircadianMood } from '@renderer/lib/circadian'
import { AsciiRule, AsciiSeal } from './AsciiInk'
import { cn } from '@renderer/lib/utils'

export interface AsciiArtExhibitProps {
  plate: AsciiPlateKey
  variant?: 'hero' | 'mini'
  animated?: boolean
  mood?: CircadianMood
  onSelectPlate?: (plate: AsciiPlateKey) => void
  /** hero 态是否题诗落款；窄容器下由调用方关掉 */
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
  onSelectPlate,
  inscription = true
}: AsciiArtExhibitProps): React.JSX.Element {
  const shouldAnimate = animated ?? variant === 'hero'
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [paused, setPaused] = useState(() => reducedMotion)
  const [containerWidth, setContainerWidth] = useState(1100)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const parallaxRef = useRef<HTMLDivElement | null>(null)
  const phaseRef = useRef(0)
  const hoverRef = useRef<{ x: number; y: number } | null>(null)
  const activeMood = mood ?? resolveCircadianMood(new Date().getHours())
  const themeColorsRef = useRef<{ fg: string; gold: string; moon: string }>({
    fg: '#efece6',
    gold: '#c6af84',
    moon: '#8fa9b8'
  })

  const meta = ASCII_PLATES[plate]

  const refreshThemeColors = useCallback(() => {
    if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return
    const styles = getComputedStyle(document.documentElement)
    const fg = styles.getPropertyValue('--foreground').trim() || '#efece6'
    const gold = styles.getPropertyValue('--gold').trim() || '#c6af84'
    const moon = styles.getPropertyValue('--moon').trim() || '#8fa9b8'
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
  const cols = isShanshui ? 240 : 76
  const rows = isShanshui ? 68 : 20
  const logicalW = isShanshui ? Math.max(640, Math.round(containerWidth)) : 562
  const logicalH = isShanshui ? Math.round(Math.min(400, Math.max(260, logicalW * 0.34))) : 240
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
      <div className="rounded-2xl m3-squircle border border-border/50 bg-surface-container p-2 shadow-[var(--elevation-1)]">
        <div className="ascii-dot-grid relative overflow-hidden rounded-xl bg-surface-lowest px-2.5 py-3">
          <pre
            aria-label={`${meta.no} ${meta.zh}`}
            className="m-0 overflow-hidden whitespace-pre text-center font-mono text-[9px] leading-[1.12] tracking-[0.06em] text-foreground select-none"
          >
            {asciiText}
          </pre>
        </div>
        <div className="flex items-center justify-between px-2 pt-2 font-mono text-[10px] text-muted-foreground">
          <span className="text-gold">{meta.no}</span>
          <span>{meta.zh}</span>
        </div>
        {onSelectPlate && (
          <div
            className="mt-2 grid grid-cols-5 gap-1 rounded-full bg-surface-high/80 p-1"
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
                    'rounded-full m3-state py-0.5 font-mono text-[9.5px] uppercase',
                    active
                      ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground shadow-xs'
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
      <div className="relative">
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
            const px = ((nx - 0.5) * -6).toFixed(2)
            const py = ((ny - 0.5) * -4).toFixed(2)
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
        className="relative flex w-full cursor-pointer select-none justify-center overflow-hidden py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <div
          aria-hidden="true"
          data-mood={activeMood.id}
          className="ambient-horizon-glow pointer-events-none absolute inset-x-0 top-1/2 -z-10 h-[240px] -translate-y-1/2"
        />
        <div
          ref={parallaxRef}
          className={cn(
            'w-full transition-transform duration-300 ease-out',
            isShanshui ? 'scale-[1.012]' : ''
          )}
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

      {/* 题诗与落款：竖排楷体两句 + 朱砂小印，压在画面右缘的留白里 */}
      {inscription && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 hidden h-full w-[132px] items-start justify-end bg-gradient-to-l from-background/80 via-background/45 to-transparent pr-4 pt-3 lg:flex"
        >
          <div className="flex flex-col items-center gap-2">
            <div className="ascii-vertical font-kai text-[13px] leading-[1.95] tracking-[0.34em] text-foreground/85">
              <p className="m-0">{activeMood.verse[0]}</p>
              <p className="m-0 ml-3.5">{activeMood.verse[1]}</p>
            </div>
            <AsciiSeal text={activeMood.seal} className="opacity-95" />
          </div>
        </div>
      )}

      </div>

      {/* 展品题签：PLATE 号 · 拉丁名 · 中文名，时辰在右 */}
      <div className="mt-1 flex items-center gap-3 px-1">
        <AsciiRule
          label={meta.no}
          align="left"
          className="min-w-0 flex-1"
          labelClassName="text-gold"
          ornament="❖"
        />
        <span className="shrink-0 font-mono text-[10px] tracking-[0.18em] text-ink">
          {meta.latin.toUpperCase()}
        </span>
        <span className="shrink-0 font-kai text-[12px] tracking-[0.2em] text-muted-foreground">
          {meta.zh}
        </span>
        <span className="shrink-0 font-mono text-[10px] tracking-[0.16em] text-gold">
          {activeMood.label}
        </span>
      </div>
    </div>
  )
}
