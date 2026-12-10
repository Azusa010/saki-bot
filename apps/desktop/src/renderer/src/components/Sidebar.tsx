import { Archive, ArchiveRestore, Database, Plus, Settings, X, Zap } from 'lucide-react'
import type { ConversationSummary, WorkspaceView } from '../../../shared/ipc-contract'
import { getTreeConnector } from '@renderer/lib/ascii-micro'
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
  if (!dir) return 'default-workspace'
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
  const currentWorkspaceName = dirDisplayName(currentWorkspace)
  const otherBookmarks = (workspace?.bookmarks ?? []).filter((dir) => dir !== currentWorkspace)
  const activeConversations = conversations.filter((conv) => !conv.archivedAt)
  const archivedConversations = conversations.filter((conv) => Boolean(conv.archivedAt))

  const renderConversationRow = (
    conv: ConversationSummary,
    idx: number,
    total: number,
    archived: boolean
  ): React.JSX.Element => {
    const active = activeView === 'chat' && selectedConversationId === conv.id
    return (
      <div
        key={conv.id}
        className={cn(
          'group flex w-full items-center gap-0.5 rounded-full pr-1 transition-colors',
          active
            ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground'
            : 'text-foreground/80 hover:bg-surface-high/70 hover:text-foreground'
        )}
      >
        <button
          type="button"
          onClick={() => onSelectConversation(conv.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full m3-state px-2.5 py-1.5 text-left"
        >
          <span
            aria-hidden="true"
            className="shrink-0 font-mono text-[10px] text-muted-foreground/60"
          >
            {getTreeConnector(idx, total)}
          </span>
          {active && running ? (
            <AsciiSpinner className="text-[11px] text-tonal-foreground" />
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                'w-3 shrink-0 text-center font-mono text-[10.5px]',
                active ? 'text-tonal-foreground' : 'text-muted-foreground'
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
                ? 'text-tonal-foreground/80 hover:bg-background/25 hover:text-tonal-foreground'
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
    <aside className="flex w-[272px] shrink-0 flex-col border-r border-border/50 bg-surface-low opacity-80 transition-opacity duration-300 hover:opacity-100 focus-within:opacity-100">
      {/* 顶部主动作：+ 新对话（M3 Extended FAB） */}
      <div className="shrink-0 p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex h-11 w-full items-center gap-2.5 rounded-2xl m3-squircle m3-state bg-tonal px-4 font-sans text-[13px] font-medium text-tonal-foreground shadow-[var(--elevation-1)] hover:shadow-[var(--elevation-2)] active:scale-[0.98]"
        >
          <Plus size={16} />
          <span>新对话</span>
          <kbd className="ml-auto rounded-full bg-background/50 px-2 py-0.5 font-mono text-[10px] font-normal text-tonal-foreground/80">
            ⌘N
          </kbd>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {/* 全局导航 */}
        <nav aria-label="主导航" className="flex flex-col gap-1 border-b border-border/50 pb-3">
          <button
            type="button"
            onClick={() => onSelectView('workflows')}
            className={cn(
              'flex h-9 items-center gap-2.5 rounded-full m3-state px-3.5 text-[13px]',
              activeView === 'workflows'
                ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground'
                : 'text-foreground/80 hover:bg-surface-high/70 hover:text-foreground'
            )}
          >
            <Zap
              size={14}
              className={
                activeView === 'workflows' ? 'text-tonal-foreground' : 'text-muted-foreground'
              }
            />
            <span>自动化</span>
          </button>

          <button
            type="button"
            onClick={onOpenIndex}
            className="flex h-9 items-center gap-2.5 rounded-full m3-state px-3.5 text-[13px] text-foreground/80 hover:bg-surface-high/70 hover:text-foreground"
          >
            <Database size={14} className="text-muted-foreground" />
            <span>技能与记忆</span>
            {indexedCount !== null && (
              <span className="ml-auto rounded-full bg-surface-container px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                {String(indexedCount).padStart(2, '0')}
              </span>
            )}
          </button>
        </nav>

        {/* PROJECTS 分组对话树 */}
        <div className="flex items-center justify-between px-2 pb-1.5 pt-3.5">
          <span className="font-mono text-[10px] tracking-[0.1em] text-muted-foreground">
            PROJECTS
          </span>
          {onChooseWorkspace && (
            <button
              type="button"
              title="选择或添加工作区项目"
              onClick={onChooseWorkspace}
              className="grid size-6 place-items-center rounded-full m3-state font-mono text-muted-foreground hover:bg-surface-high hover:text-foreground"
            >
              <Plus size={12} />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          {/* 当前工作区：默认展开对话线程 */}
          <details className="folio-details" open>
            <summary
              className="rounded-full px-2.5 py-1.5 font-mono text-[12px] font-medium text-foreground transition-colors hover:bg-surface-high/60"
              title={currentWorkspace || '当前工作区'}
            >
              <span className="truncate">{currentWorkspaceName}</span>
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                {activeConversations.length}
              </span>
            </summary>

            <div className="mt-1 flex flex-col gap-0.5 pl-1.5">
              {activeConversations.length === 0 ? (
                <div className="px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
                  └─ 暂无历史对话
                </div>
              ) : (
                activeConversations.map((conv, idx) =>
                  renderConversationRow(conv, idx, activeConversations.length, false)
                )
              )}
            </div>
          </details>

          {/* 其他书签工作区 */}
          {otherBookmarks.map((dir) => (
            <details key={dir} className="folio-details">
              <summary
                className="group rounded-full px-2.5 py-1.5 font-mono text-[12px] text-muted-foreground transition-colors hover:bg-surface-high/60 hover:text-foreground"
                title={dir}
              >
                <span className="min-w-0 flex-1 truncate">{dirDisplayName(dir)}</span>
                {onRemoveWorkspaceBookmark && (
                  <button
                    type="button"
                    title="删除书签"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      onRemoveWorkspaceBookmark(dir)
                    }}
                    className="rounded-full p-0.5 opacity-0 transition-opacity hover:bg-surface-highest hover:text-foreground group-hover:opacity-100"
                  >
                    <X size={11} />
                  </button>
                )}
              </summary>
              <div className="mt-1 pl-2">
                {onSwitchWorkspace && (
                  <button
                    type="button"
                    onClick={() => onSwitchWorkspace(dir)}
                    className="w-full rounded-full px-3 py-1.5 text-left font-mono text-[11px] text-gold hover:bg-surface-high/70"
                  >
                    └─ 切换到此工作区
                  </button>
                )}
              </div>
            </details>
          ))}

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
              <div className="mt-1 flex flex-col gap-0.5 pl-1.5">
                {archivedConversations.map((conv, idx) =>
                  renderConversationRow(conv, idx, archivedConversations.length, true)
                )}
              </div>
            </details>
          )}
        </div>
      </div>

      {/* 底部设置 */}
      <div className="shrink-0 border-t border-border/50 bg-surface-low p-3">
        <button
          type="button"
          onClick={onSettings}
          className="flex h-9 w-full items-center gap-2.5 rounded-full m3-state px-3.5 text-[13px] text-foreground/80 hover:bg-surface-high/70 hover:text-foreground"
        >
          <Settings size={14} className="text-muted-foreground" />
          <span>设置与诊断</span>
        </button>
      </div>
    </aside>
  )
}
