import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

import { IPC_INVOKE_CHANNELS, IPC_PUSH_CHANNELS } from '../shared/ipc-channels'
import type {
  AgentStreamNotice,
  AppearanceView,
  ConversationSendInput,
  CustomExternalAgentInput,
  PermissionDecision,
  PermissionNotice,
  SetAgentProfileInput,
  SetAppearanceInput,
  SetModelSettingsInput,
  CreateBotInput,
  UpdateBotInput,
  LogsGroupParams,
  LogsListParams,
  LogsReportInput
} from '../shared/ipc-contract'
import { parseThemeArgv } from '../shared/theme'
import type { ExternalAgentId } from '../shared/agent-engines'

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('personalAgent', {
      runtimeStatus: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.runtimeStatus)
      },
      listPdfs: (rootId: 'workspace') => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.listPdfs, rootId)
      },
      indexedPdfs: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.indexedPdfs)
      },
      knowledgeImport: (mode: string, force = false) =>
        ipcRenderer.invoke(IPC_INVOKE_CHANNELS.knowledgeImport, { mode, force }),
      knowledgeList: () => ipcRenderer.invoke(IPC_INVOKE_CHANNELS.knowledgeList),
      knowledgeSearch: (query: string, mode?: string) =>
        ipcRenderer.invoke(IPC_INVOKE_CHANNELS.knowledgeSearch, { query, mode }),
      listTasks: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.listTasks)
      },
      listConversations: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.listConversations)
      },
      getConversation: (conversationId: string) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.getConversation, conversationId)
      },
      sendMessage: (input: ConversationSendInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.sendMessage, input)
      },
      cancelExternalTurn: (taskId: string) =>
        ipcRenderer.invoke(IPC_INVOKE_CHANNELS.cancelExternalTurn, taskId),
      listBots: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.listBots)
      },
      getBot: (botId: string) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.getBot, botId)
      },
      createBot: (input: CreateBotInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.createBot, input)
      },
      updateBot: (input: UpdateBotInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.updateBot, input)
      },
      getTimeline: (taskId: string | null) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.getTimeline, taskId)
      },
      respondPermission: (permissionId: string, decision: PermissionDecision) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.permissionRespond, permissionId, decision)
      },
      listPermissions: (taskId: string) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.listPermissions, taskId)
      },
      getModelSettings: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.getModelSettings)
      },
      setModelSettings: (input: SetModelSettingsInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.setModelSettings, input)
      },
      getWorkspace: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.workspaceGet)
      },
      chooseWorkspace: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.workspaceChoose)
      },
      switchWorkspace: (dir: string) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.workspaceSwitch, dir)
      },
      removeWorkspaceBookmark: (dir: string) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.workspaceRemoveBookmark, dir)
      },
      // 唯一一个 main → renderer 的推送通道。返回的函数取消订阅，
      // removeListener 必须传同一个包装引用：传原始 listener 取消不掉。
      onPermissionNotice: (listener: (notice: PermissionNotice) => void) => {
        const wrapped = (_event: IpcRendererEvent, notice: PermissionNotice): void => {
          listener(notice)
        }
        ipcRenderer.on(IPC_PUSH_CHANNELS.permissionNotice, wrapped)
        return () => {
          ipcRenderer.removeListener(IPC_PUSH_CHANNELS.permissionNotice, wrapped)
        }
      },
      onAgentStream: (listener: (notice: AgentStreamNotice) => void) => {
        const wrapped = (_event: IpcRendererEvent, notice: AgentStreamNotice): void => {
          listener(notice)
        }
        ipcRenderer.on(IPC_PUSH_CHANNELS.agentStream, wrapped)
        return () => {
          ipcRenderer.removeListener(IPC_PUSH_CHANNELS.agentStream, wrapped)
        }
      },
      getAgentProfile: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.getAgentProfile)
      },
      setAgentProfile: (input: SetAgentProfileInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.setAgentProfile, input)
      },
      getExternalAgentSettings: () => ipcRenderer.invoke(IPC_INVOKE_CHANNELS.externalAgentsGet),
      chooseExternalAgent: (id: ExternalAgentId) =>
        ipcRenderer.invoke(IPC_INVOKE_CHANNELS.externalAgentChoose, id),
      addExternalAgent: (input: CustomExternalAgentInput) =>
        ipcRenderer.invoke(IPC_INVOKE_CHANNELS.externalAgentAdd, input),
      clearExternalAgent: (id: ExternalAgentId) =>
        ipcRenderer.invoke(IPC_INVOKE_CHANNELS.externalAgentClear, id),
      runWorkflow: (workflowId: string, inputs?: Record<string, unknown>) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.runWorkflow, { workflowId, inputs })
      },
      resetCircuitBreaker: (taskId: string, reason?: string) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.resetCircuitBreaker, taskId, reason)
      },
      // 首帧主题：主进程用 additionalArguments 注入，同步可取。
      // 走 IPC 是异步的，等它回来时首屏已经按错误主题画完了。
      initialTheme: parseThemeArgv(process.argv) ?? 'light',
      getAppearance: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.getAppearance)
      },
      setAppearance: (input: SetAppearanceInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.setAppearance, input)
      },
      onAppearanceChanged: (listener: (appearance: AppearanceView) => void) => {
        const wrapped = (_event: IpcRendererEvent, appearance: AppearanceView): void => {
          listener(appearance)
        }
        ipcRenderer.on(IPC_PUSH_CHANNELS.appearanceChanged, wrapped)
        return () => {
          ipcRenderer.removeListener(IPC_PUSH_CHANNELS.appearanceChanged, wrapped)
        }
      },
      listLogs: (params?: LogsListParams) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.logsList, params)
      },
      groupLogs: (params?: LogsGroupParams) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.logsGroups, params)
      },
      exportLogs: (params?: { days?: number }) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.logsExport, params)
      },
      clearLogs: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.logsClear)
      },
      openLogsDir: () => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.logsOpenDir)
      },
      reportError: (input: LogsReportInput) => {
        return ipcRenderer.invoke(IPC_INVOKE_CHANNELS.logsReport, input)
      }
    })
  } catch (error) {
    console.error('IPC错误', error)
  }
}
