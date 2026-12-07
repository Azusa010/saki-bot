import { describe, expect, it } from 'vitest'
import { resolveCircadianMood } from '../../../../src/renderer/src/lib/circadian'

describe('circadian 昼夜时辰氛围引擎', () => {
  it('覆盖晨雾、晴昼、暮金、星夜四个时段并正确归一越界小时', () => {
    const dawn = resolveCircadianMood(6)
    const day = resolveCircadianMood(13)
    const dusk = resolveCircadianMood(18)
    const night = resolveCircadianMood(23)

    expect(dawn.id).toBe('dawn')
    expect(day.id).toBe('day')
    expect(dusk.id).toBe('dusk')
    expect(night.id).toBe('night')

    expect(resolveCircadianMood(-2).id).toBe('night')
    expect(resolveCircadianMood(26).id).toBe('night')
    expect(resolveCircadianMood(30).id).toBe('dawn')
  })

  it('各时辰物理光影参数符合自然规律（暮金日照最强、星夜星辉月影最强、晨雾雾气最浓）', () => {
    const dawn = resolveCircadianMood(6)
    const day = resolveCircadianMood(12)
    const dusk = resolveCircadianMood(18)
    const night = resolveCircadianMood(23)

    expect(dusk.goldBoost).toBeGreaterThan(day.goldBoost)
    expect(dusk.goldBoost).toBeGreaterThan(night.goldBoost)
    expect(night.starIntensity).toBeGreaterThan(dusk.starIntensity)
    expect(night.moonBeam).toBeGreaterThan(day.moonBeam)
    expect(dawn.mistLevel).toBeGreaterThan(day.mistLevel)
  })

  it('每个时辰都带两句题诗与两字印文，且四时互不相同', () => {
    const moods = [6, 12, 18, 23].map(resolveCircadianMood)
    const verses = new Set(moods.map((m) => m.verse.join('|')))
    const seals = new Set(moods.map((m) => m.seal))

    expect(verses.size).toBe(4)
    expect(seals.size).toBe(4)
    for (const mood of moods) {
      expect(mood.verse).toHaveLength(2)
      for (const line of mood.verse) {
        expect(line.length).toBeGreaterThanOrEqual(5)
        expect(line.trim()).toBe(line)
      }
      expect(mood.seal).toBe(mood.label)
    }
  })
})
