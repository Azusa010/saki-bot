import { BrowserWindow, dialog, shell, type IpcMain } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  GetAgentProfileResult,
  GetAppearanceResult,
  GetModelSettingsResult,
  LogsReportInput,
  SetAgentProfileResult,
  SetAppearanceResult,
  SetModelSettingsResult
} from '../../shared/ipc-contract'
import {
  importKnowledge,
  listKnowledge,
  searchKnowledge,
  type KnowledgeIpcDeps
} from '../knowledge/knowledge-ipc'
import type { Logger } from '../observability/logger'
import {
  LOGS_CHANNELS,
  clearLogs,
  exportLogs,
  groupLogs,
  listLogs
} from '../observability/logs-ipc'
import { createNodeLogStore } from '../observability/node-fs'
import type { AgentProfileStore } from '../settings/agent-profile'
import { getAgentProfileView, setAgentProfile } from '../settings/agent-profile-ipc'
import type {
  createExternalAgentSettings,
  ExternalAgentLaunch
} from '../settings/external-agent-settings'
import type { ModelSettingsStore } from '../settings/model-settings'
import { getModelSettingsView, setModelSettings } from '../settings/settings-ipc'
import {
  chooseWorkspace,
  getWorkspaceView,
  removeWorkspaceBookmark,
  switchWorkspace,
  type WorkspaceIpcDeps
} from '../settings/workspace-ipc'
import { getAppearanceView, setThemePreference, type ThemeIpcDeps } from '../theme/theme-ipc'

const MODEL_SETTINGS_GET_CHANNEL = 'personal-agent:get-model-settings'
const MODEL_SETTINGS_SET_CHANNEL = 'personal-agent:set-model-settings'
const AGENT_PROFILE_GET_CHANNEL = 'personal-agent:get-agent-profile'
const AGENT_PROFILE_SET_CHANNEL = 'personal-agent:set-agent-profile'
const APPEARANCE_GET_CHANNEL = 'personal-agent:get-appearance'
const APPEARANCE_SET_CHANNEL = 'personal-agent:set-appearance'

export interface SettingsIpcDeps {
  logDir: string
  appLogger: Logger
  downloadsDir: () => string
  knowledgeDeps: KnowledgeIpcDeps
  modelSettingsStore: ModelSettingsStore
  restartRuntime: () => Promise<{ restarted: boolean }>
  workspaceIpcDeps: WorkspaceIpcDeps
  agentProfileStore: AgentProfileStore
  agentSettings: ReturnType<typeof createExternalAgentSettings>
  themeDeps: ThemeIpcDeps
}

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

/** 注册日志、知识库、模型设置、工作区、Agent 人设、外部引擎与外观主题 IPC 通道。 */
export function registerSettingsIpc(ipcMain: IpcMain, deps: SettingsIpcDeps): void {
  const logsDeps = { store: createNodeLogStore(deps.logDir), dir: deps.logDir }

  ipcMain.handle(LOGS_CHANNELS.list, (_event, params: unknown) => listLogs(params, logsDeps))
  ipcMain.handle(LOGS_CHANNELS.groups, (_event, params: unknown) => groupLogs(params, logsDeps))
  ipcMain.handle(LOGS_CHANNELS.export, (_event, params: unknown) => {
    const result = exportLogs(params, logsDeps)
    if (!result.ok) return result
    try {
      mkdirSync(deps.logDir, { recursive: true })
      const target = join(deps.downloadsDir(), `personal-agent-logs-${Date.now()}.json`)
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
    mkdirSync(deps.logDir, { recursive: true })
    return shell.openPath(deps.logDir)
  })

  // renderer 上报：5s 窗口内最多 10 条，超出的直接丢弃（渲染错误容易成灾）。
  let reportWindowStart = 0
  let reportCount = 0
  ipcMain.handle('personal-agent:logs:report', (_event, input: unknown) => {
    const payload = (input ?? {}) as Partial<LogsReportInput>
    const nowMs = Date.now()
    if (nowMs - reportWindowStart >= 5000) {
      reportWindowStart = nowMs
      reportCount = 0
    }
    if (reportCount >= 10) return { ok: true as const, dropped: true }
    reportCount += 1

    const level = payload.level
    deps.appLogger.log({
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

  ipcMain.handle('personal-agent:knowledge-import', (_event, input: unknown) =>
    importKnowledge(input, deps.knowledgeDeps)
  )
  ipcMain.handle('personal-agent:knowledge-list', () => listKnowledge(deps.knowledgeDeps))
  ipcMain.handle('personal-agent:knowledge-search', (_event, input: unknown) =>
    searchKnowledge(input, deps.knowledgeDeps)
  )

  ipcMain.handle(MODEL_SETTINGS_GET_CHANNEL, (): GetModelSettingsResult =>
    getModelSettingsView({
      store: deps.modelSettingsStore,
      runtime: { restart: deps.restartRuntime }
    })
  )
  ipcMain.handle(
    MODEL_SETTINGS_SET_CHANNEL,
    (_e, input: unknown): Promise<SetModelSettingsResult> =>
      setModelSettings(input, {
        store: deps.modelSettingsStore,
        runtime: { restart: deps.restartRuntime }
      })
  )

  ipcMain.handle('personal-agent:workspace-get', () => getWorkspaceView(deps.workspaceIpcDeps))
  ipcMain.handle('personal-agent:workspace-choose', () => chooseWorkspace(deps.workspaceIpcDeps))
  ipcMain.handle('personal-agent:workspace-switch', (_e, dir: unknown) =>
    switchWorkspace(deps.workspaceIpcDeps, dir)
  )
  ipcMain.handle('personal-agent:workspace-remove-bookmark', (_e, dir: unknown) =>
    removeWorkspaceBookmark(deps.workspaceIpcDeps, dir)
  )

  ipcMain.handle(AGENT_PROFILE_GET_CHANNEL, (): GetAgentProfileResult =>
    getAgentProfileView({ store: deps.agentProfileStore })
  )
  ipcMain.handle(AGENT_PROFILE_SET_CHANNEL, (_e, input: unknown): Promise<SetAgentProfileResult> =>
    setAgentProfile(input, { store: deps.agentProfileStore })
  )

  ipcMain.handle('personal-agent:external-agents-get', () => deps.agentSettings.get())
  ipcMain.handle('personal-agent:external-agent-clear', (_e, id: unknown) =>
    deps.agentSettings.clear(id)
  )
  ipcMain.handle('personal-agent:external-agent-choose', (event, id: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return deps.agentSettings.choose(id, pickAgentExecutable(owner), confirmAgentLaunch(owner))
  })
  ipcMain.handle('personal-agent:external-agent-add', (event, input: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return deps.agentSettings.add(input, pickAgentExecutable(owner), confirmAgentLaunch(owner))
  })

  ipcMain.handle(APPEARANCE_GET_CHANNEL, (): GetAppearanceResult =>
    getAppearanceView(deps.themeDeps)
  )
  ipcMain.handle(APPEARANCE_SET_CHANNEL, (_e, input: unknown): SetAppearanceResult =>
    setThemePreference(input, deps.themeDeps)
  )
}
