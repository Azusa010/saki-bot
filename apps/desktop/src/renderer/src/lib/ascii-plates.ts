/**
 * 暗夜古典画册 × ASCII 艺术展品纯函数引擎。
 * 无 DOM / React 依赖，便于单元测试直接验证输出维度与角色映射。
 */

import { resolveCircadianMood, type CircadianMood } from './circadian'
import {
  SHANSHUI_HEIGHT,
  SHANSHUI_LUMA_ROWS,
  SHANSHUI_MASK_ROWS,
  SHANSHUI_WATER_ROW,
  SHANSHUI_WIDTH
} from './shanshui-field'

const DEFAULT_MOOD = resolveCircadianMood(21)

export const ASCII_PLATE_KEYS = ['shanshui', 'saturn', 'flora', 'orb', 'moth'] as const
export type AsciiPlateKey = (typeof ASCII_PLATE_KEYS)[number]

export interface AsciiPlateMeta {
  no: string
  latin: string
  zh: string
}

export const ASCII_PLATES: Record<AsciiPlateKey, AsciiPlateMeta> = {
  shanshui: { no: 'PLATE I', latin: 'Shan Shui', zh: '连绵山河与长川' },
  saturn: { no: 'PLATE II', latin: 'Nocturne Rings', zh: '暗夜土星与星环' },
  flora: { no: 'PLATE III', latin: 'Herbarium V', zh: '暗夜五瓣幽兰' },
  orb: { no: 'PLATE IV', latin: 'Lumen Sphere', zh: '圣光悬浮球体' },
  moth: { no: 'PLATE V', latin: 'Luna Wing', zh: '银翼暗夜之蝶' }
}

const RAMP = ' .,:;-=+*#%@'
const SHANSHUI_RAMP = ' .,:;-~=+*#%@'
/** 墨色伽马：>1 时压暗中间调，让大面积留白出现（见 renderShanshuiFrame 的墨色分级）。 */
const INK_GAMMA = 1.32
const Q64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-'

const Q64_LOOKUP = new Map<string, number>(
  Array.from(Q64).map((ch, idx) => [ch, idx / (Q64.length - 1)])
)

function decodeQ64(ch: string): number {
  return Q64_LOOKUP.get(ch) ?? 0
}

function toRampCharFrom(intensity: number, ramp: string): string {
  const clamped = Math.max(0, Math.min(1, intensity))
  const idx = Math.min(ramp.length - 1, Math.floor(clamped * (ramp.length - 1)))
  return ramp[idx]
}

function toRampChar(intensity: number): string {
  return toRampCharFrom(intensity, RAMP)
}

export function resolvePlateForBot(
  bot?: { name?: string; description?: string; persona?: string } | null
): AsciiPlateKey {
  if (!bot) return 'shanshui'
  const identity = `${bot.name ?? ''} ${bot.description ?? ''} ${bot.persona ?? ''}`.toLowerCase()
  if (
    identity.includes('代码') ||
    identity.includes('code') ||
    identity.includes('极客') ||
    identity.includes('编程') ||
    identity.includes('开发') ||
    identity.includes('审校')
  ) {
    return 'orb'
  }
  if (
    identity.includes('分析') ||
    identity.includes('analyst') ||
    identity.includes('研') ||
    identity.includes('数据') ||
    identity.includes('文档') ||
    identity.includes('档案')
  ) {
    return 'flora'
  }
  return 'shanshui'
}

export interface AsciiRenderFrame {
  width: number
  height: number
  chars: string[]
  alphas: Float32Array
  golds: Uint8Array
  /** 1 = 这格该用「月白」着色（月轮、星河）；0 = 用前景色 */
  moons: Uint8Array
}

/**
 * 主视觉里一个字符格的宽高比（cellW / cellH）。
 * 画布按 logicalW × logicalW*0.34 铺 240×68 格得出，约 0.833。
 * 画圆（月轮）必须按这个比例校正，否则在字符网格里会被压成椭圆。
 */
const CELL_ASPECT = 0.8333

/** 天体位置（归一化坐标）与半径（以「行」为单位）。 */
const CELESTIAL = { x: 0.775, y: 0.155, radiusRows: 3.3 } as const

/** 飞鸟：每只的相位、基准高度与速度。 */
const BIRDS = [
  { phase: 0.0, y: 0.21, speed: 0.011, dx: 0.0 },
  { phase: 1.7, y: 0.185, speed: 0.011, dx: 0.035 },
  { phase: 3.1, y: 0.235, speed: 0.009, dx: 0.07 }
] as const

/** 孤舟：吃水线在倒影带里，横向极慢地漂。 */
const BOAT = { y: 0.655, x: 0.3, drift: 0.045, speed: 0.045 } as const

/** 细部（天体 / 飞鸟 / 孤舟）只在够大的网格上画，迷你展品不画，避免糊成一团。 */
const DETAIL_MIN_WIDTH = 80
const DETAIL_MIN_HEIGHT = 24

function renderShanshuiFrame(
  t: number,
  width: number,
  height: number,
  hover?: { x: number; y: number } | null,
  mood: CircadianMood = DEFAULT_MOOD
): AsciiRenderFrame {
  const total = width * height
  const chars = new Array<string>(total)
  const alphas = new Float32Array(total)
  const golds = new Uint8Array(total)
  const moons = new Uint8Array(total)
  const withDetail = width >= DETAIL_MIN_WIDTH && height >= DETAIL_MIN_HEIGHT

  // 天体：星夜与暮金是月，晨雾与晴昼是日
  const isMoon = mood.moonBeam > 0
  const celestialStrength = isMoon ? Math.min(1, mood.moonBeam * 1.25) : 0.55 + mood.goldBoost * 0.45
  const celestialX = CELESTIAL.x * width
  const celestialY = CELESTIAL.y * height
  const celestialR = CELESTIAL.radiusRows * (height / SHANSHUI_HEIGHT) * (SHANSHUI_HEIGHT / 68)

  // 飞鸟只在白昼与晨昏出现；夜里只有星
  const birdCount = mood.id === 'night' ? 0 : mood.id === 'day' ? 2 : 3

  // 孤舟位置（列 / 行）
  const boatRow = Math.round(BOAT.y * height)
  const boatCol = Math.round((BOAT.x + Math.sin(t * BOAT.speed) * BOAT.drift) * width)

  for (let y = 0; y < height; y++) {
    const ny = height > 1 ? y / (height - 1) : 0.5
    const sy = Math.min(
      SHANSHUI_HEIGHT - 1,
      Math.max(0, Math.floor((y / Math.max(1, height)) * SHANSHUI_HEIGHT))
    )
    const lumaRow = SHANSHUI_LUMA_ROWS[sy]
    const maskRow = SHANSHUI_MASK_ROWS[sy]

    for (let x = 0; x < width; x++) {
      const nx = width > 1 ? x / (width - 1) : 0.5
      const sx = Math.min(
        SHANSHUI_WIDTH - 1,
        Math.max(0, Math.floor((x / Math.max(1, width)) * SHANSHUI_WIDTH))
      )
      const idx = y * width + x
      const mask = maskRow[sx]
      let val = decodeQ64(lumaRow[sx])
      let gold = 0
      let moon = 0
      let ch = ''

      if (mask === 'S') {
        val = Math.max(0, Math.min(0.45, val + 0.05 * Math.sin(nx * 10 - t * 0.4 + ny * 6)))
        if (mood.starIntensity > 0 && sy < Math.round(SHANSHUI_WATER_ROW * 0.62)) {
          const starHash = Math.sin(sx * 19.31 + sy * 47.17) * 43758.5453
          const frac = starHash - Math.floor(starHash)
          if (frac > 0.988 - mood.starIntensity * 0.008) {
            const tw = 0.5 + 0.5 * Math.sin(t * 0.8 + sx * 0.7 + sy)
            val = Math.max(val, 0.45 + tw * 0.45 * mood.starIntensity)
            ch = tw > 0.78 ? '*' : tw > 0.42 ? '+' : '.'
            if (tw > 0.75) gold = 1
          }
        }
      } else if (mask === 'W') {
        const waterDepth = Math.max(
          0,
          Math.min(
            1,
            (sy - SHANSHUI_WATER_ROW) / Math.max(1, SHANSHUI_HEIGHT - 1 - SHANSHUI_WATER_ROW)
          )
        )
        const rippleDx = Math.round(
          Math.sin(sy * 1.15 - t * 2.4 + sx * 0.09) * (0.8 + waterDepth * 1.6)
        )
        const rx = Math.max(0, Math.min(SHANSHUI_WIDTH - 1, sx + rippleDx))
        const displacedVal = maskRow[rx] === 'W' ? decodeQ64(lumaRow[rx]) : decodeQ64(lumaRow[sx])
        const current =
          Math.sin(sx * 0.24 - t * 2.8 + sy * 1.5) * 0.6 +
          Math.sin(sx * 0.11 - t * 1.9 - sy * 0.9) * 0.4
        val = Math.max(0, Math.min(1, displacedVal + current * 0.14))

        if (mood.moonBeam > 0) {
          const beamCenter = 0.5 + 0.025 * Math.sin(sy * 0.45 - t * 1.1)
          const beamWidth = 0.055 + waterDepth * 0.065
          const beam =
            Math.exp(-((nx - beamCenter) ** 2) / (2 * beamWidth * beamWidth)) * mood.moonBeam
          if (beam > 0.22) {
            val = Math.min(1, val + beam * (0.28 + 0.16 * Math.sin(sx * 0.5 - t * 3.1 + sy * 1.9)))
            if (beam > 0.48 && current > 0.2) {
              ch = current > 0.55 ? '=' : '~'
              if (mood.id === 'dusk') gold = 1
            }
          }
        }

        if (ch === '' && current > 0.72 && val > 0.14) {
          ch = current > 0.88 ? '=' : '~'
          if (current > 0.88) gold = 1
        }
      } else if (mask === 'G') {
        gold = 1
        val = Math.max(
          0,
          Math.min(1, val + 0.03 * Math.sin(t * 1.1 + sx * 0.15) + mood.goldBoost * 0.06)
        )
      } else if (
        mask === 'M' &&
        mood.goldBoost >= 0.7 &&
        sy < Math.round(SHANSHUI_WATER_ROW * 0.58) &&
        val > 0.66
      ) {
        gold = 1
        val = Math.min(1, val + 0.08)
      }

      if (
        mood.mistLevel > 0 &&
        sy >= SHANSHUI_WATER_ROW - 4 &&
        sy <= SHANSHUI_WATER_ROW + 2 &&
        mask !== 'F'
      ) {
        const mist = mood.mistLevel * Math.max(0, Math.sin(nx * 8 - t * 0.35 + sy * 1.4))
        if (mist > 0.22) {
          val = Math.min(0.65, val * (1 - mist * 0.35) + mist * 0.28)
          if (mist > 0.34 && ch === '') {
            ch = mist > 0.4 ? '~' : '-'
          }
        }
      }

      /* ── 点睛物：只在天空与水面上落笔，绝不覆盖山体 ── */
      if (withDetail && (mask === 'S' || mask === 'W')) {
        // 天体：圆盘 + 外晕。圆盘内按球面明暗取值，外晕只提亮不落字
        const dxp = (x - celestialX) * CELL_ASPECT
        const dyp = y - celestialY
        const dist = Math.sqrt(dxp * dxp + dyp * dyp)
        if (dist <= celestialR) {
          const shade = 0.62 + 0.38 * Math.max(0, (dxp * -0.5 + dyp * -0.6) / celestialR + 0.55)
          val = Math.min(1, shade * celestialStrength + 0.1)
          ch = ''
          if (isMoon) moon = 1
          else gold = 1
        } else if (dist <= celestialR * 2.7) {
          const halo = (1 - (dist - celestialR) / (celestialR * 1.7)) * 0.2 * celestialStrength
          val = Math.min(0.62, val + halo)
          if (isMoon && halo > 0.1) moon = 1
        }

        // 飞鸟：两笔一只，振翅时是 v，滑翔时是 -
        if (birdCount > 0 && mask === 'S' && ch === '') {
          for (let b = 0; b < birdCount; b++) {
            const bird = BIRDS[b]
            const bx = ((bird.dx + t * bird.speed + 1.2) % 1.2) - 0.1
            const by = bird.y + 0.012 * Math.sin(t * 0.6 + bird.phase)
            const bCol = Math.round(bx * width)
            const bRow = Math.round(by * height)
            if (y === bRow && (x === bCol || x === bCol + 1)) {
              const flap = Math.sin(t * 3.1 + bird.phase)
              ch = x === bCol ? (flap > 0 ? '\\' : '-') : flap > 0 ? '/' : '-'
              val = Math.max(val, 0.7)
              gold = mood.id === 'dusk' ? 1 : 0
            }
          }
        }

        // 孤舟：一根桅、一叶船，落在倒影带上
        if (mask === 'W' && Math.abs(y - boatRow) <= 1) {
          const rel = x - boatCol
          if (y === boatRow - 1 && rel === 0) {
            ch = '|'
            val = 0.78
          } else if (y === boatRow && rel >= -2 && rel <= 2) {
            ch = rel === -2 ? '\\' : rel === 2 ? '/' : '_'
            val = 0.82
          } else if (y === boatRow + 1 && rel >= -3 && rel <= 3 && ch === '') {
            ch = '~'
            val = Math.max(val, 0.5)
          }
        }
      }

      if (hover && width > 40) {
        if (mask === 'W' && hover.y >= 0.46) {
          const dist = Math.hypot((nx - hover.x) * 0.75, (ny - hover.y) * 1.85)
          if (dist < 0.24) {
            const ring = Math.sin(dist * 46 - t * 6.5) * Math.exp(-dist * 10)
            if (ring > 0.25) {
              val = Math.min(1, val + ring * 0.5)
              ch = ring > 0.5 ? '=' : '~'
            }
          }
        } else {
          const dx = nx - hover.x
          const dy = ny - hover.y
          const md = Math.sqrt(dx * dx + dy * dy)
          if (md < 0.13) {
            const boost = (0.13 - md) * 2.4
            val = Math.min(1, val + boost * 0.45)
          }
        }
      }

      const edgeX = 0.65 + 0.35 * Math.min(1, nx / 0.015, (1 - nx) / 0.015)
      // 底部留 18% 做「墨淡入纸」：画面下缘化开，接住下面的问候语，而不是硬切一刀
      const edgeY = Math.min(1, ny / 0.05, (1 - ny) / 0.18)
      const edgeAlpha = edgeX * edgeY

      /* 墨色分级：把中间调往下压一点，天空与远山留白，山脊与松影才立得住。
         不这么做，满幅都是 ':' ';' '-' 这类中间调字符，整幅画会糊成一片灰。 */
      const ink = Math.pow(Math.max(0, Math.min(1, val)), INK_GAMMA)

      if (ch === '') {
        ch = toRampCharFrom(ink, SHANSHUI_RAMP)
      }
      if (edgeY < 0.15) {
        ch = ' '
      }

      chars[idx] = ch
      alphas[idx] = ch === ' ' ? 0 : Math.min(1, (0.2 + ink * 0.8) * edgeAlpha)
      golds[idx] = gold
      moons[idx] = moon
    }
  }

  return { width, height, chars, alphas, golds, moons }
}

function renderShanshui(
  t: number,
  width: number,
  height: number,
  hover?: { x: number; y: number } | null,
  mood?: CircadianMood
): string {
  const frame = renderShanshuiFrame(t, width, height, hover, mood)
  const rows: string[] = []
  for (let y = 0; y < frame.height; y++) {
    rows.push(frame.chars.slice(y * frame.width, (y + 1) * frame.width).join(''))
  }
  return rows.join('\n')
}

function renderSaturn(
  t: number,
  width: number,
  height: number,
  hover?: { x: number; y: number } | null
): string {
  const lines: string[] = []
  const cosA = Math.cos(0.42)
  const sinA = Math.sin(0.42)
  for (let y = 0; y < height; y++) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const nx = (x - width / 2) / (width * 0.24)
      const ny = (y - height / 2) / (height * 0.42)
      const rx = nx * cosA - ny * sinA
      const ry = nx * sinA + ny * cosA
      const d2 = nx * nx + ny * ny
      const ringR = Math.sqrt(rx * rx * 0.36 + ry * ry * 2.8)
      let v = 0
      if (d2 < 0.72) {
        const z = Math.sqrt(Math.max(0, 0.72 - d2))
        v = Math.max(
          0.16,
          Math.min(
            1,
            (nx * -0.55 + ny * -0.45 + z * 0.75) * 0.85 + 0.25 + 0.06 * Math.sin(ry * 10 + t)
          )
        )
      } else if (ringR > 0.86 && ringR < 1.54) {
        v = Math.max(
          0.22,
          Math.min(0.95, 0.62 - Math.abs(ringR - 1.18) * 1.1 + 0.1 * Math.sin(rx * 5 - t * 2))
        )
      } else {
        const seed = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
        if (seed - Math.floor(seed) > 0.986) v = 0.35 + 0.2 * Math.sin(t * 1.5 + x)
      }
      if (hover && width > 40) {
        const dx = x / width - hover.x
        const dy = y / height - hover.y
        const md = Math.sqrt(dx * dx + dy * dy)
        if (md < 0.16) v = Math.min(1, v + (0.16 - md) * 2.1)
      }
      line += toRampChar(v)
    }
    lines.push(line)
  }
  return lines.join('\n')
}

function renderFlora(t: number, width: number, height: number): string {
  const lines: string[] = []
  for (let y = 0; y < height; y++) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const nx = (x - width / 2) / (width * 0.28)
      const ny = (y - height / 2) / (height * 0.48)
      const r = Math.sqrt(nx * nx + ny * ny)
      const ang = Math.atan2(ny, nx) + t * 0.18
      const petal = 0.56 + 0.32 * Math.cos(5 * ang) + 0.04 * Math.sin(t * 1.6)
      const v = r < petal ? (r < 0.17 ? 0.95 : Math.max(0.18, 1 - (r / petal) * 0.72)) : 0
      line += toRampChar(v)
    }
    lines.push(line)
  }
  return lines.join('\n')
}

function renderOrb(t: number, width: number, height: number): string {
  const lines: string[] = []
  const lx = Math.cos(t * 0.7) * 0.5
  const ly = Math.sin(t * 0.7) * 0.3 - 0.35
  for (let y = 0; y < height; y++) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const nx = (x - width / 2) / (width * 0.24)
      const ny = (y - height / 2) / (height * 0.44)
      const d2 = nx * nx + ny * ny
      let v = 0
      if (d2 < 0.85) {
        const z = Math.sqrt(Math.max(0, 0.85 - d2))
        v = Math.max(0.14, Math.min(1, nx * lx + ny * ly + z * 0.88))
      } else if (d2 < 1.85) {
        v = Math.max(0, (1.85 - d2) * 0.22 * (0.75 + 0.25 * Math.sin(t * 1.8 + nx * 3)))
      }
      line += toRampChar(v)
    }
    lines.push(line)
  }
  return lines.join('\n')
}

function renderMoth(t: number, width: number, height: number): string {
  const lines: string[] = []
  const flap = 0.88 + 0.12 * Math.cos(t * 2.1)
  for (let y = 0; y < height; y++) {
    let line = ''
    for (let x = 0; x < width; x++) {
      const nx = Math.abs((x - width / 2) / (width * 0.26 * flap))
      const ny = (y - height / 2) / (height * 0.44)
      const upper = (nx - 0.52) ** 2 * 1.3 + (ny + 0.24) ** 2 * 1.9 < 0.34
      const lower = (nx - 0.36) ** 2 * 1.7 + (ny - 0.32) ** 2 * 2.2 < 0.22
      const body = nx < 0.08 && Math.abs(ny) < 0.58
      let v = 0
      if (body) v = 0.92
      else if (upper || lower)
        v = Math.max(0.2, 0.82 - nx * 0.42 + 0.1 * Math.sin(nx * 14 + ny * 8))
      line += toRampChar(v)
    }
    lines.push(line)
  }
  return lines.join('\n')
}

export function renderAsciiFrame(
  plate: AsciiPlateKey,
  t: number,
  width: number,
  height: number,
  hover?: { x: number; y: number } | null,
  mood?: CircadianMood
): AsciiRenderFrame {
  if (plate === 'shanshui') {
    return renderShanshuiFrame(t, width, height, hover, mood)
  }
  const text = renderAsciiPlate(plate, t, width, height, hover, mood)
  const lines = text.split('\n')
  const total = width * height
  const chars = new Array<string>(total)
  const alphas = new Float32Array(total)
  const golds = new Uint8Array(total)
  const moons = new Uint8Array(total)
  for (let y = 0; y < height; y++) {
    const line = lines[y] ?? ''
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      const ch = line[x] ?? ' '
      chars[idx] = ch
      const rampIdx = RAMP.indexOf(ch)
      alphas[idx] = ch === ' ' ? 0 : 0.35 + (Math.max(0, rampIdx) / (RAMP.length - 1)) * 0.65
    }
  }
  return { width, height, chars, alphas, golds, moons }
}

export function renderAsciiPlate(
  plate: AsciiPlateKey,
  t: number,
  width: number,
  height: number,
  hover?: { x: number; y: number } | null,
  mood?: CircadianMood
): string {
  switch (plate) {
    case 'shanshui':
      return renderShanshui(t, width, height, hover, mood)
    case 'saturn':
      return renderSaturn(t, width, height, hover)
    case 'flora':
      return renderFlora(t, width, height)
    case 'orb':
      return renderOrb(t, width, height)
    case 'moth':
      return renderMoth(t, width, height)
  }
}
