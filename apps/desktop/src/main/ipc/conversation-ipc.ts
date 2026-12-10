import type { IpcMain } from 'electron'
import type { ExternalAgentId } from '../../shared/agent-engines'
import type {
  ConversationSummary,
  GetConversationResult,
  ListConversationsResult,
  SendMessageIpcResult,
  SetConversationArchivedResult
} from '../../shared/ipc-contract'
import type { SqliteDatabase } from '../product-state/database'
import { SqliteConversationRepository } from '../product-state/conversation-repository'
import { SqliteEventRepository } from '../product-state/event-repository'
import { SqliteMessageRepository } from '../product-state/message-repository'
import { SqlitePlanRepository } from '../product-state/plan-repository'
import { SqliteTaskRepository } from '../product-state/task-repository'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'
import type {
  createExternalAgentSettings,
  ExternalAgentLaunch
} from '../settings/external-agent-settings'
import { setConversationArchived } from '../tasks/archive-conversation'
import { getConversation } from '../tasks/get-conversation'
import { buildHistory } from '../tasks/history'
import { cancelExternalTurn, runExternalTurn } from '../tasks/run-external-turn'
import { runTask, type RunTaskDeps } from '../tasks/run-task'
import { sendMessage, type SendMessageInput } from '../tasks/send-message'
import { getStore } from '../product-state/database'
import { withStore } from './with-store'

export interface ConversationIpcDeps {
  agentSettings: ReturnType<typeof createExternalAgentSettings>
  runTaskDeps: (store: SqliteDatabase) => RunTaskDeps
}

/** 注册会话列表、详情、归档、发送消息与外部引擎取消通道。 */
export function registerConversationIpc(ipcMain: IpcMain, deps: ConversationIpcDeps): void {
  ipcMain.handle('personal-agent:list-conversations', (): ListConversationsResult => {
    return withStore((store) => {
      const rows = new SqliteConversationRepository(store).list()
      const conversations: ConversationSummary[] = rows.map((c) => ({
        id: c.id,
        title: c.title,
        updatedAt: c.updatedAt,
        ...(c.engineId ? { engineId: c.engineId } : {}),
        ...(c.archivedAt ? { archivedAt: c.archivedAt } : {})
      }))
      const engines = deps.agentSettings.active()
      return {
        ok: true as const,
        conversations,
        externalEngines: engines.ids,
        externalEngineLabels: engines.labels
      }
    })
  })

  ipcMain.handle(
    'personal-agent:get-conversation',
    (_e, conversationId: unknown): Promise<GetConversationResult> => {
      let store: SqliteDatabase
      try {
        store = getStore()
      } catch (err) {
        return Promise.resolve({
          ok: false,
          code: RUNTIME_ERROR_CODE.DB_FAILED,
          message: err instanceof Error ? err.message : String(err)
        })
      }
      return getConversation(conversationId as string, {
        messages: new SqliteMessageRepository(store),
        tasks: new SqliteTaskRepository(store),
        plans: new SqlitePlanRepository(store),
        events: new SqliteEventRepository(store)
      })
    }
  )

  ipcMain.handle(
    'personal-agent:set-conversation-archived',
    (_e, input: unknown): SetConversationArchivedResult => {
      return withStore((store) =>
        setConversationArchived(input, {
          conversations: new SqliteConversationRepository(store)
        })
      )
    }
  )

  ipcMain.handle(
    'personal-agent:send-message',
    async (_e, input: unknown): Promise<SendMessageIpcResult> => {
      let store: SqliteDatabase
      try {
        store = getStore()
      } catch (err) {
        return {
          ok: false,
          code: RUNTIME_ERROR_CODE.DB_FAILED,
          message: err instanceof Error ? err.message : String(err),
          conversationId: ''
        }
      }
      let selectedLaunch: ExternalAgentLaunch | undefined
      return sendMessage(input as SendMessageInput, {
        conversations: new SqliteConversationRepository(store),
        messages: new SqliteMessageRepository(store),
        buildHistory,
        runTask: (goal, history) => runTask(goal, deps.runTaskDeps(store), history),
        isExternalEngineAvailable: (id: ExternalAgentId) => {
          selectedLaunch = deps.agentSettings.launch(id)
          return selectedLaunch !== undefined
        },
        runExternal: (conversationId, engineId, text) =>
          runExternalTurn(store, conversationId, engineId, text, selectedLaunch)
      })
    }
  )

  ipcMain.handle('personal-agent:cancel-external-turn', (_e, taskId: unknown) =>
    cancelExternalTurn(taskId)
  )
}
