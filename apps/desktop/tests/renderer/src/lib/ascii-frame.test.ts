import { describe, expect, it } from 'vitest'
import {
  BOX_GLYPHS,
  centerWidth,
  charWidth,
  displayWidth,
  fineMeter,
  frameLines,
  frameText,
  hairline,
  microBanner,
  padEndWidth,
  padStartWidth,
  panelLines,
  ruleLine,
  seal,
  sparkline,
  tickRuler,
  treePrefix,
  treeSpine,
  truncateWidth
} from '../../../../src/renderer/src/lib/ascii-frame'

describe('ascii-frame 宽度模型', () => {
  it('全角记 2 列、零宽记 0 列、其余记 1 列', () => {
    expect(charWidth('a'.codePointAt(0)!)).toBe(1)
    expect(charWidth('─'.codePointAt(0)!)).toBe(1)
    expect(charWidth('山'.codePointAt(0)!)).toBe(2)
    expect(charWidth('，'.codePointAt(0)!)).toBe(2)
    expect(charWidth('◈'.codePointAt(0)!)).toBe(1)
    expect(charWidth(0x0301)).toBe(0)
    expect(charWidth(0x200b)).toBe(0)
  })

  it('displayWidth 按码位累加，代理对不拆开', () => {
    expect(displayWidth('')).toBe(0)
    expect(displayWidth('abc')).toBe(3)
    expect(displayWidth('山水 abc')).toBe(8)
    expect(displayWidth('𠀀')).toBe(2)
  })

  it('补齐 / 居中 / 截断都严格落在目标宽度上', () => {
    expect(padEndWidth('山', 5)).toBe('山   ')
    expect(padEndWidth('山水', 2)).toBe('山水')
    expect(padStartWidth('山', 5, '·')).toBe('···山')
    expect(centerWidth('山水', 7, '─')).toBe('─山水──')
    expect(displayWidth(centerWidth('abc', 10))).toBe(10)

    expect(truncateWidth('山水如画', 10)).toBe('山水如画')
    expect(truncateWidth('山水如画', 5)).toBe('山水…')
    expect(displayWidth(truncateWidth('山水如画', 5))).toBe(5)
    expect(truncateWidth('abcdef', 4)).toBe('abc…')
    expect(truncateWidth('abc', 0)).toBe('')
  })

  it('截断不会把一个全角字符劈成半个', () => {
    // 预算 3 列：省略号占 1，只剩 2 列放得下一个全角字
    expect(truncateWidth('山水如画', 3)).toBe('山…')
  })
})

describe('ascii-frame 框线与面板', () => {
  it('frameLines 每行显示宽度一致且首尾闭合', () => {
    const rows = frameLines(['短', 'a much longer line', ''], { style: 'round' })
    expect(rows).toHaveLength(5)
    const widths = rows.map(displayWidth)
    expect(new Set(widths).size).toBe(1)
    expect(rows[0]?.startsWith('╭')).toBe(true)
    expect(rows[0]?.endsWith('╮')).toBe(true)
    expect(rows.at(-1)?.startsWith('╰')).toBe(true)
    expect(rows.at(-1)?.endsWith('╯')).toBe(true)
    for (const row of rows.slice(1, -1)) {
      expect(row.startsWith('│')).toBe(true)
      expect(row.endsWith('│')).toBe(true)
    }
  })

  it('六种框线样式的字符集各不相同（角 + 横 + 竖）', () => {
    const signatures = new Set(
      Object.values(BOX_GLYPHS).map((g) => `${g.tl}${g.tr}${g.bl}${g.br}${g.h}${g.v}`)
    )
    expect(signatures.size).toBe(Object.keys(BOX_GLYPHS).length)
  })

  it('标题嵌在上边框里且不撑破宽度', () => {
    const rows = frameLines(['x'], { title: '展品', minWidth: 20, ornament: '◆' })
    expect(rows[0]).toContain('展品')
    expect(rows[0]).toContain('◆')
    const widths = rows.map(displayWidth)
    expect(new Set(widths).size).toBe(1)
  })

  it('frameText 按换行拆行', () => {
    const rows = frameText('一\n二')
    expect(rows).toHaveLength(4)
    expect(rows[1]).toContain('一')
    expect(rows[2]).toContain('二')
  })

  it('panelLines 按显示宽度硬折中文且总宽恒定', () => {
    const rows = panelLines(['山水如画，昼夜星辰，皆入此册。'.repeat(3)], {
      width: 24,
      title: '审批',
      subtitle: '待你定夺'
    })
    const widths = rows.map(displayWidth)
    expect(new Set(widths).size).toBe(1)
    expect(widths[0]).toBe(24)
    expect(rows[0]).toContain('审批')
    expect(rows.some((r) => r.includes('待你定夺'))).toBe(true)
    // 折行后每一行正文都不超出框内
    for (const row of rows.slice(1, -1)) {
      expect(displayWidth(row)).toBe(24)
    }
  })

  it('panelLines 标题过长时截断而不是撑破面板', () => {
    const rows = panelLines(['x'], { width: 20, title: '这是一个非常非常长的标题'.repeat(3) })
    expect(rows.map(displayWidth).every((w) => w === 20)).toBe(true)
  })
})

describe('ascii-frame 分隔线与刻度', () => {
  it('ruleLine 三种对齐的显示宽度恒等于 width', () => {
    for (const align of ['left', 'center', 'right'] as const) {
      const line = ruleLine('展品', { width: 34, align })
      expect(displayWidth(line)).toBe(34)
      expect(line).toContain('展品')
    }
    expect(ruleLine('展品', { width: 34, align: 'left' }).startsWith('◆')).toBe(true)
    expect(ruleLine('展品', { width: 34, align: 'right' }).endsWith('◆')).toBe(true)
  })

  it('ruleLine 空标签退化为纯线；标题过长时仍不超宽', () => {
    expect(ruleLine('', { width: 8 })).toBe('────────')
    expect(displayWidth(ruleLine('很长的标题'.repeat(6), { width: 12 }))).toBe(12)
    expect(ruleLine('x', { width: 0 })).toBe('')
  })

  it('ruleLine 可换线型与装饰', () => {
    const line = ruleLine('夜', { width: 21, style: 'double', ornament: '❖' })
    expect(line).toContain('═')
    expect(line).toContain('❖')
    expect(displayWidth(line)).toBe(21)
  })

  it('hairline 与 tickRuler 落在目标宽度上', () => {
    expect(hairline(6)).toBe('──────')
    expect(hairline(4, 'double')).toBe('════')
    expect(hairline(-3)).toBe('')

    const ruler = tickRuler(13, 4)
    expect(displayWidth(ruler)).toBe(13)
    expect(ruler.startsWith('├')).toBe(true)
    expect(ruler.endsWith('┤')).toBe(true)
    expect(ruler).toContain('┼')
    expect(tickRuler(0)).toBe('')
    expect(displayWidth(tickRuler(2))).toBe(2)
  })
})

describe('ascii-frame 树形前缀', () => {
  it('单级前缀区分中间项与末项', () => {
    expect(treePrefix(1, false)).toBe('├─ ')
    expect(treePrefix(1, true)).toBe('└─ ')
    expect(treePrefix(0, false)).toBe('')
  })

  it('多级前缀在末项祖先之下留空、否则延续竖线', () => {
    expect(treePrefix(2, false, [false])).toBe('│  ├─ ')
    expect(treePrefix(2, false, [true])).toBe('   ├─ ')
    expect(treePrefix(3, true, [false, true])).toBe('│     └─ ')
  })

  it('treeSpine 画出贯穿的脊', () => {
    expect(treeSpine(1)).toBe('│  ')
    expect(treeSpine(2, [false])).toBe('│  │  ')
    expect(treeSpine(2, [true])).toBe('   │  ')
  })
})

describe('ascii-frame 度量', () => {
  it('fineMeter 整格与八分之一余量都对', () => {
    expect(fineMeter(0, 10, 10)).toBe('··········')
    expect(fineMeter(10, 10, 10)).toBe('██████████')
    expect(fineMeter(5, 10, 10)).toBe('█████·····')
    // 5.5 / 10 → 5 整格 + 0.5 格 → 第 4 个八分块
    expect(fineMeter(5.5, 10, 10)).toBe('█████▌····')
    expect(fineMeter(20, 10, 6)).toBe('██████')
    expect(fineMeter(-4, 10, 6)).toBe('······')
  })

  it('fineMeter 对非法输入退化为空槽', () => {
    expect(fineMeter(1, 0, 6)).toBe('······')
    expect(fineMeter(Number.NaN, 10, 4)).toBe('····')
    expect(fineMeter(1, 2, 0)).toBe('')
  })

  it('sparkline 输出宽度恒定且反映相对高低', () => {
    expect(sparkline([])).toBe('')
    const flat = sparkline([3, 3, 3, 3], 4)
    expect(displayWidth(flat)).toBe(4)
    // 全平序列没有相对高低，取中位高度
    expect(flat).toBe('▅▅▅▅')

    const rising = sparkline([0, 1, 2, 3, 4, 5, 6, 7], 8)
    expect(rising).toBe('▁▂▃▄▅▆▇█')
    expect(rising[0]).toBe('▁')
    expect(rising.at(-1)).toBe('█')

    // 样本多于宽度时按桶压缩
    const compressed = sparkline([0, 0, 0, 0, 9, 9, 9, 9], 4)
    expect(displayWidth(compressed)).toBe(4)
    expect(compressed[0]).toBe('▁')
    expect(compressed.at(-1)).toBe('█')
  })

  it('sparkline 样本不足时右对齐并忽略非有限值', () => {
    const padded = sparkline([1, 5], 6)
    expect(displayWidth(padded)).toBe(6)
    expect(padded.startsWith('    ')).toBe(true)
    expect(sparkline([Number.NaN, Number.POSITIVE_INFINITY])).toBe('')
  })
})

describe('ascii-frame 印章与微型字标', () => {
  it('seal 三行等宽且包住文字', () => {
    const rows = seal('批准')
    expect(rows).toHaveLength(3)
    const widths = rows.map(displayWidth)
    expect(new Set(widths).size).toBe(1)
    expect(rows[1]).toContain('批准')
    expect(rows[0]?.startsWith('╔')).toBe(true)
    expect(rows[2]?.endsWith('╝')).toBe(true)
  })

  it('seal 对超长文字截断而不是撑破', () => {
    const rows = seal('一二三四五六七八九十')
    expect(new Set(rows.map(displayWidth)).size).toBe(1)
    expect(rows[1]).toContain('…')
  })

  it('microBanner 输出 3 行等宽字符画', () => {
    const rows = microBanner('SAKI')
    expect(rows).toHaveLength(3)
    const widths = rows.map((r) => r.length)
    expect(new Set(widths).size).toBe(1)
    expect(rows.join('')).toMatch(/[█▀▄]/)
    // 只用半格块与空格
    for (const row of rows) expect(row).toMatch(/^[█▀▄ ]+$/)
  })

  it('microBanner 大小写无关、未知字符按空格处理、空串不崩', () => {
    expect(microBanner('saki')).toEqual(microBanner('SAKI'))
    expect(microBanner('')).toEqual(['', '', ''])
    const unknown = microBanner('中')
    expect(unknown).toEqual(['  ', '  ', '  '])
  })

  it('microBanner 字间间隙可调', () => {
    const tight = microBanner('AB', 0)
    const loose = microBanner('AB', 2)
    expect(tight).toHaveLength(3)
    expect((tight[0] ?? '').length).toBeLessThan((loose[0] ?? '').length)
  })
})
