import {
  AGENT_RESET_CIRCUIT_BREAKER,
  ERROR_CODE,
  FilesystemListParams,
  FilesystemListResult,
  ResetCircuitBreakerResult,
  type PdfEntry
} from '@personal-agent/protocol'
import type { IpcMain } from 'electron'
import type {
  IndexedPdfEntry,
  IndexedPdfsResult,
  IpcErrorCode,
  ListPdfsResult,
  ListTasksResult,
  PermissionListResult,
  PermissionRespondResult,
  RunWorkflowInput,
  RunWorkflowIpcResult,
  RuntimeStatus,
  TimelineIpcResult
} from '../../shared/ipc-contract'
import type { CapabilityOutcome } from '../capabilities/executor'
import type { SqliteDatabase as DbSqliteDatabase } from '../db/database'
import type { PermissionBroker } from '../permission/permission-broker'
import { listTaskPermissions, respondToPermission } from '../permission/permission-ipc'
import type { SqliteDatabase } from '../product-state/database'
import { SqliteEventRepository } from '../product-state/event-repository'
import { SqlitePlanRepository } from '../product-state/plan-repository'
import { SqliteTaskRepository } from '../product-state/task-repository'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'
import { getTimeline } from '../tasks/get-timeline'
import { runWorkflow, type RunWorkflowDeps } from '../tasks/run-workflow'
import { withStore, withStoreAsync } from './with-store'

const PERMISSION_RESPOND_CHANNEL = 'personal-agent:permission-respond'
const PERMISSION_LIST_CHANNEL = 'personal-agent:list-permissions'

export interface TaskIpcDeps {
  runWorkflowDeps: (store: SqliteDatabase) => RunWorkflowDeps
  getPermissionBroker: () => PermissionBroker | null
  requestRuntime: (method: string, params: Record<string, unknown>) => Promise<unknown>
  executeCapability: (
    capability: string,
    args: Record<string, unknown>
  ) => Promise<CapabilityOutcome>
  getRuntimeStatus: () => RuntimeStatus
  getDb: () => DbSqliteDatabase
  upsertMany: (db: DbSqliteDatabase, rootId: string, entries: PdfEntry[], nowIso: string) => void
  findAll: (db: DbSqliteDatabase) => IndexedPdfEntry[]
}

/** 注册运行状态、PDF 索引、任务时间线、工作流、熔断器复位与权限审批通道。 */
export function registerTaskIpc(ipcMain: IpcMain, deps: TaskIpcDeps): void {
  ipcMain.handle('personal-agent:runtime-status', () => deps.getRuntimeStatus())

  ipcMain.handle(
    'personal-agent:list-pdfs',
    async (_e, rootId: unknown): Promise<ListPdfsResult> => {
      const params = FilesystemListParams.safeParse({ rootId })
      if (!params.success) {
        return {
          ok: false,
          code: ERROR_CODE.PROTOCOL_INVALID_REQUEST,
          message: `rootId 非法: ${String(rootId)}`
        }
      }

      const outcome = await deps.executeCapability('filesystem_list', {
        rootId: params.data.rootId
      })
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
        deps.upsertMany(
          deps.getDb(),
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

  ipcMain.handle('personal-agent:indexed-pdfs', async (): Promise<IndexedPdfsResult> => {
    try {
      return { ok: true, entries: deps.findAll(deps.getDb()) }
    } catch (err) {
      return {
        ok: false,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle('personal-agent:list-tasks', (): ListTasksResult => {
    return withStore((store) => ({
      ok: true as const,
      tasks: new SqliteTaskRepository(store).findAll()
    }))
  })

  ipcMain.handle(
    'personal-agent:run-workflow',
    async (_e, input: unknown): Promise<RunWorkflowIpcResult> => {
      return withStoreAsync((store) =>
        runWorkflow(input as RunWorkflowInput, deps.runWorkflowDeps(store))
      )
    }
  )

  ipcMain.handle(
    'personal-agent:reset-circuit-breaker',
    async (_e, taskId: unknown, reason?: unknown): Promise<ResetCircuitBreakerResult> => {
      if (typeof taskId !== 'string' || !taskId) {
        return {
          ok: false,
          state: 'OPEN',
          message: 'taskId 必须为非空字符串'
        }
      }
      try {
        const response = await deps.requestRuntime(AGENT_RESET_CIRCUIT_BREAKER, {
          taskId,
          reason: typeof reason === 'string' ? reason : undefined
        })
        const parsed = ResetCircuitBreakerResult.safeParse(response)
        if (parsed.success) {
          return parsed.data
        }
        return {
          ok: true,
          state: 'HALF_OPEN',
          message: '熔断器已复位为半开状态'
        }
      } catch (err) {
        return {
          ok: false,
          state: 'OPEN',
          message: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle('personal-agent:get-timeline', (_e, taskId: unknown): TimelineIpcResult => {
    return withStore((store) =>
      getTimeline(taskId, {
        tasks: new SqliteTaskRepository(store),
        events: new SqliteEventRepository(store),
        plans: new SqlitePlanRepository(store)
      })
    )
  })

  ipcMain.handle(
    PERMISSION_RESPOND_CHANNEL,
    (_e, permissionId: unknown, decision: unknown, reason?: unknown): PermissionRespondResult => {
      const broker = deps.getPermissionBroker()
      if (broker === null) {
        return {
          ok: false,
          code: RUNTIME_ERROR_CODE.DB_FAILED,
          message: '批准通道未就绪：product-state 库没打开'
        }
      }
      return respondToPermission({ permissionId, decision, reason }, { broker })
    }
  )

  ipcMain.handle(PERMISSION_LIST_CHANNEL, (_e, taskId: unknown): PermissionListResult => {
    const broker = deps.getPermissionBroker()
    if (broker === null) {
      return {
        ok: false,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: '批准通道未就绪：product-state 库没打开'
      }
    }
    return listTaskPermissions(taskId, { broker })
  })
}
