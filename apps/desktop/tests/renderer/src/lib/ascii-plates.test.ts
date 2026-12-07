import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ASCII_PLATES,
  ASCII_PLATE_KEYS,
  renderAsciiFrame,
  renderAsciiPlate,
  resolvePlateForBot
} from '../../../../src/renderer/src/lib/ascii-plates'
import {
  SHANSHUI_HEIGHT,
  SHANSHUI_LUMA_ROWS,
  SHANSHUI_MASK_ROWS,
  SHANSHUI_WIDTH
} from '../../../../src/renderer/src/lib/shanshui-field'
import { resolveCircadianMood } from '../../../../src/renderer/src/lib/circadian'

describe('ascii-plates ASCII 展品引擎', () => {
  it('四套展品均返回精确行列的字符画', () => {
    for (const key of ASCII_PLATE_KEYS) {
      expect(ASCII_PLATES[key].no).toMatch(/^PLATE /)
      const art = renderAsciiPlate(key, 0.5, 48, 16, { x: 0.4, y: 0.5 })
      const lines = art.split('\n')
      expect(lines).toHaveLength(16)
      for (const line of lines) {
        expect(line).toHaveLength(48)
      }
      expect(art.trim().length).toBeGreaterThan(0)
    }
  })

  it('hover 越界坐标不会导致崩溃或越界字符', () => {
    const art = renderAsciiPlate('saturn', 0, 64, 18, { x: 2, y: -1 })
    expect(art.split('\n')).toHaveLength(18)
  })

  it('resolvePlateForBot 按伴侣人设映射到对应展品，默认回落到山河图', () => {
    expect(resolvePlateForBot(null)).toBe('shanshui')
    expect(resolvePlateForBot({ name: 'Coder', description: '代码审校官' })).toBe('orb')
    expect(resolvePlateForBot({ name: 'Archivist', description: '文档与数据分析' })).toBe('flora')
    expect(resolvePlateForBot({ name: 'Saki', description: '全能个人伴侣' })).toBe('shanshui')
  })

  it('shanshui 生成 240x68 高密度山河摄影矩阵，左右占满画布且倒影流水随时间流动', () => {
    expect(SHANSHUI_WIDTH).toBe(240)
    expect(SHANSHUI_HEIGHT).toBe(68)
    expect(SHANSHUI_LUMA_ROWS).toHaveLength(68)
    expect(SHANSHUI_MASK_ROWS).toHaveLength(68)
    for (let y = 0; y < 68; y++) {
      expect(SHANSHUI_LUMA_ROWS[y]).toHaveLength(240)
      expect(SHANSHUI_MASK_ROWS[y]).toHaveLength(240)
    }

    const t0 = renderAsciiPlate('shanshui', 0, 240, 68)
    const t1 = renderAsciiPlate('shanshui', 1.5, 240, 68)
    const lines0 = t0.split('\n')
    const lines1 = t1.split('\n')

    expect(lines0).toHaveLength(68)
    for (const line of lines0) {
      expect(line).toHaveLength(240)
      expect(line).toMatch(/^[\x20-\x7e]+$/)
    }

    const mountainBand0 = lines0.slice(10, 30).join('\n')
    expect(mountainBand0).toMatch(/#|%|\*|=/)
    expect(lines1[20].slice(15, 70)).toBe(lines0[20].slice(15, 70))

    // 验证左右边缘占满（最左 4 列与最右 4 列均存在有效字符）
    const leftEdge = lines0
      .slice(12, 56)
      .map((l) => l.slice(0, 4))
      .join('')
    const rightEdge = lines0
      .slice(12, 56)
      .map((l) => l.slice(-4))
      .join('')
    expect(leftEdge.trim().length).toBeGreaterThan(20)
    expect(rightEdge.trim().length).toBeGreaterThan(20)

    const waterBand0 = lines0.slice(36, 62).join('\n')
    const waterBand1 = lines1.slice(36, 62).join('\n')
    expect(waterBand0).toMatch(/~|=|-/)
    expect(waterBand1).not.toBe(waterBand0)

    const frame = renderAsciiFrame('shanshui', 0.5, 240, 68)
    expect(frame.chars).toHaveLength(240 * 68)
    expect(frame.alphas.every((a) => a >= 0 && a <= 1)).toBe(true)
    expect(Array.from(frame.golds).some((g) => g === 1)).toBe(true)

    const dayFrame = renderAsciiFrame('shanshui', 0.5, 240, 68, null, resolveCircadianMood(12))
    const duskFrame = renderAsciiFrame('shanshui', 0.5, 240, 68, null, resolveCircadianMood(18))
    const nightFrame = renderAsciiFrame('shanshui', 0.5, 240, 68, null, resolveCircadianMood(23))
    const countGold = (f: typeof dayFrame): number => f.golds.reduce((acc, v) => acc + v, 0)
    expect(countGold(duskFrame)).toBeGreaterThan(countGold(dayFrame))
    expect(nightFrame.chars.slice(0, 240 * 20).join('')).not.toBe(
      dayFrame.chars.slice(0, 240 * 20).join('')
    )
  })

  it('App 默认首屏展品为 shanshui，WelcomeView 保持首页简洁克制', () => {
    const appSource = readFileSync(join(__dirname, '../../../../src/renderer/src/App.tsx'), 'utf8')
    const welcomeSource = readFileSync(
      join(__dirname, '../../../../src/renderer/src/components/WelcomeView.tsx'),
      'utf8'
    )
    expect(appSource).toContain("manualPlate ?? 'shanshui'")
    expect(welcomeSource).toContain('<AsciiArtExhibit variant="hero"')
    expect(welcomeSource).not.toContain('FOLIO EXHIBITION')
    expect(welcomeSource).not.toContain('bots.map')
  })
})
