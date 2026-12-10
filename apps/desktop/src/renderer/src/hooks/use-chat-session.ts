import { useCallback, useState } from 'react'
import type {
  BotView,
  ConversationSummary,
  MessageView,
  SendMessageIpcResult
} from '../../../shared/ipc-contract'
import { isExternalAgentId, type AgentEngineId } from '../../../shared/agent-engines'
import { timelineToMarkdown } from '../view-model'

export interface UseChatSessionParams {
  selectedConversationId: string | null
  setSelectedConversationId: (id: string | null) => void
  activeBot: BotView | null
  newEngineId: AgentEngineId
  conversations: ConversationSummary[]
  beginStream: () => void
  endStream: () => void
  showFeedback: (text: string) => void
  invalidateConversations: () => Promise<void>
  invalidateKnowledgeCount: () => Promise<void>
}

export interface UseChatSessionResult {
  messages: MessageView[]
  messagesError: string | null
  pendingText: string | null
  running: boolean
  runningExternal: boolean
  loadConversation: (conversationId: string) => Promise<void>
  clearMessages: () => void
  handleSend: (text: string) => Promise<void>
  handleScan: () => Promise<void>
  handleExport: () => Promise<void>
}

export function useChatSession({
  selectedConversationId,
  setSelectedConversationId,
  activeBot,
  newEngineId,
  conversations,
  beginStream,
  endStream,
  showFeedback,
  invalidateConversations,
  invalidateKnowledgeCount
}: UseChatSessionParams): UseChatSessionResult {
  const [messages, setMessages] = useState<MessageView[]>([])
  const [messagesError, setMessagesError] = useState<string | null>(null)
  const [pendingText, setPendingText] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [runningExternal, setRunningExternal] = useState(false)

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

  const clearMessages = useCallback((): void => {
    setMessages([])
    setMessagesError(null)
  }, [])

  const activeBotId = activeBot?.id ?? null

  const handleSend = useCallback(
    async (text: string): Promise<void> => {
      setRunning(true)
      const engine =
        selectedConversationId === null
          ? newEngineId
          : conversations.find((c) => c.id === selectedConversationId)?.engineId
      setRunningExternal(isExternalAgentId(engine))
      setPendingText(text)
      beginStream()
      let result: SendMessageIpcResult
      try {
        result = await window.personalAgent.sendMessage({
          conversationId: selectedConversationId,
          text,
          botId: activeBotId,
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
      void invalidateConversations()
      setSelectedConversationId(result.conversationId || selectedConversationId)
      // 先读回会话（正式消息进场）再撤流式块：换场零空窗，打字曲线接续不蹦字
      if (result.conversationId !== '') await loadConversation(result.conversationId)
      if (!result.ok) setMessagesError(result.message)
      setRunning(false)
      setRunningExternal(false)
      setPendingText(null)
      endStream()
      void invalidateKnowledgeCount()
    },
    [
      activeBotId,
      beginStream,
      conversations,
      endStream,
      invalidateConversations,
      invalidateKnowledgeCount,
      loadConversation,
      newEngineId,
      selectedConversationId,
      setSelectedConversationId
    ]
  )

  const handleScan = useCallback(async (): Promise<void> => {
    showFeedback('正在扫描工作区里的 PDF…')
    try {
      const result = await window.personalAgent.listPdfs('workspace')
      if (result.ok) {
        showFeedback(`扫描完成，共索引 ${result.entries.length} 份 PDF。`)
        void invalidateKnowledgeCount()
      } else {
        showFeedback(`扫描失败（${result.code}）：${result.message}`)
      }
    } catch (err) {
      showFeedback(`扫描失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }, [invalidateKnowledgeCount, showFeedback])

  const handleExport = useCallback(async (): Promise<void> => {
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
  }, [messages, showFeedback])

  return {
    messages,
    messagesError,
    pendingText,
    running,
    runningExternal,
    loadConversation,
    clearMessages,
    handleSend,
    handleScan,
    handleExport
  }
}
