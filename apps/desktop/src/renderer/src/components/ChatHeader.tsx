import { useState } from 'react'
import { Archive, ArchiveRestore, ChevronDown, Ellipsis, Plus, Share2 } from 'lucide-react'
import type { BotView, ConversationSummary } from '../../../shared/ipc-contract'
import { getTreeConnector } from '../lib/ascii-micro'
import { cn } from '../lib/utils'

export interface ChatHeaderProps {
  showWelcome: boolean
  activeBot: BotView | null
  bots: BotView[]
  selected: ConversationSummary | null
  hasMessages: boolean
  onSelectBot: (bot: BotView) => void
  onEditBot: (bot: BotView) => void
  onCreateBot: () => void
  onExport: () => void
  onArchiveConversation: (conversationId: string, archived: boolean) => void
  onFeedback: (text: string) => void
}

/** 对话视图顶栏：伴侣角色切换、会话标题/归档状态徽标、导出与会话操作菜单。 */
export function ChatHeader({
  showWelcome,
  activeBot,
  bots,
  selected,
  hasMessages,
  onSelectBot,
  onEditBot,
  onCreateBot,
  onExport,
  onArchiveConversation,
  onFeedback
}: ChatHeaderProps): React.JSX.Element {
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false)
  const [conversationMenuOpen, setConversationMenuOpen] = useState(false)

  return (
    <header
      className={cn(
        'flex h-11 shrink-0 items-center justify-between px-4 transition-colors duration-200',
        showWelcome
          ? 'border-b border-transparent bg-transparent'
          : 'border-b border-border/50 bg-background/90 backdrop-blur-sm'
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {activeBot && (
          <div className="relative">
            <button
              type="button"
              title="切换或编辑智能体伴侣"
              onClick={() => setPersonaMenuOpen((v) => !v)}
              className="flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-foreground/85 transition-colors hover:bg-surface-container hover:text-foreground"
            >
              <span className="font-mono text-[11px] leading-none text-muted-foreground">◈</span>
              <span className="max-w-[132px] truncate">{activeBot.name}</span>
              <ChevronDown size={12} className="text-muted-foreground/70" />
            </button>

            {personaMenuOpen && (
              <>
                <button
                  type="button"
                  aria-label="关闭角色菜单"
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setPersonaMenuOpen(false)}
                />
                <div className="absolute left-0 top-9 z-50 w-[236px] rounded-xl border border-border/80 bg-popover p-1.5 shadow-[var(--elevation-3)]">
                  <div className="px-2.5 pb-1 pt-1 text-[11px] font-medium text-muted-foreground">
                    伴侣角色
                  </div>
                  {bots.map((bot, idx) => {
                    const isCurrent = bot.id === activeBot.id
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        onClick={() => {
                          setPersonaMenuOpen(false)
                          onSelectBot(bot)
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                          isCurrent
                            ? 'bg-surface-high font-medium text-foreground'
                            : 'text-foreground/85 hover:bg-surface-container'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="font-mono text-[10px] text-ink-faint/60"
                        >
                          {getTreeConnector(idx, bots.length)}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">◈</span>
                        <span className="min-w-0 flex-1 truncate">{bot.name}</span>
                      </button>
                    )
                  })}
                  <div className="my-1 border-t border-border/60" />
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaMenuOpen(false)
                      onEditBot(activeBot)
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
                  >
                    <span>编辑当前伴侣设定</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPersonaMenuOpen(false)
                      onCreateBot()
                    }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] text-foreground transition-colors hover:bg-surface-container"
                  >
                    <Plus size={12} />
                    <span>新建伴侣角色</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        <span className={cn('text-muted-foreground/40', showWelcome && 'sr-only')}>/</span>
        <span
          className={cn(
            'truncate font-sans text-[13px] font-medium text-foreground/90',
            showWelcome && 'sr-only'
          )}
        >
          {selected?.title ?? (hasMessages ? activeBot?.name || '会话' : '新对话')}
        </span>
        {selected?.archivedAt && (
          <span className="shrink-0 rounded-full bg-surface-container px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
            已归档
          </span>
        )}
      </div>
      <div
        className={cn(
          'flex shrink-0 items-center gap-0.5 transition-opacity',
          showWelcome && 'invisible'
        )}
      >
        <button
          type="button"
          aria-label="导出本轮记录"
          title="复制本轮记录为 Markdown"
          onClick={onExport}
          className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground"
        >
          <Share2 size={14} />
        </button>
        <div className="relative">
          <button
            type="button"
            aria-label="更多操作"
            disabled={selected === null}
            title={selected === null ? '当前为新对话，暂无更多操作' : '更多会话操作'}
            onClick={() => {
              if (selected === null) {
                onFeedback('当前为新对话，暂无更多操作。')
                return
              }
              setConversationMenuOpen((v) => !v)
            }}
            className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface-container hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Ellipsis size={15} />
          </button>
          {conversationMenuOpen && selected !== null && (
            <>
              <button
                type="button"
                aria-label="关闭会话操作菜单"
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setConversationMenuOpen(false)}
              />
              <div className="absolute right-0 top-10 z-50 w-44 rounded-2xl m3-squircle border border-border/60 bg-surface-high p-1.5 shadow-[var(--elevation-3)]">
                <button
                  type="button"
                  onClick={() => {
                    setConversationMenuOpen(false)
                    onArchiveConversation(selected.id, !selected.archivedAt)
                  }}
                  className="flex w-full items-center gap-2 rounded-xl m3-state px-3 py-2 text-left text-[12.5px] text-foreground hover:bg-surface-highest/70"
                >
                  {selected.archivedAt ? (
                    <ArchiveRestore size={14} className="text-muted-foreground" />
                  ) : (
                    <Archive size={14} className="text-muted-foreground" />
                  )}
                  <span>{selected.archivedAt ? '取消归档' : '归档对话'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
