import type { RefObject } from 'react'
import type { AgentEngineId, ExternalAgentId } from '../../../shared/agent-engines'
import type {
  BotView,
  ConversationSummary,
  PermissionDecision,
  PermissionRecord
} from '../../../shared/ipc-contract'
import type { UseAgentStreamResult } from '../hooks/use-agent-stream'
import type { UseChatSessionResult } from '../hooks/use-chat-session'
import { type AsciiPlateKey } from '../lib/ascii-plates'
import { cn } from '../lib/utils'
import { ChatHeader } from './ChatHeader'
import { Composer } from './Composer'
import { MessageStream } from './MessageStream'
import { PermissionCard } from './PermissionCard'
import { WelcomeView } from './WelcomeView'

export interface ChatViewProps {
  activeBot: BotView | null
  bots: BotView[]
  selectedConversation: ConversationSummary | null
  chat: UseChatSessionResult
  stream: UseAgentStreamResult
  feedback: string | null
  agentName?: string
  pendingPermission: PermissionRecord | null
  activePlate: AsciiPlateKey
  engineId: AgentEngineId
  externalEngines: ExternalAgentId[]
  externalEngineLabels?: Partial<Record<ExternalAgentId, string>>
  inputRef: RefObject<HTMLTextAreaElement | null>
  onEngineChange?: (engine: AgentEngineId) => void
  onSelectBot: (bot: BotView) => void
  onEditBot: (bot: BotView) => void
  onCreateBot: () => void
  onCancelExternal: (taskId: string) => void
  onOpenIndex: () => void
  onOpenDiagnostics: () => void
  onMoreActions: () => void
  onDecidePermission: (decision: PermissionDecision) => Promise<void>
}

export function ChatView({
  activeBot,
  bots,
  selectedConversation,
  chat,
  stream,
  feedback,
  agentName,
  pendingPermission,
  activePlate,
  engineId,
  externalEngines,
  externalEngineLabels,
  inputRef,
  onEngineChange,
  onSelectBot,
  onEditBot,
  onCreateBot,
  onCancelExternal,
  onOpenIndex,
  onOpenDiagnostics,
  onMoreActions,
  onDecidePermission
}: ChatViewProps): React.JSX.Element {
  // 新对话：消息轨道空着时，hero 与输入区合成一列居中，而不是 hero 浮在中间、输入框吊在底部
  const showWelcome =
    chat.messages.length === 0 &&
    !chat.pendingText &&
    chat.messagesError === null &&
    pendingPermission === null

  const cancellableTaskId = chat.runningExternal ? stream.streamState?.taskId : null
  const composerProps = {
    engineId,
    externalEngines,
    externalEngineLabels,
    onEngineChange,
    onCancel: cancellableTaskId ? () => onCancelExternal(cancellableTaskId) : undefined,
    running: chat.running,
    inputRef,
    activeBot,
    onSend: (text: string) => void chat.handleSend(text),
    onScan: () => void chat.handleScan(),
    onOpenIndex,
    onOpenDiagnostics,
    onExport: () => void chat.handleExport()
  }

  return (
    <section className="relative flex min-w-0 flex-1 flex-col">
      <ChatHeader
        activeBot={activeBot}
        bots={bots}
        selectedConversation={selectedConversation}
        hasMessages={chat.messages.length > 0}
        showWelcome={showWelcome}
        onSelectBot={onSelectBot}
        onEditBot={onEditBot}
        onCreateBot={onCreateBot}
        onExport={() => void chat.handleExport()}
        onMoreActions={onMoreActions}
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <MessageStream
          messages={chat.messages}
          pendingText={chat.pendingText}
          messagesError={chat.messagesError}
          feedback={feedback}
          streamState={stream.streamState}
          agentName={agentName}
          thinkingByTaskId={stream.thinkingByTaskId}
          thinkingSegmentsByTaskId={stream.thinkingSegmentsByTaskId}
          typingTaskId={stream.typingTaskId}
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
            onAction={(text) => void chat.handleSend(text)}
            onEditBot={onEditBot}
            composer={showWelcome ? <Composer variant="inline" {...composerProps} /> : undefined}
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
          onDecide={onDecidePermission}
        />
      )}

      {!showWelcome && <Composer {...composerProps} />}
    </section>
  )
}
