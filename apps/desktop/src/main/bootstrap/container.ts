import { randomUUID } from 'node:crypto'
import { join } from 'path'
import { app, dialog, nativeTheme } from 'electron'
import type { ReminderRecord } from '../../shared/domain'
import { IPC_PUSH_CHANNELS } from '../../shared/ipc-channels'
import { configureHostExecutor } from '../capabilities/host-executor'
import { closePgPool, getPgPool } from '../db/postgres'
import { fetchActiveMemories } from '../db/user-memory-repository'
import { ElectronNotificationAdapter } from '../notifications/windows-notification'
import { installAppLogger } from '../observability/app-logger'
import { installConsoleBridge } from '../observability/console-bridge'
import { installCrashGuard } from '../observability/crash-guard'
import { JsonlSink } from '../observability/jsonl-sink'
import { resolveLogDir } from '../observability/log-paths'
import { Logger } from '../observability/logger'
import { nodeFileSystem } from '../observability/node-fs'
import { createPermissionBroker, type PermissionBroker } from '../permission/permission-broker'
import { closeStore, getStore, type SqliteDatabase } from '../product-state/database'
import { SqliteEventRepository } from '../product-state/event-repository'
import { SqlitePermissionRepository } from '../product-state/permission-repository'
import { SqlitePlanRepository } from '../product-state/plan-repository'
import { SqliteReminderRepository } from '../product-state/reminder-repository'
import { SqliteTaskRepository } from '../product-state/task-repository'
import { SqliteToolExecutionRepository } from '../product-state/tool-execution-repository'
import {
  createModelSettingsStore,
  requestRuntime,
  restartRuntime,
  stopRuntime
} from '../runtime/runtime-host'
import { fireReminder, type FireOutcome } from '../scheduler/fire-reminder'
import { recoverReminders } from '../scheduler/recover-reminders'
import { ReminderTimerService } from '../scheduler/reminder-timer'
import {
  AGENT_PROFILE_FILE_NAME,
  createAgentProfileStore,
  type AgentProfileStore
} from '../settings/agent-profile'
import {
  APPEARANCE_FILE_NAME,
  createAppearanceStore,
  type AppearanceStore
} from '../settings/appearance'
import {
  createExternalAgentSettings,
  EXTERNAL_AGENT_SETTINGS_FILE,
  type ExternalAgentSettings
} from '../settings/external-agent-settings'
import type { ModelSettingsStore } from '../settings/model-settings'
import type { WorkspaceIpcDeps } from '../settings/workspace-ipc'
import {
  ensureWorkspaceState,
  loadWorkspaceState,
  WORKSPACE_FILE_NAME
} from '../settings/workspace-store'
import { assembleWorkingMemoryPrompt } from '../tasks/memory-context'
import { reconcileOrphanTasks } from '../tasks/reconcile'
import { waitForExternalTurn } from '../tasks/run-external-turn'
import type { RunTaskDeps } from '../tasks/run-task'
import type { RunWorkflowDeps } from '../tasks/run-workflow'
import type { ThemeIpcDeps } from '../theme/theme-ipc'
import { realVerificationPorts } from '../verification/ports'
import { verifyTaskCompletion } from '../verification/verify-task'
import { initVikingStore, resolveVikingStoreRoot } from '../viking/viking-store'
import { applyAppearance, broadcastToWindows } from './window-manager'

export interface AppContainer {
  logDir: string
  logSink: JsonlSink
  appLogger: Logger
  agentProfileStore: AgentProfileStore
  externalAgentSettings: ExternalAgentSettings
  workspaceFilePath: string
  workspaceIpcDeps: WorkspaceIpcDeps
  appearanceStore: AppearanceStore
  themeDeps: ThemeIpcDeps
  modelSettingsStore: ModelSettingsStore
  permissionBroker: PermissionBroker | null
  reminderTimer: ReminderTimerService | null
  getStore(): SqliteDatabase
  runTaskDeps(store: SqliteDatabase): RunTaskDeps
  runWorkflowDeps(store: SqliteDatabase): RunWorkflowDeps
  dispose(): Promise<void>
}

export function createAppContainer(): AppContainer {
  // 日志系统必须早于其它初始化：App 启动阶段的崩溃/启动失败也要能被记录。
  const logDir = resolveLogDir(app.getPath('userData'))
  const logSink = new JsonlSink({
    dir: logDir,
    fs: nodeFileSystem,
    onError: (error) => {
      // 不能用 console.error：它已被 bridge 接管，写盘失败会形成回环。
      process.stderr.write(`[logs] 写入失败: ${String(error)}\n`)
    }
  })
  const appLogger = new Logger({ sink: logSink, sessionId: randomUUID() })
  installAppLogger(appLogger)
  installCrashGuard({ logger: appLogger, process })
  installConsoleBridge(appLogger)

  const prunedLogs = logSink.prune()
  if (prunedLogs.deleted.length > 0) {
    appLogger.info({
      source: 'main',
      event: 'logs.retention.pruned',
      message: `清理过期日志 ${prunedLogs.deleted.length} 个`,
      context: { deleted: prunedLogs.deleted.length, dir: logDir }
    })
    appLogger.flush()
  }

  const userDataDir = app.getPath('userData')
  const agentProfileStore = createAgentProfileStore({
    filePath: join(userDataDir, AGENT_PROFILE_FILE_NAME)
  })
  const externalAgentSettings = createExternalAgentSettings(
    join(userDataDir, EXTERNAL_AGENT_SETTINGS_FILE)
  )

  const workspaceFilePath = join(userDataDir, WORKSPACE_FILE_NAME)
  ensureWorkspaceState(workspaceFilePath)
  process.env.PERSONAL_AGENT_WORKSPACE_DIR = loadWorkspaceState(workspaceFilePath)?.current

  const workspaceIpcDeps: WorkspaceIpcDeps = {
    filePath: workspaceFilePath,
    hasActiveTask: () => {
      try {
        const tasks = new SqliteTaskRepository(getStore()).findAll()
        return tasks.some((t) => t.status === 'running' || t.status === 'waiting_permission')
      } catch {
        return true
      }
    },
    pickDir: async () => {
      const picked = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory']
      })
      return picked.canceled ? null : (picked.filePaths[0] ?? null)
    },
    restartRuntime: async () => {
      await restartRuntime()
    }
  }

  const appearanceStore = createAppearanceStore({
    filePath: join(userDataDir, APPEARANCE_FILE_NAME)
  })

  const themeDeps: ThemeIpcDeps = {
    store: appearanceStore,
    systemPrefersDark: () => nativeTheme.shouldUseDarkColors,
    apply: applyAppearance
  }

  const modelSettingsStore = createModelSettingsStore()
  const initialModelSettings = modelSettingsStore.load()
  if (initialModelSettings?.tavilyApiKey && !process.env.TAVILY_API_KEY) {
    process.env.TAVILY_API_KEY = initialModelSettings.tavilyApiKey
  }
  if (initialModelSettings?.tavilyEndpoint && !process.env.TAVILY_ENDPOINT) {
    process.env.TAVILY_ENDPOINT = initialModelSettings.tavilyEndpoint
  }

  // 收尸必须在注册任何 IPC handler 之前：否则 Renderer 可能先读到一个僵尸 running。
  try {
    const store = getStore()
    const orphans = reconcileOrphanTasks({
      db: store,
      tasks: new SqliteTaskRepository(store),
      events: new SqliteEventRepository(store)
    })
    if (orphans > 0) console.warn(`[product-state] 启动时收成 ${orphans} 个孤儿任务`)
  } catch (err) {
    console.error('[product-state] 启动收尸失败', err)
  }

  let permissionBroker: PermissionBroker | null = null
  try {
    const store = getStore()
    permissionBroker = createPermissionBroker({
      permissions: new SqlitePermissionRepository(store),
      events: new SqliteEventRepository(store),
      notify: (notice) => broadcastToWindows(IPC_PUSH_CHANNELS.permissionNotice, notice)
    })
  } catch (err) {
    console.error('[permission] broker 构造失败，批准通道不可用', err)
  }

  let reminderTimer: ReminderTimerService | null = null
  try {
    const store = getStore()
    const reminders = new SqliteReminderRepository(store)
    const events = new SqliteEventRepository(store)
    const notifications = new ElectronNotificationAdapter()
    const fire = (reminder: ReminderRecord): Promise<FireOutcome> =>
      fireReminder(reminder, { db: store, reminders, events, notifications })
    reminderTimer = new ReminderTimerService({ fire })
    const timer = reminderTimer

    configureHostExecutor({
      permission:
        permissionBroker === null
          ? undefined
          : { gate: permissionBroker, tasks: new SqliteTaskRepository(store) },
      idempotency: { executions: new SqliteToolExecutionRepository(store) },
      scheduler: {
        db: store,
        reminders,
        events,
        notifications,
        armTimer: (reminder) => timer.arm(reminder)
      },
      knowledge: {
        search: (args) =>
          requestRuntime('knowledge.search', args) as Promise<Record<string, unknown>>
      },
      memory: {
        search: (args) =>
          requestRuntime('user_memory.search', args) as Promise<Record<string, unknown>>
      }
    })

    void initVikingStore(resolveVikingStoreRoot()).catch((err) =>
      console.error('[viking] 初始化维基存储目录失败', err)
    )

    void recoverReminders({ reminders, events, arm: (r) => timer.arm(r), fire }).then(
      (outcomes) => {
        const acted = outcomes.filter((o) => o.kind !== 'skipped')
        if (acted.length > 0) {
          console.warn(`[scheduler] 启动恢复处置了 ${acted.length} 条 Reminder`)
        }
      },
      (err) => console.error('[scheduler] 启动恢复失败', err)
    )
  } catch (err) {
    console.error('[scheduler] 提醒链路接线失败，Reminder 不会触发', err)
  }

  function runTaskDeps(store: SqliteDatabase): RunTaskDeps {
    return {
      db: store,
      tasks: new SqliteTaskRepository(store),
      plans: new SqlitePlanRepository(store),
      events: new SqliteEventRepository(store),
      profile: () => agentProfileStore.load(),
      workingMemory: async () => {
        try {
          const pool = getPgPool()
          const cards = await fetchActiveMemories(pool, { limit: 15 })
          return assembleWorkingMemoryPrompt(cards)
        } catch {
          return ''
        }
      },
      send: requestRuntime,
      verify: (input) =>
        verifyTaskCompletion(
          {
            tasks: new SqliteTaskRepository(store),
            plans: new SqlitePlanRepository(store),
            events: new SqliteEventRepository(store),
            permissions: new SqlitePermissionRepository(store),
            executions: new SqliteToolExecutionRepository(store),
            reminders: new SqliteReminderRepository(store),
            ...realVerificationPorts
          },
          input
        )
    }
  }

  function runWorkflowDeps(store: SqliteDatabase): RunWorkflowDeps {
    return {
      db: store,
      tasks: new SqliteTaskRepository(store),
      plans: new SqlitePlanRepository(store),
      events: new SqliteEventRepository(store),
      send: requestRuntime
    }
  }

  async function dispose(): Promise<void> {
    try {
      reminderTimer?.dispose()
      await stopRuntime()
    } finally {
      try {
        await waitForExternalTurn()
      } finally {
        try {
          permissionBroker?.dispose()
        } finally {
          try {
            closeStore()
          } finally {
            try {
              await closePgPool()
            } finally {
              logSink.close()
            }
          }
        }
      }
    }
  }

  return {
    logDir,
    logSink,
    appLogger,
    agentProfileStore,
    externalAgentSettings,
    workspaceFilePath,
    workspaceIpcDeps,
    appearanceStore,
    themeDeps,
    modelSettingsStore,
    permissionBroker,
    reminderTimer,
    getStore,
    runTaskDeps,
    runWorkflowDeps,
    dispose
  }
}
