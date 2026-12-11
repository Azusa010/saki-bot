import { app, shell, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import type { ReminderRecord } from '../shared/domain'
import type { AgentStreamNotice, PermissionNotice } from '../shared/ipc-contract'
import {
  THEME_ARGV_PREFIX,
  TITLE_BAR_OVERLAYS,
  WINDOW_BACKGROUNDS,
  toAppearanceView,
  type AppearanceView,
  type EffectiveTheme
} from '../shared/theme'
import { configureHostExecutor, executeCapability } from './capabilities/host-executor'
import { closeDb, getDb } from './db/database'
import { findAll, upsertMany } from './db/pdf-repository'
import { closePgPool, getPgPool } from './db/postgres'
import { fetchActiveMemories } from './db/user-memory-repository'
import { registerBotIpc } from './ipc/bot-ipc'
import { registerConversationIpc } from './ipc/conversation-ipc'
import { registerSettingsIpc } from './ipc/settings-ipc'
import { registerTaskIpc } from './ipc/task-ipc'
import type { KnowledgeIpcDeps } from './knowledge/knowledge-ipc'
import { ElectronNotificationAdapter } from './notifications/windows-notification'
import { installAppLogger } from './observability/app-logger'
import { installConsoleBridge } from './observability/console-bridge'
import { installCrashGuard } from './observability/crash-guard'
import { JsonlSink } from './observability/jsonl-sink'
import { resolveLogDir } from './observability/log-paths'
import { Logger } from './observability/logger'
import { nodeFileSystem } from './observability/node-fs'
import { createPermissionBroker, type PermissionBroker } from './permission/permission-broker'
import { closeStore, getStore, type SqliteDatabase } from './product-state/database'
import { SqliteEventRepository } from './product-state/event-repository'
import { SqlitePermissionRepository } from './product-state/permission-repository'
import { SqlitePlanRepository } from './product-state/plan-repository'
import { SqliteReminderRepository } from './product-state/reminder-repository'
import { SqliteTaskRepository } from './product-state/task-repository'
import { SqliteToolExecutionRepository } from './product-state/tool-execution-repository'
import {
  createModelSettingsStore,
  getRuntimeStatus,
  requestRuntime,
  restartRuntime,
  startRuntime,
  stopRuntime
} from './runtime/runtime-host'
import { onAgentStream } from './runtime/stream-fanout'
import { fireReminder, type FireOutcome } from './scheduler/fire-reminder'
import { recoverReminders } from './scheduler/recover-reminders'
import { ReminderTimerService } from './scheduler/reminder-timer'
import { AGENT_PROFILE_FILE_NAME, createAgentProfileStore } from './settings/agent-profile'
import { APPEARANCE_FILE_NAME, createAppearanceStore } from './settings/appearance'
import {
  createExternalAgentSettings,
  EXTERNAL_AGENT_SETTINGS_FILE
} from './settings/external-agent-settings'
import { configureUserDataPath } from './settings/user-data'
import type { WorkspaceIpcDeps } from './settings/workspace-ipc'
import {
  ensureWorkspaceState,
  loadWorkspaceState,
  WORKSPACE_FILE_NAME
} from './settings/workspace-store'
import { assembleWorkingMemoryPrompt } from './tasks/memory-context'
import { reconcileOrphanTasks } from './tasks/reconcile'
import { waitForExternalTurn } from './tasks/run-external-turn'
import type { RunTaskDeps } from './tasks/run-task'
import type { RunWorkflowDeps } from './tasks/run-workflow'
import { applySystemAppearance } from './theme/theme-ipc'
import { realVerificationPorts } from './verification/ports'
import { verifyTaskCompletion } from './verification/verify-task'
import { initVikingStore, resolveVikingStoreRoot } from './viking/viking-store'

configureUserDataPath(app)

const PRELOAD_PATH = join(__dirname, '../preload/index.js')
const PERMISSION_NOTICE_CHANNEL = 'personal-agent:permission-notice'
const AGENT_STREAM_CHANNEL = 'personal-agent:agent-stream'
const APPEARANCE_CHANGED_CHANNEL = 'personal-agent:appearance-changed'

// null = 库没打开，批准通道不可用。
let permissionBroker: PermissionBroker | null = null
let reminderTimer: ReminderTimerService | null = null

function broadcastPermissionNotice(notice: PermissionNotice): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(PERMISSION_NOTICE_CHANNEL, notice)
    }
  }
}

function broadcastAgentStream(notice: AgentStreamNotice): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(AGENT_STREAM_CHANNEL, notice)
    }
  }
}

function broadcastAppearance(appearance: AppearanceView): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(APPEARANCE_CHANGED_CHANNEL, appearance)
    }
  }
}

// 系统窗控钮与窗口底色跟着主题走：这两个是 OS 绘制的部分，CSS 管不到。
function applyThemeToWindows(theme: EffectiveTheme): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.setBackgroundColor(WINDOW_BACKGROUNDS[theme])
      if (process.platform === 'win32') {
        win.setTitleBarOverlay({ ...TITLE_BAR_OVERLAYS[theme], height: 40 })
      }
    } catch (err) {
      console.warn('[main] 应用窗口主题失败:', err)
    }
  }
}

/** 应用并广播：窗口层（底色 + 窗控钮）与渲染层（class + token）必须同帧对齐。 */
function applyAppearance(appearance: AppearanceView): void {
  nativeTheme.themeSource = appearance.preference
  applyThemeToWindows(appearance.effective)
  broadcastAppearance(appearance)
}

function createWindow(theme: EffectiveTheme): void {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth: 720,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'linux' ? 'default' : 'hidden',
    backgroundColor: WINDOW_BACKGROUNDS[theme],
    ...(process.platform === 'win32'
      ? { titleBarOverlay: { ...TITLE_BAR_OVERLAYS[theme], height: 40 } }
      : {}),
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: PRELOAD_PATH,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`${THEME_ARGV_PREFIX}${theme}`]
    }
  })

  mainWindow.on('ready-to-show', () => {
    console.log('[main] ready-to-show event fired, showing mainWindow')
    mainWindow.show()
    mainWindow.focus()
  })

  setTimeout(() => {
    if (!mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      console.warn('[main] ready-to-show fallback triggered: forcing mainWindow.show()')
      mainWindow.show()
      mainWindow.focus()
    }
  }, 3000)

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('[main] webContents did-finish-load')
  })

  mainWindow.webContents.on('did-fail-load', (_, errorCode, errorDescription, validatedURL) => {
    console.error('[main] webContents did-fail-load:', errorCode, errorDescription, validatedURL)
  })

  mainWindow.webContents.on('render-process-gone', (_, details) => {
    console.error('[main] render-process-gone:', details)
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.personalagent.app')

  // 日志系统必须早于其它初始化：App 启动阶段的崩溃/启动失败也要能被记录。
  const logDir = resolveLogDir(app.getPath('userData'))
  const logSink = new JsonlSink({
    dir: logDir,
    fs: nodeFileSystem,
    onError: (error) => {
      process.stderr.write(`[logs] 写入失败: ${String(error)}\n`)
    }
  })
  const appLogger = new Logger({ sink: logSink, sessionId: randomUUID() })
  installAppLogger(appLogger)
  installCrashGuard({ logger: appLogger, process })
  installConsoleBridge(appLogger)
  app.on('before-quit', () => {
    logSink.close()
  })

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

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const agentProfileStore = createAgentProfileStore({
    filePath: join(app.getPath('userData'), AGENT_PROFILE_FILE_NAME)
  })
  const agentSettings = createExternalAgentSettings(
    join(app.getPath('userData'), EXTERNAL_AGENT_SETTINGS_FILE)
  )

  const workspaceFilePath = join(app.getPath('userData'), WORKSPACE_FILE_NAME)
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
    filePath: join(app.getPath('userData'), APPEARANCE_FILE_NAME)
  })
  const themeDeps = {
    store: appearanceStore,
    systemPrefersDark: () => nativeTheme.shouldUseDarkColors,
    apply: applyAppearance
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

  try {
    const store = getStore()
    permissionBroker = createPermissionBroker({
      permissions: new SqlitePermissionRepository(store),
      events: new SqliteEventRepository(store),
      notify: broadcastPermissionNotice
    })
  } catch (err) {
    console.error('[permission] broker 构造失败，批准通道不可用', err)
  }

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

  const modelSettingsStore = createModelSettingsStore()
  const initialModelSettings = modelSettingsStore.load()
  if (initialModelSettings?.tavilyApiKey && !process.env.TAVILY_API_KEY) {
    process.env.TAVILY_API_KEY = initialModelSettings.tavilyApiKey
  }
  if (initialModelSettings?.tavilyEndpoint && !process.env.TAVILY_ENDPOINT) {
    process.env.TAVILY_ENDPOINT = initialModelSettings.tavilyEndpoint
  }

  const knowledgeDeps: KnowledgeIpcDeps = {
    request: requestRuntime,
    selectFiles: () =>
      dialog.showOpenDialog({
        title: '选择入库文档',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: '知识库文档', extensions: ['pdf', 'md', 'txt'] }]
      })
  }

  registerSettingsIpc(ipcMain, {
    logDir,
    appLogger,
    downloadsDir: () => app.getPath('downloads'),
    knowledgeDeps,
    modelSettingsStore,
    restartRuntime,
    workspaceIpcDeps,
    agentProfileStore,
    agentSettings,
    themeDeps
  })
  registerTaskIpc(ipcMain, {
    runWorkflowDeps,
    getPermissionBroker: () => permissionBroker,
    requestRuntime,
    executeCapability,
    getRuntimeStatus,
    getDb,
    upsertMany,
    findAll
  })
  registerConversationIpc(ipcMain, { agentSettings, runTaskDeps })
  registerBotIpc(ipcMain)

  nativeTheme.on('updated', () => applySystemAppearance(themeDeps))
  onAgentStream(broadcastAgentStream)

  const initialAppearance = toAppearanceView(
    appearanceStore.load(),
    nativeTheme.shouldUseDarkColors
  )
  nativeTheme.themeSource = initialAppearance.preference

  createWindow(initialAppearance.effective)

  void startRuntime()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      const current = toAppearanceView(appearanceStore.load(), nativeTheme.shouldUseDarkColors)
      createWindow(current.effective)
    }
  })
})

let isQuitting = false
app.on('before-quit', (event) => {
  if (isQuitting) return
  event.preventDefault()
  isQuitting = true
  reminderTimer?.dispose()
  void stopRuntime()
    .finally(waitForExternalTurn)
    .finally(() => permissionBroker?.dispose())
    .finally(() => closeDb())
    .finally(() => closeStore())
    .finally(() => closePgPool())
    .finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
