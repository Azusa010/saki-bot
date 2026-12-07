import { describe, expect, it } from 'vitest'
import {
  ASCII_EMPTY_ART,
  ASCII_SPINNER_FRAMES,
  ASCII_STATUS_GLYPHS,
  formatAsciiBar,
  getTreeConnector
} from '../../../../src/renderer/src/lib/ascii-micro'

describe('ascii-micro 全站 ASCII 微交互引擎', () => {
  it('formatAsciiBar 正确渲染进度条并处理越界与零分母', () => {
    expect(formatAsciiBar(0, 10, 10)).toBe('░░░░░░░░░░')
    expect(formatAsciiBar(5, 10, 10)).toBe('▓▓▓▓▓░░░░░')
    expect(formatAsciiBar(10, 10, 10)).toBe('▓▓▓▓▓▓▓▓▓▓')
    expect(formatAsciiBar(-3, 10, 8)).toBe('░░░░░░░░')
    expect(formatAsciiBar(20, 10, 6)).toBe('▓▓▓▓▓▓')
    expect(formatAsciiBar(5, 0, 6)).toBe('░░░░░░')
    expect(formatAsciiBar(1, 2, 0)).toBe('')
  })

  it('getTreeConnector 正确区分中间项与末项', () => {
    expect(getTreeConnector(0, 1)).toBe('└─')
    expect(getTreeConnector(0, 3)).toBe('├─')
    expect(getTreeConnector(1, 3)).toBe('├─')
    expect(getTreeConnector(2, 3)).toBe('└─')
  })

  it('提供完整的 Braille spinner 帧序列、状态符号与多行空态图样', () => {
    expect(ASCII_SPINNER_FRAMES.length).toBe(10)
    expect(new Set(ASCII_SPINNER_FRAMES).size).toBe(10)

    for (const glyph of Object.values(ASCII_STATUS_GLYPHS)) {
      expect(glyph.length).toBeGreaterThan(0)
    }

    for (const art of Object.values(ASCII_EMPTY_ART)) {
      expect(art.trim().length).toBeGreaterThan(0)
      expect(art.split('\n').length).toBeGreaterThanOrEqual(2)
    }
  })
})
