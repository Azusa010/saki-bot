import { ipcMain } from 'electron'
import { IPC_INVOKE_CHANNELS } from '../../shared/ipc-channels'
import type {
  CreateBotInput,
  CreateBotResult,
  GetBotResult,
  IpcErrorCode,
  ListBotsResult,
  UpdateBotInput,
  UpdateBotResult
} from '../../shared/ipc-contract'
import type { AppContainer } from '../bootstrap/container'
import { SqliteBotRepository } from '../product-state/bot-repository'
import { SqliteConversationRepository } from '../product-state/conversation-repository'
import type { SqliteDatabase } from '../product-state/database'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'
import {
  createBotHandler,
  getBotHandler,
  listBotsHandler,
  updateBotHandler,
  type BotIpcDeps
} from '../tasks/bot-ipc'
import { withStore, type IpcFailure } from './shared'

function botDeps(store: SqliteDatabase): BotIpcDeps {
  return {
    bots: new SqliteBotRepository(store),
    convs: new SqliteConversationRepository(store)
  }
}

export function registerBotBridge(container: AppContainer): void {
  const run = <R extends { ok: true } | { ok: false; code: IpcErrorCode; message: string }>(
    fn: (deps: BotIpcDeps) => R
  ): R | IpcFailure =>
    withStore(container.getStore, (store) => {
      const result = fn(botDeps(store))
      return result.ok
        ? result
        : { ok: false, code: RUNTIME_ERROR_CODE.DB_FAILED, message: result.message }
    })

  ipcMain.handle(IPC_INVOKE_CHANNELS.listBots, (): ListBotsResult =>
    run((deps) => listBotsHandler(deps))
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.getBot, (_e, botId: string): GetBotResult =>
    run((deps) => getBotHandler(botId, deps))
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.createBot, (_e, input: CreateBotInput): CreateBotResult =>
    run((deps) => createBotHandler(input, deps))
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.updateBot, (_e, input: UpdateBotInput): UpdateBotResult =>
    run((deps) => updateBotHandler(input, deps))
  )
}
