import React from 'react'

export interface ScrollPinButtonProps {
  visible: boolean
  onClick: () => void
}

export const ScrollPinButton: React.FC<ScrollPinButtonProps> = ({ visible, onClick }) => {
  if (!visible) return null

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="回到底部查看最新动态"
      className="absolute bottom-4 right-8 z-10 flex items-center gap-1.5 rounded-full m3-state border border-border/60 bg-surface-high/95 px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-foreground shadow-[var(--elevation-2)] backdrop-blur-md hover:bg-tonal hover:text-tonal-foreground active:scale-95 animate-in fade-in slide-in-from-bottom-2"
    >
      <span aria-hidden="true" className="text-gold">
        ↓
      </span>
      <span>有新动态</span>
    </button>
  )
}
