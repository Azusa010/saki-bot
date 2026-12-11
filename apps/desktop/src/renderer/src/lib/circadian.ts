/**
 * 昼夜时辰氛围纯函数引擎。
 * 根据本地小时数解析山河天光、星辉、晨雾与克制问候语，无 DOM / React 依赖。
 */

export type CircadianPeriod = 'dawn' | 'day' | 'dusk' | 'night'

export interface CircadianMood {
  id: CircadianPeriod
  label: string
  greeting: string
  subtitle: string
  starIntensity: number
  moonBeam: number
  goldBoost: number
  mistLevel: number
  /** 题在主视觉右侧的竖排诗句（两句，自撰，不引他人成句） */
  verse: readonly [string, string]
  /** 落款印文（两字） */
  seal: string
}

export function resolveCircadianMood(hour: number): CircadianMood {
  const h = ((Math.floor(hour) % 24) + 24) % 24

  if (h >= 5 && h < 9) {
    return {
      id: 'dawn',
      label: '晨雾',
      greeting: '晨光初透，今天想先推进哪件事？',
      subtitle: '山间薄雾渐散，一切已就绪',
      starIntensity: 0.15,
      moonBeam: 0,
      goldBoost: 0.35,
      mistLevel: 0.45,
      verse: ['晓雾初开山色浅', '一川烟水待人归'],
      seal: '晨雾'
    }
  }

  if (h >= 9 && h < 17) {
    return {
      id: 'day',
      label: '晴昼',
      greeting: '山川朗照，此刻想从哪里开始？',
      subtitle: '本地静默运行，随时待命',
      starIntensity: 0,
      moonBeam: 0,
      goldBoost: 0.15,
      mistLevel: 0.1,
      verse: ['晴昼山川明如洗', '万物静观各自成'],
      seal: '晴昼'
    }
  }

  if (h >= 17 && h < 20) {
    return {
      id: 'dusk',
      label: '暮金',
      greeting: '暮色初落，有什么想让我替你整理？',
      subtitle: '日照金山，万象归于宁静',
      starIntensity: 0.2,
      moonBeam: 0.28,
      goldBoost: 0.85,
      mistLevel: 0.25,
      verse: ['落日熔金山影长', '归鸟数点入苍茫'],
      seal: '暮金'
    }
  }

  return {
    id: 'night',
    label: '星夜',
    greeting: '夜深了，今晚想先理清哪件事？',
    subtitle: '星河沉水，本地私密陪伴',
    starIntensity: 0.9,
    moonBeam: 0.78,
    goldBoost: 0.3,
    mistLevel: 0.2,
    verse: ['星河沉水夜无尘', '一灯相对到更深'],
    seal: '星夜'
  }
}
