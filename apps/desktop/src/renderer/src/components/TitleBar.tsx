import { Moon, PanelLeft, PanelLeftOpen, PanelRight, Sun } from 'lucide-react'
import type { CSSProperties } from 'react'
import { PRODUCT_NAME } from '../../../shared/product-name'
import type { EffectiveTheme } from '../../../shared/theme'
import { cn } from '@renderer/lib/utils'

export interface TitleBarProps {
  sidebarCollapsed?: boolean
  onToggleSidebar?: () => void
  inspectorOpen?: boolean
  onToggleInspector?: () => void
  effectiveTheme?: EffectiveTheme
  onToggleTheme?: () => void
  workspaceName?: string | null
}

/**
 * 自绘窗口顶栏：现代极简桌面端风格，克制干净。
 * Windows 上的窗控钮由 titleBarOverlay 绘制，env(titlebar-area-*) 让拖拽区避开它们。
 */
export function TitleBar({
  sidebarCollapsed = false,
  onToggleSidebar,
  inspectorOpen = false,
  onToggleInspector,
  effectiveTheme = 'dark',
  onToggleTheme
}: TitleBarProps): React.JSX.Element {
  return (
    <header
      className="flex h-[38px] shrink-0 select-none items-center justify-between gap-3 bg-background px-2.5"
      style={
        {
          WebkitAppRegion: 'drag',
          width: 'env(titlebar-area-width, 100%)',
          marginLeft: 'env(titlebar-area-x, 0px)'
        } as CSSProperties
      }
    >
      <div className="flex min-w-0 items-center gap-2">
        {onToggleSidebar && (
          <button
            type="button"
            title={sidebarCollapsed ? '展开侧栏' : '折叠侧栏'}
            aria-label={sidebarCollapsed ? '展开侧栏' : '折叠侧栏'}
            onClick={onToggleSidebar}
            style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
          >
            {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeft size={15} />}
          </button>
        )}
        <span className="font-sans text-[12.5px] font-medium tracking-[-0.01em] text-foreground/85">
          {PRODUCT_NAME}
        </span>
      </div>

      <div
        className="flex shrink-0 items-center gap-1"
        style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
      >
        {onToggleInspector && (
          <button
            type="button"
            onClick={onToggleInspector}
            title="切换右侧检查器 (⌘I)"
            aria-label="切换右侧检查器"
            className={cn(
              'grid size-7 place-items-center rounded-md transition-colors',
              inspectorOpen
                ? 'bg-surface-high text-foreground'
                : 'text-muted-foreground hover:bg-surface-container hover:text-foreground'
            )}
          >
            <PanelRight size={14} />
          </button>
        )}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={effectiveTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            aria-label={effectiveTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
          >
            {effectiveTheme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        )}
      </div>
    </header>
  )
}
