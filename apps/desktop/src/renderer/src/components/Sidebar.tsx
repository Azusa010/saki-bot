import {
  Archive,
  ArchiveRestore,
  Database,
  FolderOpen,
  Home,
  Plus,
  Settings,
  X,
  Zap
} from 'lucide-react'
import type { ConversationSummary, WorkspaceView } from '../../../shared/ipc-contract'
import { AsciiSpinner } from './AsciiPrimitives'
import { cn } from '@renderer/lib/utils'

export type AppView = 'chat' | 'workflows' | 'settings'

export interface SidebarProps {
  conversations: ConversationSummary[]
  selectedConversationId: string | null
  running?: boolean
  indexedCount: number | null
  activeView: AppView
  workspace?: WorkspaceView | null
  onSelectView: (view: AppView) => void
  onSelectConversation: (conversationId: string) => void
  onArchiveConversation?: (conversationId: string, archived: boolean) => void
  onNewChat: () => void
  onOpenIndex: () => void
  onSettings: () => void
  onSwitchWorkspace?: (dir: string) => void
  onChooseWorkspace?: () => void
  onRemoveWorkspaceBookmark?: (dir: string) => void
}

function dirDisplayName(dir: string): string {
  if (!dir) return '无工作区（默认）'
  return dir.split(/[\\/]/).filter(Boolean).pop() ?? dir
}

export function Sidebar({
  conversations,
  selectedConversationId,
  running = false,
  indexedCount,
  activeView,
  workspace = null,
  onSelectView,
  onSelectConversation,
  onArchiveConversation,
  onNewChat,
  onOpenIndex,
  onSettings,
  onSwitchWorkspace,
  onChooseWorkspace,
  onRemoveWorkspaceBookmark
}: SidebarProps): React.JSX.Element {
  const currentWorkspace = workspace?.current ?? ''
  const homeWorkspace = workspace?.home ?? ''
  const isCurrentHome = Boolean(workspace && currentWorkspace === homeWorkspace)
  const currentWorkspaceName = isCurrentHome
    ? '无工作区（默认）'
    : dirDisplayName(currentWorkspace)
  const switchableWorkspaces = workspace
    ? [homeWorkspace, ...workspace.bookmarks.filter((dir) => dir !== homeWorkspace)].filter(
        (dir) => dir && dir !== currentWorkspace
      )
    : []
  const activeConversations = conversations.filter((conv) => !conv.archivedAt)
  const archivedConversations = conversations.filter((conv) => Boolean(conv.archivedAt))

  const renderConversationRow = (
    conv: ConversationSummary,
    archived: boolean
  ): React.JSX.Element => {
    const active = activeView === 'chat' && selectedConversationId === conv.id
    return (
      <div
        key={conv.id}
        className={cn(
          'group flex w-full items-center gap-0.5 rounded-md pr-1 transition-colors',
          active
            ? 'bg-surface-high/90 font-medium text-foreground'
            : 'text-foreground/70 hover:bg-surface-container/80 hover:text-foreground'
        )}
      >
        <button
          type="button"
          onClick={() => onSelectConversation(conv.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left"
        >
          {active && running ? (
            <AsciiSpinner className="text-[11px] text-foreground" />
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                'w-3 shrink-0 text-center font-mono text-[10.5px]',
                active ? 'text-foreground' : 'text-muted-foreground'
              )}
            >
              {active ? '◈' : '·'}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-[12.5px]">{conv.title}</span>
        </button>
        {onArchiveConversation && (
          <button
            type="button"
            title={archived ? '取消归档' : '归档对话'}
            aria-label={archived ? '取消归档' : '归档对话'}
            onClick={(event) => {
              event.stopPropagation()
              onArchiveConversation(conv.id, !archived)
            }}
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-full opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100',
              active
                ? 'text-foreground/80 hover:bg-background/25 hover:text-tonal-foreground'
                : 'text-muted-foreground hover:bg-surface-highest hover:text-foreground'
            )}
          >
            {archived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
          </button>
        )}
      </div>
    )
  }

  return (
    <aside className="flex w-[244px] shrink-0 flex-col border-r border-border/40 bg-surface-low/60">
      {/* 顶部主动作：+ 新对话 */}
      <div className="shrink-0 px-2.5 pb-1.5 pt-2">
        <button
          type="button"
          onClick={onNewChat}
          className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 font-sans text-[12.5px] font-medium text-foreground/90 transition-colors hover:bg-surface-container active:bg-surface-high"
        >
          <Plus size={14} className="text-muted-foreground" />
          <span>新对话</span>
          <kbd className="ml-auto font-mono text-[10px] font-normal text-muted-foreground/70">
            ⌘N
          </kbd>
        </button>
      </div>

      <div className="scroller min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {/* 全局导航 */}
        <nav aria-label="主导航" className="flex flex-col gap-0.5 pb-3">
          <button
            type="button"
            onClick={() => onSelectView('workflows')}
            className={cn(
              'flex h-8 items-center gap-2 rounded-lg px-2.5 text-[12.5px] transition-colors',
              activeView === 'workflows'
                ? 'bg-surface-high font-medium text-foreground'
                : 'text-foreground/75 hover:bg-surface-container hover:text-foreground'
            )}
          >
            <Zap
              size={14}
              className={activeView === 'workflows' ? 'text-foreground' : 'text-muted-foreground'}
            />
            <span>自动化</span>
          </button>

          <button
            type="button"
            onClick={onOpenIndex}
            className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-foreground/75 transition-colors hover:bg-surface-container hover:text-foreground"
          >
            <Database size={14} className="text-muted-foreground" />
            <span>技能与记忆</span>
            {indexedCount !== null && indexedCount > 0 && (
              <span className="ml-auto font-mono text-[10.5px] text-muted-foreground/70">
                {indexedCount}
              </span>
            )}
          </button>
        </nav>

        {/* PROJECTS 分组对话树 */}
        <div className="flex items-center justify-between px-2 pb-1 pt-2">
          <span className="font-mono text-[10px] font-medium tracking-[0.08em] text-muted-foreground/70">
            PROJECTS
          </span>
          {onChooseWorkspace && (
            <button
              type="button"
              title="选择或添加工作区项目"
              onClick={onChooseWorkspace}
              className="grid size-5 place-items-center rounded-md text-muted-foreground/70 transition-colors hover:bg-surface-container hover:text-foreground"
            >
              <Plus size={12} />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {/* 当前工作区：默认展开对话线程 */}
          <details className="folio-details" open>
            <summary
              className="rounded-lg px-2 py-1.5 font-mono text-[11.5px] font-medium text-foreground/85 transition-colors hover:bg-surface-container"
              title={
                isCurrentHome
                  ? `不在工作区工作（默认主目录：${homeWorkspace}）`
                  : currentWorkspace || '当前工作区'
              }
            >
              {isCurrentHome ? (
                <Home size={12} className="shrink-0 text-muted-foreground" />
              ) : (
                <FolderOpen size={12} className="shrink-0 text-muted-foreground" />
              )}
              <span className="truncate">{currentWorkspaceName}</span>
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                {activeConversations.length}
              </span>
            </summary>

            <div className="ml-2.5 mt-0.5 flex flex-col gap-0.5 border-l border-border/50 pl-2">
              {activeConversations.length === 0 ? (
                <div className="px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
                  暂无历史对话
                </div>
              ) : (
                activeConversations.map((conv) => renderConversationRow(conv, false))
              )}
            </div>
          </details>

          {/* 其他可切换工作区（包含“无工作区（默认）”与已保存项目） */}
          {switchableWorkspaces.map((dir) => {
            const isHome = dir === homeWorkspace
            return (
              <div
                key={dir}
                className="group flex items-center gap-0.5 rounded-lg pr-1 transition-colors hover:bg-surface-container"
              >
                <button
                  type="button"
                  onClick={() => onSwitchWorkspace?.(dir)}
                  title={isHome ? `不在工作区工作（默认：${dir}）` : `切换到工作区：${dir}`}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-mono text-[11.5px] text-muted-foreground transition-colors group-hover:text-foreground"
                >
                  {isHome ? (
                    <Home size={12} className="shrink-0" />
                  ) : (
                    <FolderOpen size={12} className="shrink-0" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {isHome ? '无工作区（默认）' : dirDisplayName(dir)}
                  </span>
                </button>
                {!isHome && onRemoveWorkspaceBookmark && (
                  <button
                    type="button"
                    title="删除书签"
                    aria-label="删除书签"
                    onClick={(event) => {
                      event.stopPropagation()
                      onRemoveWorkspaceBookmark(dir)
                    }}
                    className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-surface-highest hover:text-foreground group-hover:opacity-100"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            )
          })}

          {/* 已归档对话（默认折叠） */}
          {archivedConversations.length > 0 && (
            <details className="folio-details mt-1 border-t border-border/40 pt-2">
              <summary className="rounded-full px-2.5 py-1.5 font-mono text-[12px] text-muted-foreground transition-colors hover:bg-surface-high/60 hover:text-foreground">
                <Archive size={12} className="shrink-0 text-muted-foreground" />
                <span className="truncate">已归档</span>
                <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                  {archivedConversations.length}
                </span>
              </summary>
              <div className="ml-2.5 mt-0.5 flex flex-col gap-0.5 border-l border-border/50 pl-2">
                {archivedConversations.map((conv) => renderConversationRow(conv, true))}
              </div>
            </details>
          )}
        </div>
      </div>

      {/* 底部设置 */}
      <div className="shrink-0 border-t border-border/40 p-2.5">
        <button
          type="button"
          onClick={onSettings}
          className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-foreground/75 transition-colors hover:bg-surface-container hover:text-foreground"
        >
          <Settings size={14} className="text-muted-foreground" />
          <span>设置与诊断</span>
        </button>
      </div>
    </aside>
  )
}
