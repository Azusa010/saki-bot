import { WelcomeView } from './components/WelcomeView'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Ellipsis, Plus, Share2 } from 'lucide-react'
import type {
  MessageView,
  PermissionDecision,
  PermissionRecord,
  PermissionRespondResult,
  SendMessageIpcResult,
  BotView,
  WorkspaceView
} from '../../shared/ipc-contract'
import type { EffectiveTheme } from '../../shared/theme'
import { isExternalAgentId, type AgentEngineId } from '../../shared/agent-engines'
import { BotDialog } from './components/BotDialog'
import { Composer } from './components/Composer'
import { DiagnosticsDialog } from './components/DiagnosticsDialog'
import { ErrorBoundary } from './components/ErrorBoundary'
import { IndexDialog } from './components/IndexDialog'
import { InspectorPane } from './components/InspectorPane'
import { MessageStream } from './components/MessageStream'
import { PermissionCard } from './components/PermissionCard'
import { SettingsPage } from './components/SettingsPage'
import { Sidebar, type AppView } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { WorkflowCenter } from './components/WorkflowCenter'
import { type AsciiPlateKey } from './lib/ascii-plates'
import { getTreeConnector } from './lib/ascii-micro'
import {
  applyStreamNotice,
  applyThinkingTraceNotice,
  createInitialStreamState,
  type LiveStreamState,
  type TaskThinkingTrace,
  type ThinkingSegment,
  timelineToMarkdown
} from './view-model'
import { applyThemeToRoot } from './lib/theme'
import { cn } from './lib/utils'
import { useQuery, useQueryClient } from '@tanstack/react-query'

function App(): React.JSX.Element {
  const queryClient = useQueryClient()

  const { data: conversationCatalog } = useQuery({
    queryKey: ['conversations'],
    queryFn: async () => {
      const result = await window.personalAgent.listConversations()
      return result.ok ? result : null
    }
  })
  const conversations = conversationCatalog?.conversations ?? []
  const externalEngines = conversationCatalog?.externalEngines ?? []

  const { data: bots = [] } = useQuery({
    queryKey: ['bots'],
    queryFn: async () => {
      const result = await window.personalAgent.listBots()
      return result.ok ? result.bots : []
    }
  })

  const { data: agentProfile } = useQuery({
    queryKey: ['agentProfile'],
    queryFn: async () => {
      const result = await window.personalAgent.getAgentProfile()
      return result.ok ? result.profile : null
    }
  })

  const [activeView, setActiveView] = useState<AppView>('chat')
  const [activeBotId, setActiveBotId] = useState<string | null>(null)
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<MessageView[]>([])
  const [messagesError, setMessagesError] = useState<string | null>(null)
  const [pendingText, setPendingText] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [newEngineId, setNewEngineId] = useState<AgentEngineId>('saki')
  const [runningExternal, setRunningExternal] = useState(false)
  const [streamState, setStreamState] = useState<LiveStreamState | null>(null)
  const [indexedCount, setIndexedCount] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [workspace, setWorkspace] = useState<WorkspaceView | null>(null)
  const [indexOpen, setIndexOpen] = useState(false)
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [botDialogOpen, setBotDialogOpen] = useState(false)
  const [editingBot, setEditingBot] = useState<BotView | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false)
  const [manualPlate, setManualPlate] = useState<AsciiPlateKey | null>(null)
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  )

  const [pendingPermission, setPendingPermission] = useState<PermissionRecord | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const feedbackTimer = useRef<number | null>(null)

  const defaultBot = bots.find((b) => b.isDefault) ?? bots[0] ?? null
  const activeBot = (activeBotId ? bots.find((b) => b.id === activeBotId) : null) ?? defaultBot

  const showFeedback = (text: string): void => {
    setFeedback(text)
    if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current)
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), 2600)
  }

  const loadConversation = useCallback(async (conversationId: string): Promise<void> => {
    setMessagesError(null)
    try {
      const result = await window.personalAgent.getConversation(conversationId)
      if (result.ok) setMessages(result.messages)
      else {
        setMessages([])
        setMessagesError(`[${result.code}] ${result.message}`)
      }
    } catch (err) {
      setMessages([])
      setMessagesError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  // 初始挂载时自动附着到默认智能体伴侣的常驻会话
  const initialBotAttached = useRef(false)
  useEffect(() => {
    if (!initialBotAttached.current && activeBot?.conversationId) {
      initialBotAttached.current = true
      setSelectedConversationId(activeBot.conversationId)
      void loadConversation(activeBot.conversationId)
    }
  }, [activeBot?.conversationId, loadConversation])

  const loadIndexedCount = useCallback(async (): Promise<void> => {
    try {
      const result = await window.personalAgent.knowledgeList()
      if (result.ok) setIndexedCount(result.documents.length)
    } catch (err) {
      console.error('[renderer] 读索引数量失败', err)
    }
  }, [])

  const loadWorkspace = useCallback(async (): Promise<void> => {
    try {
      setWorkspace(await window.personalAgent.getWorkspace())
    } catch (err) {
      console.error('[renderer] 读工作区失败', err)
    }
  }, [])

  const applyWorkspaceResult = useCallback(
    (label: string, result: { ok: boolean; message?: string; changed?: boolean }): void => {
      if (result.ok) {
        void loadWorkspace()
        if (result.changed !== false) showFeedback(`${label}完成。`)
      } else {
        showFeedback(result.message ?? `${label}失败。`)
      }
    },
    [loadWorkspace, showFeedback]
  )

  useEffect(() => {
    const unsubscribe = window.personalAgent.onPermissionNotice((notice) => {
      if (notice.kind === 'requested') {
        setPendingPermission(notice.permission)
        return
      }
      setPendingPermission((current) =>
        current !== null && current.id === notice.permissionId ? null : current
      )
    })
    return unsubscribe
  }, [])

  const [thinkingByTaskId, setThinkingByTaskId] = useState<Record<string, string>>({})
  const [thinkingTraceByTaskId, setThinkingTraceByTaskId] = useState<
    Record<string, TaskThinkingTrace>
  >({})
  const thinkingSegmentsByTaskId = useMemo(() => {
    const out: Record<string, ThinkingSegment[]> = {}
    for (const [taskId, trace] of Object.entries(thinkingTraceByTaskId)) {
      out[taskId] = trace.segments
    }
    return out
  }, [thinkingTraceByTaskId])
  // 打字机归属：最近一次吐过正文增量的任务。发送/切换会话时清位，
  // 任务完成后不清——正式消息要接续同一条打字曲线，换场不蹦字。
  const [typingTaskId, setTypingTaskId] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = window.personalAgent.onAgentStream((notice) => {
      setStreamState((current) => applyStreamNotice(current, notice))
      setThinkingTraceByTaskId((prev) => applyThinkingTraceNotice(prev, notice))
      if (notice.kind === 'thinking') {
        setThinkingByTaskId((prev) => ({
          ...prev,
          [notice.taskId]: (prev[notice.taskId] ?? '') + notice.delta
        }))
      } else if (notice.kind === 'reply') {
        setTypingTaskId((current) => current ?? notice.taskId)
      }
    })
    return unsubscribe
  }, [])

  // 工作区视图首载
  useEffect(() => {
    let cancelled = false
    void window.personalAgent
      .getWorkspace()
      .then((view) => {
        if (!cancelled) setWorkspace(view)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // 主题的唯一驱动方是主进程：用户切换与「跟随系统」时的 OS 变化都从这里下发。
  // renderer 只负责把 effective 值落到 <html>，不自己算、也不自己存。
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

  const handleDecide = async (decision: PermissionDecision): Promise<void> => {
    const target = pendingPermission
    if (target === null) return
    let result: PermissionRespondResult
    try {
      result = await window.personalAgent.respondPermission(target.id, decision)
    } catch (err) {
      showFeedback(`批准提交失败：${err instanceof Error ? err.message : String(err)}`)
      return
    }
    if (!result.ok) {
      showFeedback(`[${result.code}] ${result.message}`)
      return
    }
    setPendingPermission(null)
    showFeedback(
      (decision === 'approved' ? '已批准' : '已拒绝') +
        (result.repeated
          ? '（这条早就有同样的结论，本次点击没产生新副作用）'
          : ` ${target.capability}`)
    )
  }

  const handleSelectBot = (bot: BotView): void => {
    setActiveBotId(bot.id)
    setManualPlate(null)
    setPersonaMenuOpen(false)
    setActiveView('chat')
    setSelectedConversationId(bot.conversationId)
    setTypingTaskId(null)
    void loadConversation(bot.conversationId)
  }

  const handleSelectConversation = (conversationId: string): void => {
    setActiveView('chat')
    setSelectedConversationId(conversationId)
    setTypingTaskId(null)
    void loadConversation(conversationId)
  }

  const handleToggleTheme = (): void => {
    const next = effectiveTheme === 'dark' ? 'light' : 'dark'
    void window.personalAgent.setAppearance({ preference: next }).then((res) => {
      if (res.ok) {
        applyThemeToRoot(document.documentElement, res.appearance.effective)
        setEffectiveTheme(res.appearance.effective)
      }
    })
  }

  const handleCreateBot = (): void => {
    setEditingBot(null)
    setBotDialogOpen(true)
  }

  const handleEditBot = (bot: BotView): void => {
    setEditingBot(bot)
    setBotDialogOpen(true)
  }

  const handleBotSaved = (savedBot: BotView): void => {
    void queryClient.invalidateQueries({ queryKey: ['bots'] })
    setActiveBotId(savedBot.id)
    setSelectedConversationId(savedBot.conversationId)
    setTypingTaskId(null)
    void loadConversation(savedBot.conversationId)
    showFeedback(editingBot ? `已更新伴侣设定：${savedBot.name}` : `已创建伴侣：${savedBot.name}`)
  }

  const handleNewChat = (): void => {
    setActiveView('chat')
    setSelectedConversationId(null)
    setNewEngineId('saki')
    setMessages([])
    setMessagesError(null)
    setTypingTaskId(null)
    inputRef.current?.focus()
  }

  const handleSend = async (text: string): Promise<void> => {
    setRunning(true)
    const engine =
      selectedConversationId === null
        ? newEngineId
        : conversations.find((conversation) => conversation.id === selectedConversationId)?.engineId
    setRunningExternal(isExternalAgentId(engine))
    setPendingText(text)
    setTypingTaskId(null)
    setStreamState(createInitialStreamState())
    let result: SendMessageIpcResult
    try {
      result = await window.personalAgent.sendMessage({
        conversationId: selectedConversationId,
        text,
        botId: activeBot?.id ?? null,
        ...(selectedConversationId === null ? { engineId: newEngineId } : {})
      })
    } catch (err) {
      // 正常不会进这里：sendMessage 的契约是永不抛。真抛了说明 preload / IPC 层坏了。
      result = {
        ok: false,
        code: 'RUNTIME_CRASHED',
        message: err instanceof Error ? err.message : String(err),
        conversationId: selectedConversationId ?? ''
      }
    }
    void queryClient.invalidateQueries({ queryKey: ['conversations'] })
    setSelectedConversationId(result.conversationId || selectedConversationId)
    // 先读回会话（正式消息进场）再撤流式块：换场零空窗，打字曲线接续不蹦字
    if (result.conversationId !== '') await loadConversation(result.conversationId)
    if (!result.ok) setMessagesError(result.message)
    setRunning(false)
    setRunningExternal(false)
    setPendingText(null)
    setStreamState(null)
    void loadIndexedCount()
  }

  const handleScan = async (): Promise<void> => {
    showFeedback('正在扫描工作区里的 PDF…')
    try {
      const result = await window.personalAgent.listPdfs('workspace')
      if (result.ok) {
        showFeedback(`扫描完成，共索引 ${result.entries.length} 份 PDF。`)
        void loadIndexedCount()
      } else {
        showFeedback(`扫描失败（${result.code}）：${result.message}`)
      }
    } catch (err) {
      showFeedback(`扫描失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const handleExport = async (): Promise<void> => {
    const lastTimeline = [...messages].reverse().find((m) => m.timeline !== null)?.timeline ?? null
    if (lastTimeline === null) {
      showFeedback('当前没有可导出的任务。')
      return
    }
    try {
      await navigator.clipboard.writeText(timelineToMarkdown(lastTimeline))
      showFeedback('已复制为 Markdown，可粘贴保存。')
    } catch {
      showFeedback('复制失败：剪贴板不可用。')
    }
  }

  const selected = conversations.find((c) => c.id === selectedConversationId) ?? null
  const cancellableTaskId = runningExternal ? streamState?.taskId : null
  const composerEngineProps = {
    engineId: selectedConversationId === null ? newEngineId : (selected?.engineId ?? 'saki'),
    externalEngines,
    externalEngineLabels: conversationCatalog?.externalEngineLabels,
    onEngineChange: selectedConversationId === null ? setNewEngineId : undefined,
    onCancel: cancellableTaskId
      ? () =>
          void window.personalAgent
            .cancelExternalTurn(cancellableTaskId)
            .catch(() => showFeedback('取消任务失败'))
      : undefined
  }
  const activePlate = manualPlate ?? 'shanshui'
  const workspaceName = workspace?.current
    ? (workspace.current.split(/[\\/]/).filter(Boolean).pop() ?? workspace.current)
    : null

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'i') {
        event.preventDefault()
        setInspectorOpen((v) => !v)
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        handleNewChat()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // 新对话：消息轨道空着时，hero 与输入区合成一列居中，而不是 hero 浮在中间、输入框吊在底部
  const showWelcome =
    messages.length === 0 && !pendingText && messagesError === null && pendingPermission === null
  // 诊断面板与导出都跟着「最近一次执行」走：一段会话可能有多轮任务。
  const lastTaskId = [...messages].reverse().find((m) => m.taskId !== null)?.taskId ?? null

  return (
    <ErrorBoundary>
      <div className="film-grain-overlay" aria-hidden="true" />
      <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
        <TitleBar
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          effectiveTheme={effectiveTheme}
          onToggleTheme={handleToggleTheme}
          workspaceName={workspaceName}
        />
        <div className="flex min-h-0 flex-1">
          {activeView !== 'settings' && !sidebarCollapsed && (
            <Sidebar
              conversations={conversations}
              selectedConversationId={selectedConversationId}
              running={running}
              indexedCount={indexedCount}
              activeView={activeView}
              workspace={workspace}
              onSelectView={setActiveView}
              onSelectConversation={handleSelectConversation}
              onNewChat={handleNewChat}
              onOpenIndex={() => setIndexOpen(true)}
              onSettings={() => setActiveView('settings')}
              onSwitchWorkspace={(dir) => {
                void window.personalAgent
                  .switchWorkspace(dir)
                  .then((r) => applyWorkspaceResult('切换工作区', r))
              }}
              onChooseWorkspace={() => {
                void window.personalAgent
                  .chooseWorkspace()
                  .then((r) => applyWorkspaceResult('切换工作区', r))
              }}
              onRemoveWorkspaceBookmark={(dir) => {
                void window.personalAgent
                  .removeWorkspaceBookmark(dir)
                  .then((r) => applyWorkspaceResult('删除书签', r))
              }}
            />
          )}

          {activeView === 'settings' ? (
            <SettingsPage
              onBack={() => setActiveView('chat')}
              onSaved={() => {
                void queryClient.invalidateQueries({ queryKey: ['agentProfile'] })
                void queryClient.invalidateQueries({ queryKey: ['conversations'] })
              }}
            />
          ) : activeView === 'chat' ? (
            <section className="relative flex min-w-0 flex-1 flex-col">
              <header
                className={cn(
                  'flex h-12 shrink-0 items-center justify-between px-5 transition-colors duration-300',
                  showWelcome
                    ? 'border-b border-transparent bg-transparent'
                    : 'border-b border-border/50 bg-background/85 backdrop-blur-sm'
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {activeBot && (
                    <div className="relative">
                      <button
                        type="button"
                        title="切换或编辑智能体伴侣"
                        onClick={() => setPersonaMenuOpen((v) => !v)}
                        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full m3-state bg-tonal px-3 font-mono text-[11.5px] font-medium text-tonal-foreground shadow-xs"
                      >
                        <span className="leading-none">{activeBot.avatar || '◈'}</span>
                        <span className="max-w-[132px] truncate font-medium">{activeBot.name}</span>
                        <ChevronDown size={12} />
                      </button>

                      {personaMenuOpen && (
                        <>
                          <button
                            type="button"
                            aria-label="关闭角色菜单"
                            className="fixed inset-0 z-40 cursor-default"
                            onClick={() => setPersonaMenuOpen(false)}
                          />
                          <div className="absolute left-0 top-10 z-50 w-[248px] rounded-2xl m3-squircle border border-border/60 bg-surface-high p-2 shadow-[var(--elevation-3)]">
                            <div className="px-3 pb-1.5 pt-0.5 font-mono text-[10px] tracking-[0.08em] text-muted-foreground">
                              :: COMPANIONS
                            </div>
                            {bots.map((bot, idx) => {
                              const isCurrent = bot.id === activeBot.id
                              return (
                                <button
                                  key={bot.id}
                                  type="button"
                                  onClick={() => handleSelectBot(bot)}
                                  className={`flex w-full items-center gap-2 rounded-xl m3-state px-3 py-2 text-left text-[12.5px] ${
                                    isCurrent
                                      ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground'
                                      : 'text-foreground hover:bg-surface-highest/70'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="font-mono text-[10px] text-muted-foreground/60"
                                  >
                                    {getTreeConnector(idx, bots.length)}
                                  </span>
                                  <span>{bot.avatar || '◈'}</span>
                                  <span className="min-w-0 flex-1 truncate">{bot.name}</span>
                                </button>
                              )
                            })}
                            <div className="my-1.5 border-t border-border/60" />
                            <button
                              type="button"
                              onClick={() => {
                                setPersonaMenuOpen(false)
                                handleEditBot(activeBot)
                              }}
                              className="flex w-full items-center justify-between rounded-xl m3-state px-3 py-1.5 font-mono text-[11px] text-muted-foreground hover:bg-surface-highest/70 hover:text-foreground"
                            >
                              <span>编辑当前伴侣设定</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPersonaMenuOpen(false)
                                handleCreateBot()
                              }}
                              className="flex w-full items-center gap-1.5 rounded-xl m3-state px-3 py-1.5 font-mono text-[11px] text-gold hover:bg-surface-highest/70"
                            >
                              <Plus size={11} />
                              <span>新建伴侣角色</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  <span className="font-mono text-muted-foreground">/</span>
                  <span className="truncate font-serif text-[14.5px] font-medium text-foreground">
                    {selected === null
                      ? messages.length === 0
                        ? '新对话'
                        : activeBot?.name || '会话'
                      : selected.title}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="导出本轮记录"
                    title="复制本轮记录为 Markdown"
                    onClick={() => void handleExport()}
                    className="grid size-9 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-high hover:text-foreground"
                  >
                    <Share2 size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="更多操作"
                    onClick={() => showFeedback('更多会话操作暂未实现。')}
                    className="grid size-9 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-high hover:text-foreground"
                  >
                    <Ellipsis size={16} />
                  </button>
                </div>
              </header>

              <div className="relative flex min-h-0 flex-1 flex-col">
                <MessageStream
                  messages={messages}
                  pendingText={pendingText}
                  messagesError={messagesError}
                  feedback={feedback}
                  streamState={streamState}
                  agentName={activeBot ? activeBot.name : agentProfile?.name}
                  thinkingByTaskId={thinkingByTaskId}
                  thinkingSegmentsByTaskId={thinkingSegmentsByTaskId}
                  typingTaskId={typingTaskId}
                />

                <div
                  aria-hidden={!showWelcome}
                  className={cn(
                    'absolute inset-0 z-20 flex flex-col bg-background transition-all duration-300 ease-out',
                    showWelcome
                      ? 'translate-y-0 opacity-100'
                      : 'pointer-events-none -translate-y-3 opacity-0'
                  )}
                >
                  <WelcomeView
                    activeBot={activeBot}
                    plate={activePlate}
                    animated={showWelcome}
                    onAction={(text) => void handleSend(text)}
                    onEditBot={handleEditBot}
                    composer={
                      showWelcome ? (
                        <Composer
                          {...composerEngineProps}
                          variant="inline"
                          running={running}
                          inputRef={inputRef}
                          activeBot={activeBot}
                          onSend={(text) => void handleSend(text)}
                          onScan={() => void handleScan()}
                          onOpenIndex={() => setIndexOpen(true)}
                          onOpenDiagnostics={() => setDiagnosticsOpen(true)}
                          onExport={() => void handleExport()}
                        />
                      ) : undefined
                    }
                  />
                  {showWelcome && feedback !== null && (
                    <p className="pb-3 text-center text-[12px] text-muted-foreground">{feedback}</p>
                  )}
                </div>
              </div>

              {/* 审批：自输入区上拉的非模态面板，对话仍可读可滚动 */}
              {pendingPermission !== null && (
                <PermissionCard
                  key={pendingPermission.id}
                  permission={pendingPermission}
                  onDecide={handleDecide}
                />
              )}

              {!showWelcome && (
                <Composer
                  {...composerEngineProps}
                  running={running}
                  inputRef={inputRef}
                  activeBot={activeBot}
                  onSend={(text) => void handleSend(text)}
                  onScan={() => void handleScan()}
                  onOpenIndex={() => setIndexOpen(true)}
                  onOpenDiagnostics={() => setDiagnosticsOpen(true)}
                  onExport={() => void handleExport()}
                />
              )}
            </section>
          ) : (
            <WorkflowCenter onCompleted={() => void loadIndexedCount()} />
          )}

          <InspectorPane
            open={inspectorOpen}
            plate={activePlate}
            activeBot={activeBot}
            workspace={workspace}
            messages={messages}
            streamState={streamState}
            onSelectPlate={setManualPlate}
          />
        </div>

        <IndexDialog
          open={indexOpen}
          onOpenChange={(open) => {
            setIndexOpen(open)
            if (!open) void loadIndexedCount()
          }}
        />
        <DiagnosticsDialog
          open={diagnosticsOpen}
          onOpenChange={setDiagnosticsOpen}
          taskId={lastTaskId}
        />
        <BotDialog
          open={botDialogOpen}
          onOpenChange={setBotDialogOpen}
          bot={editingBot}
          onSaved={handleBotSaved}
        />
      </div>
    </ErrorBoundary>
  )
}

export default App
