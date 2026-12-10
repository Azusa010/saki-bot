import { useCallback, useEffect, useState } from 'react'
import type { EffectiveTheme } from '../../../shared/theme'
import { applyThemeToRoot } from '../lib/theme'

export interface UseThemeSyncResult {
  effectiveTheme: EffectiveTheme
  toggleTheme: () => void
}

/**
 * 主题的唯一驱动方是主进程：用户切换与「跟随系统」时的 OS 变化都从这里下发。
 * renderer 只负责把 effective 值落到 <html>，不自己算、也不自己存。
 */
export function useThemeSync(): UseThemeSyncResult {
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  )

  useEffect(() => {
    void window.personalAgent
      .getAppearance()
      .then((res) => {
        if (res.ok) {
          setEffectiveTheme(res.appearance.effective)
        }
      })
      .catch(() => {})

    const unsubscribe = window.personalAgent.onAppearanceChanged((appearance) => {
      applyThemeToRoot(document.documentElement, appearance.effective)
      setEffectiveTheme(appearance.effective)
    })
    return unsubscribe
  }, [])

  const toggleTheme = useCallback((): void => {
    const next = effectiveTheme === 'dark' ? 'light' : 'dark'
    void window.personalAgent.setAppearance({ preference: next }).then((res) => {
      if (res.ok) {
        applyThemeToRoot(document.documentElement, res.appearance.effective)
        setEffectiveTheme(res.appearance.effective)
      }
    })
  }, [effectiveTheme])

  return { effectiveTheme, toggleTheme }
}
