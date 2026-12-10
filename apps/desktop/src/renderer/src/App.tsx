import { useCallback, useRef, useState } from 'react'
import type { AgentEngineId } from '../../shared/agent-engines'
import type { BotView } from '../../shared/ipc-contract'
import { AppDialogs } from './components/AppDialogs'
import { ChatView } from './components/ChatView'
import { ErrorBoundary } from './components/ErrorBoundary'
import { InspectorPane } from './components/InspectorPane'
import { SettingsPage } from './components/SettingsPage'
import { Sidebar, type AppView } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { WorkflowCenter } from './components/WorkflowCenter'
import { useAgentStream } from './hooks/use-agent-stream'
import { useAppShortcuts } from './hooks/use-app-shortcuts'
import { useChatSession } from './hooks/use-chat-session'
import { useFeedback } from './hooks/use-feedback'
import { usePermissionGate } from './hooks/use-permission-gate'
import { useThemeSync } from './hooks/use-theme-sync'
import { useWorkspaceActions } from './hooks/use-workspace-actions'
import { type AsciiPlateKey } from './lib/ascii-plates'
import { useAppShellQueries } from './queries/use-app-queries'

function App(): React.JSX.Element {
  const { conversationCatalog, bots, agentProfile, workspace, indexedCount, invalidator } =
    useAppShellQueries()

  const { feedback, showFeedback } = useFeedback()
  const { effectiveTheme, toggleTheme } = useThemeSync()
  const { pendingPermission, handleDecide } = usePermissionGate(showFeedback)
  const stream = useAgentStream()
  const workspaceActions = useWorkspaceActions(invalidator.invalidateWorkspace, showFeedback)

  const conversations = conversationCatalog?.conversations ?? []
  const externalEngines = conversationCatalog?.externalEngines ?? []

  const [activeView, setActiveView] = useState<AppView>('chat')
  const [activeBotId, setActiveBotId] = useState<string | null>(null)
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null)
  const [newEngineId, setNewEngineId] = useState<AgentEngineId>('saki')
  const [indexOpen, setIndexOpen] = useState(false)
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [botDialogOpen, setBotDialogOpen] = useState(false)
  const [editingBot, setEditingBot] = useState<BotView | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [manualPlate, setManualPlate] = useState<AsciiPlateKey | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const defaultBot = bots.find((b) => b.isDefault) ?? bots[0] ?? null
  const activeBot = (activeBotId ? bots.find((b) => b.id === activeBotId) : null) ?? defaultBot

  const chat = useChatSession({
    selectedConversationId,
    setSelectedConversationId,
    activeBot,
    newEngineId,
    conversations,
    beginStream: stream.beginStream,
    endStream: stream.endStream,
    showFeedback,
    invalidateConversations: invalidator.invalidateConversations,
    invalidateKnowledgeCount: invalidator.invalidateKnowledgeCount
  })

  const openBotDialog = (bot: BotView | null): void => {
    setEditingBot(bot)
    setBotDialogOpen(true)
  }

  const handleSelectBot = (bot: BotView): void => {
    setActiveBotId(bot.id)
    setManualPlate(null)
    setActiveView('chat')
    setSelectedConversationId(bot.conversationId)
    stream.resetTyping()
    void chat.loadConversation(bot.conversationId)
  }

  const handleSelectConversation = (conversationId: string): void => {
    setActiveView('chat')
    setSelectedConversationId(conversationId)
    stream.resetTyping()
    void chat.loadConversation(conversationId)
  }

  const handleBotSaved = (savedBot: BotView): void => {
    void invalidator.invalidateBots()
    setActiveBotId(savedBot.id)
    setSelectedConversationId(savedBot.conversationId)
    stream.resetTyping()
    void chat.loadConversation(savedBot.conversationId)
    showFeedback(editingBot ? `已更新伴侣设定：${savedBot.name}` : `已创建伴侣：${savedBot.name}`)
  }

  const handleNewChat = useCallback((): void => {
    setActiveView('chat')
    setSelectedConversationId(null)
    setNewEngineId('saki')
    chat.clearMessages()
    stream.resetTyping()
    inputRef.current?.focus()
  }, [chat, stream])

  const handleCancelExternal = (taskId: string): void => {
    void window.personalAgent.cancelExternalTurn(taskId).catch(() => showFeedback('取消任务失败'))
  }

  const toggleInspector = useCallback((): void => setInspectorOpen((v) => !v), [])
  useAppShortcuts(toggleInspector, handleNewChat)

  const selected = conversations.find((c) => c.id === selectedConversationId) ?? null
  const engineId = selectedConversationId === null ? newEngineId : (selected?.engineId ?? 'saki')
  const activePlate = manualPlate ?? 'shanshui'
  const workspaceName = workspace?.current
    ? (workspace.current.split(/[\\/]/).filter(Boolean).pop() ?? workspace.current)
    : null
  const lastTaskId = [...chat.messages].reverse().find((m) => m.taskId !== null)?.taskId ?? null

  return (
    <ErrorBoundary>
      <div className="film-grain-overlay" aria-hidden="true" />
      <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
        <TitleBar
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
          inspectorOpen={inspectorOpen}
          onToggleInspector={toggleInspector}
          effectiveTheme={effectiveTheme}
          onToggleTheme={toggleTheme}
          workspaceName={workspaceName}
        />
        <div className="flex min-h-0 flex-1">
          {activeView !== 'settings' && !sidebarCollapsed && (
            <Sidebar
              conversations={conversations}
              selectedConversationId={selectedConversationId}
              running={chat.running}
              indexedCount={indexedCount}
              activeView={activeView}
              workspace={workspace}
              onSelectView={setActiveView}
              onSelectConversation={handleSelectConversation}
              onNewChat={handleNewChat}
              onOpenIndex={() => setIndexOpen(true)}
              onSettings={() => setActiveView('settings')}
              onSwitchWorkspace={workspaceActions.switchWorkspace}
              onChooseWorkspace={workspaceActions.chooseWorkspace}
              onRemoveWorkspaceBookmark={workspaceActions.removeBookmark}
            />
          )}
          {activeView === 'settings' ? (
            <SettingsPage
              onBack={() => setActiveView('chat')}
              onSaved={() => {
                void invalidator.invalidateAgentProfile()
                void invalidator.invalidateConversations()
              }}
            />
          ) : activeView === 'chat' ? (
            <ChatView
              activeBot={activeBot}
              bots={bots}
              selectedConversation={selected}
              chat={chat}
              stream={stream}
              feedback={feedback}
              agentName={activeBot ? activeBot.name : agentProfile?.name}
              pendingPermission={pendingPermission}
              activePlate={activePlate}
              engineId={engineId}
              externalEngines={externalEngines}
              externalEngineLabels={conversationCatalog?.externalEngineLabels}
              inputRef={inputRef}
              onEngineChange={selectedConversationId === null ? setNewEngineId : undefined}
              onSelectBot={handleSelectBot}
              onEditBot={(bot) => openBotDialog(bot)}
              onCreateBot={() => openBotDialog(null)}
              onCancelExternal={handleCancelExternal}
              onOpenIndex={() => setIndexOpen(true)}
              onOpenDiagnostics={() => setDiagnosticsOpen(true)}
              onMoreActions={() => showFeedback('更多会话操作暂未实现。')}
              onDecidePermission={handleDecide}
            />
          ) : (
            <WorkflowCenter onCompleted={() => void invalidator.invalidateKnowledgeCount()} />
          )}
          <InspectorPane
            open={inspectorOpen}
            plate={activePlate}
            activeBot={activeBot}
            workspace={workspace}
            messages={chat.messages}
            streamState={stream.streamState}
            onSelectPlate={setManualPlate}
          />
        </div>
        <AppDialogs
          indexOpen={indexOpen}
          onIndexOpenChange={(open) => {
            setIndexOpen(open)
            if (!open) void invalidator.invalidateKnowledgeCount()
          }}
          diagnosticsOpen={diagnosticsOpen}
          onDiagnosticsOpenChange={setDiagnosticsOpen}
          lastTaskId={lastTaskId}
          botDialogOpen={botDialogOpen}
          onBotDialogOpenChange={setBotDialogOpen}
          editingBot={editingBot}
          onBotSaved={handleBotSaved}
        />
      </div>
    </ErrorBoundary>
  )
}

export default App
