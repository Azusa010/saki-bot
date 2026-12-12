import React, { useEffect, useState } from 'react'
import type { BotView } from '../../../shared/ipc-contract'
import type { AsciiPlateKey } from '@renderer/lib/ascii-plates'
import { resolveCircadianMood } from '@renderer/lib/circadian'
import { AsciiArtExhibit } from './AsciiArtExhibit'

export interface WelcomeViewProps {
  activeBot?: BotView | null
  plate: AsciiPlateKey
  animated?: boolean
  onAction?: (text: string) => void
  onEditBot?: (bot: BotView) => void
  /** 新对话态把输入区收进同一列，hero 与输入框是一个整体 */
  composer?: React.ReactNode
}

export function WelcomeView({
  plate,
  animated = true,
  composer
}: WelcomeViewProps): React.JSX.Element {
  const [mood, setMood] = useState(() => resolveCircadianMood(new Date().getHours()))

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMood(resolveCircadianMood(new Date().getHours()))
    }, 300_000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-center overflow-y-auto bg-background px-6 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-6">
        {/* 极简单色 ASCII 艺术视窗：与下方对话区等宽对齐 */}
        <div className="w-full">
          <AsciiArtExhibit variant="hero" plate={plate} animated={animated} mood={mood} />
        </div>

        {/* 内嵌输入区 */}
        {composer !== undefined && <div className="w-full text-left">{composer}</div>}
      </div>
    </div>
  )
}
