import type { IpcMain } from 'electron'
import type {
  CreateBotInput,
  CreateBotResult,
  GetBotResult,
  ListBotsResult,
  UpdateBotInput,
  UpdateBotResult
} from '../../shared/ipc-contract'
import { SqliteBotRepository } from '../product-state/bot-repository'
import { SqliteConversationRepository } from '../product-state/conversation-repository'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'
import {
  createBotHandler,
  getBotHandler,
  listBotsHandler,
  updateBotHandler
} from '../tasks/bot-ipc'
import { withStore } from './with-store'

/** 注册伴侣 Bot 的查询、创建与更新 IPC 通道。 */
export function registerBotIpc(ipcMain: IpcMain): void {
  ipcMain.handle('personal-agent:list-bots', (): ListBotsResult => {
    return withStore((store) => {
      const bots = listBotsHandler({
        bots: new SqliteBotRepository(store),
        convs: new SqliteConversationRepository(store)
      })
      if (bots.ok) {
        return bots
      }
      return {
        ok: false as const,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: bots.message
      }
    })
  })

  ipcMain.handle('personal-agent:get-bot', (_e, botId: string): GetBotResult => {
    return withStore((store) => {
      const bot = getBotHandler(botId, {
        bots: new SqliteBotRepository(store),
        convs: new SqliteConversationRepository(store)
      })
      if (bot.ok) {
        return { ok: true as const, bot: bot.bot }
      }
      return {
        ok: false as const,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: bot.message
      }
    })
  })

  ipcMain.handle('personal-agent:create-bot', (_e, input: CreateBotInput): CreateBotResult => {
    return withStore((store) => {
      const bot = createBotHandler(input, {
        bots: new SqliteBotRepository(store),
        convs: new SqliteConversationRepository(store)
      })
      if (bot.ok) {
        return { ok: true as const, bot: bot.bot }
      }
      return {
        ok: false as const,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: bot.message
      }
    })
  })

  ipcMain.handle('personal-agent:update-bot', (_e, input: UpdateBotInput): UpdateBotResult => {
    return withStore((store) => {
      const result = updateBotHandler(input, {
        bots: new SqliteBotRepository(store),
        convs: new SqliteConversationRepository(store)
      })
      if (result.ok) {
        return { ok: true as const, bot: result.bot }
      }
      return {
        ok: false as const,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: result.message
      }
    })
  })
}
