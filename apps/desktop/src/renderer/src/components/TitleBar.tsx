import {
  Check,
  ChevronDown,
  FolderOpen,
  FolderPlus,
  Home,
  Moon,
  PanelLeft,
  PanelLeftOpen,
  PanelRight,
  Sun,
  X
} from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import type { CSSProperties } from 'react'
import type { WorkspaceView } from '../../../shared/ipc-contract'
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
  workspace?: WorkspaceView | null
  onSwitchWorkspace?: (dir: string) => void
  onChooseWorkspace?: () => void
  onRemoveWorkspaceBookmark?: (dir: string) => void
}

function dirDisplayName(dir: string): string {
  if (!dir) return '无工作区（默认）'
  return dir.split(/[\\/]/).filter(Boolean).pop() ?? dir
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
  onToggleTheme,
  workspaceName = null,
  workspace = null,
  onSwitchWorkspace,
  onChooseWorkspace,
  onRemoveWorkspaceBookmark
}: TitleBarProps): React.JSX.Element {
  const currentWorkspace = workspace?.current ?? ''
  const homeWorkspace = workspace?.home ?? ''
  const isHome = Boolean(workspace && currentWorkspace === homeWorkspace)
  const displayWorkspaceLabel = workspace
    ? isHome
      ? '无工作区（默认）'
      : dirDisplayName(currentWorkspace)
    : workspaceName
  const projectBookmarks = (workspace?.bookmarks ?? []).filter((dir) => dir !== homeWorkspace)
  const canSwitchWorkspace = Boolean(workspace && (onSwitchWorkspace || onChooseWorkspace))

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

        {canSwitchWorkspace && workspace ? (
          <div style={{ WebkitAppRegion: 'no-drag' } as CSSProperties} className="min-w-0">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="切换工作区"
                  title={isHome ? `不在工作区工作（默认：${homeWorkspace}）` : currentWorkspace}
                  className="inline-flex h-6 max-w-52 items-center gap-1.5 rounded-md border border-border/50 bg-surface-container/70 px-2 text-[11.5px] text-foreground/85 transition-colors hover:bg-surface-container hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {isHome ? (
                    <Home size={12} className="shrink-0 text-muted-foreground" />
                  ) : (
                    <FolderOpen size={12} className="shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate">{displayWorkspaceLabel}</span>
                  <ChevronDown size={11} className="shrink-0 text-muted-foreground" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  side="bottom"
                  align="start"
                  sideOffset={6}
                  className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-60 max-w-80 overflow-y-auto rounded-xl border border-border bg-surface-container p-1 text-foreground shadow-lg"
                >
                  <DropdownMenu.Item
                    onSelect={() => {
                      if (!isHome) onSwitchWorkspace?.(homeWorkspace)
                    }}
                    className="flex min-h-8 cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-xs outline-none data-[highlighted]:bg-surface-high"
                  >
                    <Home size={13} className="shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate">不在工作区工作（默认）</div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {homeWorkspace}
                      </div>
                    </div>
                    {isHome && <Check size={13} className="shrink-0 text-primary" />}
                  </DropdownMenu.Item>

                  {projectBookmarks.length > 0 && (
                    <>
                      <DropdownMenu.Separator className="my-1 h-px bg-border/60" />
                      <DropdownMenu.Label className="px-2 py-1 font-mono text-[10px] tracking-[0.06em] text-muted-foreground">
                        工作区项目
                      </DropdownMenu.Label>
                      {projectBookmarks.map((dir) => {
                        const isCurrent = dir === currentWorkspace
                        return (
                          <DropdownMenu.Item
                            key={dir}
                            onSelect={() => {
                              if (!isCurrent) onSwitchWorkspace?.(dir)
                            }}
                            title={dir}
                            className="group flex min-h-8 cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-xs outline-none data-[highlighted]:bg-surface-high"
                          >
                            <FolderOpen size={13} className="shrink-0 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate">{dirDisplayName(dir)}</div>
                              <div className="truncate font-mono text-[10px] text-muted-foreground">
                                {dir}
                              </div>
                            </div>
                            {isCurrent ? (
                              <Check size={13} className="shrink-0 text-primary" />
                            ) : (
                              onRemoveWorkspaceBookmark && (
                                <button
                                  type="button"
                                  title="移除工作区书签"
                                  aria-label="移除工作区书签"
                                  onClick={(event) => {
                                    event.preventDefault()
                                    event.stopPropagation()
                                    onRemoveWorkspaceBookmark(dir)
                                  }}
                                  className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-surface-highest hover:text-foreground group-hover:opacity-100"
                                >
                                  <X size={11} />
                                </button>
                              )
                            )}
                          </DropdownMenu.Item>
                        )
                      })}
                    </>
                  )}

                  {onChooseWorkspace && (
                    <>
                      <DropdownMenu.Separator className="my-1 h-px bg-border/60" />
                      <DropdownMenu.Item
                        onSelect={() => onChooseWorkspace()}
                        className="flex min-h-8 cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-xs text-foreground/90 outline-none data-[highlighted]:bg-surface-high"
                      >
                        <FolderPlus size={13} className="shrink-0 text-muted-foreground" />
                        <span>选择工作区文件夹…</span>
                      </DropdownMenu.Item>
                    </>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        ) : (
          displayWorkspaceLabel && (
            <span
              title={currentWorkspace || displayWorkspaceLabel}
              className="truncate font-mono text-[11px] text-muted-foreground"
            >
              :: {displayWorkspaceLabel}
            </span>
          )
        )}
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
