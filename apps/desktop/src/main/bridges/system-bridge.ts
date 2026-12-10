import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'path'
import { app, ipcMain, shell } from 'electron'
import { AGENT_RESET_CIRCUIT_BREAKER, ResetCircuitBreakerResult } from '@personal-agent/protocol'
import { IPC_INVOKE_CHANNELS } from '../../shared/ipc-channels'
import type { LogsReportInput } from '../../shared/ipc-contract'
import type { AppContainer } from '../bootstrap/container'
import {
  LOGS_CHANNELS,
  clearLogs,
  exportLogs,
  groupLogs,
  listLogs
} from '../observability/logs-ipc'
import { createNodeLogStore } from '../observability/node-fs'
import { getRuntimeStatus, requestRuntime } from '../runtime/runtime-host'

export function registerSystemBridge(container: AppContainer): void {
  ipcMain.handle(IPC_INVOKE_CHANNELS.runtimeStatus, () => getRuntimeStatus())

  ipcMain.handle(
    IPC_INVOKE_CHANNELS.resetCircuitBreaker,
    async (_e, taskId: unknown, reason?: unknown): Promise<ResetCircuitBreakerResult> => {
      if (typeof taskId !== 'string' || !taskId) {
        return {
          ok: false,
          state: 'OPEN',
          message: 'taskId 必须为非空字符串'
        }
      }
      try {
        const response = await requestRuntime(AGENT_RESET_CIRCUIT_BREAKER, {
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

  const logsDeps = { store: createNodeLogStore(container.logDir), dir: container.logDir }

  ipcMain.handle(LOGS_CHANNELS.list, (_event, params: unknown) => listLogs(params, logsDeps))
  ipcMain.handle(LOGS_CHANNELS.groups, (_event, params: unknown) => groupLogs(params, logsDeps))
  ipcMain.handle(LOGS_CHANNELS.export, (_event, params: unknown) => {
    const result = exportLogs(params, logsDeps)
    if (!result.ok) return result
    try {
      mkdirSync(container.logDir, { recursive: true })
      const target = join(app.getPath('downloads'), `personal-agent-logs-${Date.now()}.json`)
      writeFileSync(target, result.bundle, 'utf8')
      return { ok: true as const, path: target }
    } catch (err) {
      return {
        ok: false as const,
        code: 'OBSERVABILITY_EXPORT_FAILED',
        message: err instanceof Error ? err.message : String(err)
      }
    }
  })
  ipcMain.handle(LOGS_CHANNELS.clear, () => clearLogs(logsDeps))
  ipcMain.handle(LOGS_CHANNELS.openDir, async () => {
    mkdirSync(container.logDir, { recursive: true })
    return shell.openPath(container.logDir)
  })

  // renderer 上报：5s 窗口内最多 10 条，超出的直接丢弃（渲染错误容易成灾）。
  let reportWindowStart = 0
  let reportCount = 0
  ipcMain.handle(IPC_INVOKE_CHANNELS.logsReport, (_event, input: unknown) => {
    const payload = (input ?? {}) as Partial<LogsReportInput>
    const nowMs = Date.now()
    if (nowMs - reportWindowStart >= 5000) {
      reportWindowStart = nowMs
      reportCount = 0
    }
    if (reportCount >= 10) return { ok: true as const, dropped: true }
    reportCount += 1

    const level = payload.level
    container.appLogger.log({
      level:
        level === 'debug' || level === 'info' || level === 'warn' || level === 'fatal'
          ? level
          : 'error',
      source: 'renderer',
      event:
        typeof payload.event === 'string' && payload.event !== ''
          ? payload.event
          : 'renderer.error',
      message:
        typeof payload.message === 'string' && payload.message !== ''
          ? payload.message
          : '未命名渲染错误',
      ...(typeof payload.stack === 'string' ? { stack: payload.stack } : {}),
      ...(typeof payload.taskId === 'string' ? { taskId: payload.taskId } : {}),
      ...(payload.context === undefined ? {} : { context: payload.context })
    })
    return { ok: true as const }
  })
}
