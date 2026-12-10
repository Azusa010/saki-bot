import { dialog, ipcMain } from 'electron'
import { ERROR_CODE, FilesystemListParams, FilesystemListResult } from '@personal-agent/protocol'
import { IPC_INVOKE_CHANNELS } from '../../shared/ipc-channels'
import type { IndexedPdfsResult, IpcErrorCode, ListPdfsResult } from '../../shared/ipc-contract'
import type { AppContainer } from '../bootstrap/container'
import { executeCapability } from '../capabilities/host-executor'
import { findAll, upsertMany } from '../db/pdf-repository'
import {
  importKnowledge,
  listKnowledge,
  searchKnowledge,
  type KnowledgeIpcDeps
} from '../knowledge/knowledge-ipc'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'
import { requestRuntime } from '../runtime/runtime-host'
import { withStore } from './shared'

export function registerKnowledgeBridge(container: AppContainer): void {
  const knowledgeDeps: KnowledgeIpcDeps = {
    request: requestRuntime,
    selectFiles: () =>
      dialog.showOpenDialog({
        title: '选择入库文档',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: '知识库文档', extensions: ['pdf', 'md', 'txt'] }]
      })
  }

  ipcMain.handle(IPC_INVOKE_CHANNELS.knowledgeImport, (_event, input: unknown) =>
    importKnowledge(input, knowledgeDeps)
  )
  ipcMain.handle(IPC_INVOKE_CHANNELS.knowledgeList, () => listKnowledge(knowledgeDeps))
  ipcMain.handle(IPC_INVOKE_CHANNELS.knowledgeSearch, (_event, input: unknown) =>
    searchKnowledge(input, knowledgeDeps)
  )

  ipcMain.handle(
    IPC_INVOKE_CHANNELS.listPdfs,
    async (_e, rootId: unknown): Promise<ListPdfsResult> => {
      const params = FilesystemListParams.safeParse({ rootId })
      if (!params.success) {
        return {
          ok: false,
          code: ERROR_CODE.PROTOCOL_INVALID_REQUEST,
          message: `rootId 非法: ${String(rootId)}`
        }
      }

      const outcome = await executeCapability('filesystem_list', { rootId: params.data.rootId })
      if (outcome['ok'] !== true) {
        return {
          ok: false,
          code: String(outcome['code']) as IpcErrorCode,
          message: String(outcome['reason'])
        }
      }

      const result = FilesystemListResult.safeParse(outcome)
      if (!result.success) {
        return {
          ok: false,
          code: RUNTIME_ERROR_CODE.RESPONSE_INVALID,
          message: 'executor 输出不符合 FilesystemListResult'
        }
      }

      try {
        upsertMany(
          container.getStore(),
          params.data.rootId,
          result.data.entries,
          new Date().toISOString()
        )
      } catch (dbErr) {
        console.error('[db] 落库失败', dbErr)
      }
      return { ok: true, entries: result.data.entries }
    }
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.indexedPdfs, async (): Promise<IndexedPdfsResult> => {
    return withStore(container.getStore, (store) => ({
      ok: true as const,
      entries: findAll(store)
    }))
  })
}
