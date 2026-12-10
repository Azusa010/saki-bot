import { ipcMain } from 'electron'
import { IPC_INVOKE_CHANNELS } from '../../shared/ipc-channels'
import type { PermissionListResult, PermissionRespondResult } from '../../shared/ipc-contract'
import type { AppContainer } from '../bootstrap/container'
import { listTaskPermissions, respondToPermission } from '../permission/permission-ipc'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'

const BROKER_NOT_READY = {
  ok: false as const,
  code: RUNTIME_ERROR_CODE.DB_FAILED,
  message: '批准通道未就绪：product-state 库没打开'
}

export function registerPermissionBridge(container: AppContainer): void {
  // 批准面板的「批准 / 拒绝」。respondToPermission 永不抛，入参收窄与错误码映射都在里面。
  ipcMain.handle(
    IPC_INVOKE_CHANNELS.permissionRespond,
    (_e, permissionId: unknown, decision: unknown, reason?: unknown): PermissionRespondResult => {
      if (container.permissionBroker === null) {
        return BROKER_NOT_READY
      }
      return respondToPermission(
        { permissionId, decision, reason },
        { broker: container.permissionBroker }
      )
    }
  )

  // 诊断面板的权限记录观察区。走 broker.listForTask，state 是含 expired 的投影值。
  ipcMain.handle(
    IPC_INVOKE_CHANNELS.listPermissions,
    (_e, taskId: unknown): PermissionListResult => {
      if (container.permissionBroker === null) {
        return BROKER_NOT_READY
      }
      return listTaskPermissions(taskId, { broker: container.permissionBroker })
    }
  )
}
