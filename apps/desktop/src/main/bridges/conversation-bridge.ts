import { ipcMain } from 'electron'
import type { ExternalAgentId } from '../../shared/agent-engines'
import { IPC_INVOKE_CHANNELS } from '../../shared/ipc-channels'
import type {
  ConversationSummary,
  GetConversationResult,
  ListConversationsResult,
  ListTasksResult,
  RunWorkflowInput,
  RunWorkflowIpcResult,
  SendMessageIpcResult,
  TimelineIpcResult
} from '../../shared/ipc-contract'
import type { AppContainer } from '../bootstrap/container'
import type { SqliteDatabase } from '../product-state/database'
import { SqliteConversationRepository } from '../product-state/conversation-repository'
import { SqliteEventRepository } from '../product-state/event-repository'
import { SqliteMessageRepository } from '../product-state/message-repository'
import { SqlitePlanRepository } from '../product-state/plan-repository'
import { SqliteTaskRepository } from '../product-state/task-repository'
import type { ExternalAgentLaunch } from '../settings/external-agent-settings'
import { getConversation } from '../tasks/get-conversation'
import { getTimeline } from '../tasks/get-timeline'
import { buildHistory } from '../tasks/history'
import { cancelExternalTurn, runExternalTurn } from '../tasks/run-external-turn'
import { runTask } from '../tasks/run-task'
import { runWorkflow } from '../tasks/run-workflow'
import { sendMessage, type SendMessageInput } from '../tasks/send-message'
import { dbFailure, withStore, withStoreAsync } from './shared'

export function registerConversationBridge(container: AppContainer): void {
  // 侧栏历史会话列表的数据源。只读，不写库；排序交给 Renderer 按 createdAt 分组。
  ipcMain.handle(IPC_INVOKE_CHANNELS.listTasks, (): ListTasksResult => {
    return withStore(container.getStore, (store) => ({
      ok: true as const,
      tasks: new SqliteTaskRepository(store).findAll()
    }))
  })

  ipcMain.handle(IPC_INVOKE_CHANNELS.listConversations, (): ListConversationsResult => {
    return withStore(container.getStore, (store) => {
      const rows = new SqliteConversationRepository(store).list()
      const conversations: ConversationSummary[] = rows.map((c) => ({
        id: c.id,
        title: c.title,
        updatedAt: c.updatedAt,
        ...(c.engineId ? { engineId: c.engineId } : {})
      }))
      const engines = container.externalAgentSettings.active()
      return {
        ok: true as const,
        conversations,
        externalEngines: engines.ids,
        externalEngineLabels: engines.labels
      }
    })
  })

  ipcMain.handle(
    IPC_INVOKE_CHANNELS.getConversation,
    (_e, conversationId: unknown): Promise<GetConversationResult> => {
      return withStoreAsync(container.getStore, (store) =>
        getConversation(conversationId as string, {
          messages: new SqliteMessageRepository(store),
          tasks: new SqliteTaskRepository(store),
          plans: new SqlitePlanRepository(store),
          events: new SqliteEventRepository(store)
        })
      )
    }
  )

  ipcMain.handle(
    IPC_INVOKE_CHANNELS.sendMessage,
    async (_e, input: unknown): Promise<SendMessageIpcResult> => {
      let store: SqliteDatabase
      try {
        store = container.getStore()
      } catch (err) {
        return { ...dbFailure(err), conversationId: '' }
      }
      let selectedLaunch: ExternalAgentLaunch | undefined
      return sendMessage(input as SendMessageInput, {
        conversations: new SqliteConversationRepository(store),
        messages: new SqliteMessageRepository(store),
        buildHistory,
        runTask: (goal, history) => runTask(goal, container.runTaskDeps(store), history),
        isExternalEngineAvailable: (id: ExternalAgentId) => {
          selectedLaunch = container.externalAgentSettings.launch(id)
          return selectedLaunch !== undefined
        },
        runExternal: (conversationId, engineId, text) =>
          runExternalTurn(store, conversationId, engineId, text, selectedLaunch)
      })
    }
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.cancelExternalTurn, (_e, taskId: unknown) =>
    cancelExternalTurn(taskId)
  )

  ipcMain.handle(
    IPC_INVOKE_CHANNELS.runWorkflow,
    (_e, input: unknown): Promise<RunWorkflowIpcResult> => {
      return withStoreAsync(container.getStore, (store) =>
        runWorkflow(input as RunWorkflowInput, container.runWorkflowDeps(store))
      )
    }
  )

  // 只读通道：不写库，因此不需要事务。
  // getTimeline 同样永不抛，库层面的失败由它自己转成 ok:false。
  ipcMain.handle(IPC_INVOKE_CHANNELS.getTimeline, (_e, taskId: unknown): TimelineIpcResult => {
    return withStore(container.getStore, (store) =>
      getTimeline(taskId, {
        tasks: new SqliteTaskRepository(store),
        events: new SqliteEventRepository(store),
        plans: new SqlitePlanRepository(store)
      })
    )
  })
}
