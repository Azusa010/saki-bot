import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

import type { IpcInvokeMap } from '../shared/ipc-contract'
import { parseThemeArgv } from '../shared/theme'
import type { PersonalAgentApi } from './index.d'

function invoke<K extends keyof IpcInvokeMap>(
  channel: K,
  ...args: IpcInvokeMap[K]['args']
): Promise<IpcInvokeMap[K]['result']> {
  return ipcRenderer.invoke(channel, ...args)
}

const personalAgentApi: PersonalAgentApi = {
  runtimeStatus: () => invoke('personal-agent:runtime-status'),
  listPdfs: (rootId) => invoke('personal-agent:list-pdfs', rootId),
  indexedPdfs: () => invoke('personal-agent:indexed-pdfs'),
  knowledgeImport: (mode, force = false) =>
    invoke('personal-agent:knowledge-import', { mode, force }),
  knowledgeList: () => invoke('personal-agent:knowledge-list'),
  knowledgeSearch: (query, mode) => invoke('personal-agent:knowledge-search', { query, mode }),
  listTasks: () => invoke('personal-agent:list-tasks'),
  listConversations: () => invoke('personal-agent:list-conversations'),
  getConversation: (conversationId) => invoke('personal-agent:get-conversation', conversationId),
  setConversationArchived: (input) => invoke('personal-agent:set-conversation-archived', input),
  sendMessage: (input) => invoke('personal-agent:send-message', input),
  cancelExternalTurn: (taskId) => invoke('personal-agent:cancel-external-turn', taskId),
  listBots: () => invoke('personal-agent:list-bots'),
  getBot: (botId) => invoke('personal-agent:get-bot', botId),
  createBot: (input) => invoke('personal-agent:create-bot', input),
  updateBot: (input) => invoke('personal-agent:update-bot', input),
  getTimeline: (taskId) => invoke('personal-agent:get-timeline', taskId),
  respondPermission: (permissionId, decision) =>
    invoke('personal-agent:permission-respond', permissionId, decision),
  listPermissions: (taskId) => invoke('personal-agent:list-permissions', taskId),
  getModelSettings: () => invoke('personal-agent:get-model-settings'),
  setModelSettings: (input) => invoke('personal-agent:set-model-settings', input),
  getWorkspace: () => invoke('personal-agent:workspace-get'),
  chooseWorkspace: () => invoke('personal-agent:workspace-choose'),
  switchWorkspace: (dir) => invoke('personal-agent:workspace-switch', dir),
  removeWorkspaceBookmark: (dir) => invoke('personal-agent:workspace-remove-bookmark', dir),
  // 唯一一个 main → renderer 的推送通道。返回的函数取消订阅，
  // removeListener 必须传同一个包装引用：传原始 listener 取消不掉。
  onPermissionNotice: (listener) => {
    const wrapped = (_event: IpcRendererEvent, notice: Parameters<typeof listener>[0]): void => {
      listener(notice)
    }
    ipcRenderer.on('personal-agent:permission-notice', wrapped)
    return () => {
      ipcRenderer.removeListener('personal-agent:permission-notice', wrapped)
    }
  },
  onAgentStream: (listener) => {
    const wrapped = (_event: IpcRendererEvent, notice: Parameters<typeof listener>[0]): void => {
      listener(notice)
    }
    ipcRenderer.on('personal-agent:agent-stream', wrapped)
    return () => {
      ipcRenderer.removeListener('personal-agent:agent-stream', wrapped)
    }
  },
  getAgentProfile: () => invoke('personal-agent:get-agent-profile'),
  setAgentProfile: (input) => invoke('personal-agent:set-agent-profile', input),
  getExternalAgentSettings: () => invoke('personal-agent:external-agents-get'),
  chooseExternalAgent: (id) => invoke('personal-agent:external-agent-choose', id),
  addExternalAgent: (input) => invoke('personal-agent:external-agent-add', input),
  clearExternalAgent: (id) => invoke('personal-agent:external-agent-clear', id),
  runWorkflow: (workflowId, inputs) =>
    invoke('personal-agent:run-workflow', { workflowId, inputs }),
  resetCircuitBreaker: (taskId, reason) =>
    invoke('personal-agent:reset-circuit-breaker', taskId, reason),
  // 首帧主题：主进程用 additionalArguments 注入，同步可取。
  // 走 IPC 是异步的，等它回来时首屏已经按错误主题画完了。
  initialTheme: parseThemeArgv(process.argv) ?? 'light',
  getAppearance: () => invoke('personal-agent:get-appearance'),
  setAppearance: (input) => invoke('personal-agent:set-appearance', input),
  onAppearanceChanged: (listener) => {
    const wrapped = (
      _event: IpcRendererEvent,
      appearance: Parameters<typeof listener>[0]
    ): void => {
      listener(appearance)
    }
    ipcRenderer.on('personal-agent:appearance-changed', wrapped)
    return () => {
      ipcRenderer.removeListener('personal-agent:appearance-changed', wrapped)
    }
  },
  listLogs: (params) => invoke('personal-agent:logs:list', params),
  groupLogs: (params) => invoke('personal-agent:logs:groups', params),
  exportLogs: (params) => invoke('personal-agent:logs:export', params),
  clearLogs: () => invoke('personal-agent:logs:clear'),
  openLogsDir: () => invoke('personal-agent:logs:open-dir'),
  reportError: (input) => invoke('personal-agent:logs:report', input)
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('personalAgent', personalAgentApi)
  } catch (error) {
    console.error('IPC错误', error)
  }
}
