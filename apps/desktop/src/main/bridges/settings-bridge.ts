import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC_INVOKE_CHANNELS } from '../../shared/ipc-channels'
import type {
  GetAgentProfileResult,
  GetAppearanceResult,
  GetModelSettingsResult,
  SetAgentProfileResult,
  SetAppearanceResult,
  SetModelSettingsResult
} from '../../shared/ipc-contract'
import type { AppContainer } from '../bootstrap/container'
import { restartRuntime } from '../runtime/runtime-host'
import { getAgentProfileView, setAgentProfile } from '../settings/agent-profile-ipc'
import type { ExternalAgentLaunch } from '../settings/external-agent-settings'
import { getModelSettingsView, setModelSettings } from '../settings/settings-ipc'
import {
  chooseWorkspace,
  getWorkspaceView,
  removeWorkspaceBookmark,
  switchWorkspace
} from '../settings/workspace-ipc'
import { getAppearanceView, setThemePreference } from '../theme/theme-ipc'

function pickAgentExecutable(owner: BrowserWindow | null) {
  return async (name: string, defaultPath?: string): Promise<string | undefined> => {
    if (!owner) return undefined
    const options: Electron.OpenDialogOptions = {
      title: `选择 ${name} 启动文件`,
      defaultPath,
      properties: ['openFile']
    }
    if (process.platform === 'win32') {
      options.filters = [
        {
          name: '启动文件',
          extensions: ['exe', 'js', 'mjs', 'cjs']
        }
      ]
    }
    const selected = await dialog.showOpenDialog(owner, options)
    return selected.canceled ? undefined : selected.filePaths[0]
  }
}

function confirmAgentLaunch(owner: BrowserWindow | null) {
  return async (name: string, launch: ExternalAgentLaunch): Promise<boolean> => {
    if (!owner) return false
    const answer = await dialog.showMessageBox(owner, {
      type: 'question',
      message: `保存 ${name} 的启动命令？`,
      detail: JSON.stringify(launch, null, 2),
      buttons: ['取消', '保存'],
      defaultId: 0,
      cancelId: 0
    })
    return answer.response === 1
  }
}

export function registerSettingsBridge(container: AppContainer): void {
  const modelSettingsDeps = {
    store: container.modelSettingsStore,
    runtime: { restart: restartRuntime }
  }

  ipcMain.handle(IPC_INVOKE_CHANNELS.getModelSettings, (): GetModelSettingsResult =>
    getModelSettingsView(modelSettingsDeps)
  )
  ipcMain.handle(
    IPC_INVOKE_CHANNELS.setModelSettings,
    (_e, input: unknown): Promise<SetModelSettingsResult> =>
      setModelSettings(input, modelSettingsDeps)
  )

  // 工作区：读视图 / 选择并切换 / 书签直切 / 删书签。切换含 running 拒切、env 更新与 runtime 重启。
  ipcMain.handle(IPC_INVOKE_CHANNELS.workspaceGet, () =>
    getWorkspaceView(container.workspaceIpcDeps)
  )
  ipcMain.handle(IPC_INVOKE_CHANNELS.workspaceChoose, () =>
    chooseWorkspace(container.workspaceIpcDeps)
  )
  ipcMain.handle(IPC_INVOKE_CHANNELS.workspaceSwitch, (_e, dir: unknown) =>
    switchWorkspace(container.workspaceIpcDeps, dir)
  )
  ipcMain.handle(IPC_INVOKE_CHANNELS.workspaceRemoveBookmark, (_e, dir: unknown) =>
    removeWorkspaceBookmark(container.workspaceIpcDeps, dir)
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.getAgentProfile, (): GetAgentProfileResult =>
    getAgentProfileView({ store: container.agentProfileStore })
  )
  ipcMain.handle(
    IPC_INVOKE_CHANNELS.setAgentProfile,
    (_e, input: unknown): Promise<SetAgentProfileResult> =>
      setAgentProfile(input, { store: container.agentProfileStore })
  )

  ipcMain.handle(IPC_INVOKE_CHANNELS.externalAgentsGet, () => container.externalAgentSettings.get())
  ipcMain.handle(IPC_INVOKE_CHANNELS.externalAgentClear, (_e, id: unknown) =>
    container.externalAgentSettings.clear(id)
  )
  ipcMain.handle(IPC_INVOKE_CHANNELS.externalAgentChoose, (event, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return container.externalAgentSettings.choose(
      id,
      pickAgentExecutable(owner),
      confirmAgentLaunch(owner)
    )
  })
  ipcMain.handle(IPC_INVOKE_CHANNELS.externalAgentAdd, (event, input: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return container.externalAgentSettings.add(
      input,
      pickAgentExecutable(owner),
      confirmAgentLaunch(owner)
    )
  })

  ipcMain.handle(IPC_INVOKE_CHANNELS.getAppearance, (): GetAppearanceResult =>
    getAppearanceView(container.themeDeps)
  )
  ipcMain.handle(IPC_INVOKE_CHANNELS.setAppearance, (_e, input: unknown): SetAppearanceResult =>
    setThemePreference(input, container.themeDeps)
  )
}
