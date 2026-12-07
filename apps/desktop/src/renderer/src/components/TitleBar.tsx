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
 * 自绘窗口顶栏：暗夜古典画册 × ASCII 艺术风格，
 * Windows 上的窗控钮由 titleBarOverlay 绘制，env(titlebar-area-*) 让拖拽区避开它们。
 */
export function TitleBar({
  sidebarCollapsed = false,
  onToggleSidebar,
  inspectorOpen = false,
  onToggleInspector,
  effectiveTheme = 'dark',
  onToggleTheme,
  workspaceName
}: TitleBarProps): React.JSX.Element {
  return (
    <header
      className="flex h-[40px] shrink-0 select-none items-center justify-between gap-3 border-b border-border/50 bg-background/95 px-3"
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
            className="grid size-8 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-container hover:text-foreground"
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeft size={16} />}
          </button>
        )}
        <span className="font-serif text-[15px] font-semibold tracking-[0.06em] text-foreground">
          {PRODUCT_NAME}
        </span>
      </div>

      {workspaceName && (
        <div className="hidden min-w-0 max-w-[260px] truncate rounded-full bg-surface-container px-3 py-1 font-mono text-[11px] text-muted-foreground md:block">
          :: {workspaceName}
        </div>
      )}

      <div
        className="flex shrink-0 items-center gap-1.5"
        style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
      >
        {onToggleInspector && (
          <button
            type="button"
            onClick={onToggleInspector}
            title="切换右侧检查器 (⌘I)"
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-full m3-state px-3 font-mono text-[11px]',
              inspectorOpen
                ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground'
                : 'text-muted-foreground hover:bg-surface-container hover:text-foreground'
            )}
          >
            <PanelRight size={13} />
            <span>检查器 ⌘I</span>
          </button>
        )}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title="切换白昼象牙纸 / 暗夜黑曜石画册"
            className="inline-flex h-7 items-center gap-1.5 rounded-full m3-state px-3 font-mono text-[11px] text-muted-foreground hover:bg-surface-container hover:text-foreground"
          >
            {effectiveTheme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            <span>{effectiveTheme === 'dark' ? '白昼画册' : '暗夜画册'}</span>
          </button>
        )}
      </div>
    </header>
  )
}
