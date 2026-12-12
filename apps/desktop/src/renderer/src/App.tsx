import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isExternalAgentId, type AgentEngineId } from '../../shared/agent-engines'
import type {
  BotView,
  MessageView,
  PermissionDecision,
  PermissionRecord,
  PermissionRespondResult,
  SendMessageIpcResult,
  WorkspaceView
} from '../../shared/ipc-contract'
import type { EffectiveTheme } from '../../shared/theme'
import { BotDialog } from './components/BotDialog'
import { ChatHeader } from './components/ChatHeader'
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
import { WelcomeView } from './components/WelcomeView'
import { WorkflowCenter } from './components/WorkflowCenter'
import { useAgentStream } from './hooks/use-agent-stream'
import { type AsciiPlateKey } from './lib/ascii-plates'
import { applyThemeToRoot } from './lib/theme'
import { cn } from './lib/utils'
import { timelineToMarkdown } from './view-model'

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
  const [indexedCount, setIndexedCount] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [workspace, setWorkspace] = useState<WorkspaceView | null>(null)
  const [indexOpen, setIndexOpen] = useState(false)
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [botDialogOpen, setBotDialogOpen] = useState(false)
  const [editingBot, setEditingBot] = useState<BotView | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [manualPlate, setManualPlate] = useState<AsciiPlateKey | null>(null)
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  )

  const [pendingPermission, setPendingPermission] = useState<PermissionRecord | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const feedbackTimer = useRef<number | null>(null)

  const {
    streamState,
    thinkingByTaskId,
    thinkingSegmentsByTaskId,
    typingTaskId,
    beginStreamTurn,
    finishStreamTurn,
    clearTypingTask
  } = useAgentStream()

  const defaultBot = bots.find((b) => b.isDefault) ?? bots[0] ?? null
  const activeBot = (activeBotId ? bots.find((b) => b.id === activeBotId) : null) ?? defaultBot

  const showFeedback = useCallback((text: string): void => {
    setFeedback(text)
    if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current)
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), 2600)
  }, [])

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
    setActiveView('chat')
    setSelectedConversationId(bot.conversationId)
    clearTypingTask()
    void loadConversation(bot.conversationId)
  }

  const handleSelectConversation = (conversationId: string): void => {
    setActiveView('chat')
    setSelectedConversationId(conversationId)
    clearTypingTask()
    void loadConversation(conversationId)
  }

  const handleArchiveConversation = async (
    conversationId: string,
    archived: boolean
  ): Promise<void> => {
    try {
      const res = await window.personalAgent.setConversationArchived({ conversationId, archived })
      if (!res.ok) {
        showFeedback(`[${res.code}] ${res.message}`)
        return
      }
      void queryClient.invalidateQueries({ queryKey: ['conversations'] })
      if (archived && selectedConversationId === conversationId && !running) {
        setSelectedConversationId(null)
        setMessages([])
        setMessagesError(null)
        clearTypingTask()
      }
      showFeedback(
        archived ? `已归档对话：${res.conversation.title}` : `已取消归档：${res.conversation.title}`
      )
    } catch (err) {
      showFeedback(`归档操作失败：${err instanceof Error ? err.message : String(err)}`)
    }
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
    clearTypingTask()
    void loadConversation(savedBot.conversationId)
    showFeedback(editingBot ? `已更新伴侣设定：${savedBot.name}` : `已创建伴侣：${savedBot.name}`)
  }

  const handleNewChat = useCallback((): void => {
    setActiveView('chat')
    setSelectedConversationId(null)
    setNewEngineId('saki')
    setMessages([])
    setMessagesError(null)
    clearTypingTask()
    inputRef.current?.focus()
  }, [clearTypingTask])

  const handleSend = async (text: string): Promise<void> => {
    setRunning(true)
    const engine =
      selectedConversationId === null
        ? newEngineId
        : conversations.find((conversation) => conversation.id === selectedConversationId)?.engineId
    setRunningExternal(isExternalAgentId(engine))
    setPendingText(text)
    beginStreamTurn()
    let result: SendMessageIpcResult
    try {
      result = await window.personalAgent.sendMessage({
        conversationId: selectedConversationId,
        text,
        botId: activeBot?.id ?? null,
        ...(selectedConversationId === null ? { engineId: newEngineId } : {})
      })
    } catch (err) {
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
    finishStreamTurn()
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
  }, [handleNewChat])

  // 新对话：消息轨道空着时，hero 与输入区合成一列居中
  const showWelcome =
    messages.length === 0 && !pendingText && messagesError === null && pendingPermission === null
  const lastTaskId = [...messages].reverse().find((m) => m.taskId !== null)?.taskId ?? null

  return (
    <ErrorBoundary>
      <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
        <TitleBar
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          effectiveTheme={effectiveTheme}
          onToggleTheme={handleToggleTheme}
          workspaceName={workspaceName}
          workspace={workspace}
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
              onArchiveConversation={(id, archived) => void handleArchiveConversation(id, archived)}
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
              <ChatHeader
                showWelcome={showWelcome}
                activeBot={activeBot}
                bots={bots}
                selected={selected}
                hasMessages={messages.length > 0}
                onSelectBot={handleSelectBot}
                onEditBot={handleEditBot}
                onCreateBot={handleCreateBot}
                onExport={() => void handleExport()}
                onArchiveConversation={(id, archived) =>
                  void handleArchiveConversation(id, archived)
                }
                onFeedback={showFeedback}
              />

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
