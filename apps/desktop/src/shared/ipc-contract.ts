import type {
  AgentStreamParams,
  ERROR_CODE,
  KnowledgeMode,
  PdfEntry,
  ResetCircuitBreakerResult,
  RunTaskResult,
  SummaryFact
} from '@personal-agent/protocol'
import type { RUNTIME_ERROR_CODE } from '../main/runtime/error-code'
import type { SETTINGS_ERROR_CODE } from '../main/settings/error-code'

export type { ResetCircuitBreakerResult }

type KnowledgeIpcFailure = { ok: false; message: string }
export type KnowledgeImportIpcResult =
  import('@personal-agent/protocol').KnowledgeImportResult | KnowledgeIpcFailure
export type KnowledgeListIpcResult =
  import('@personal-agent/protocol').KnowledgeListResult | KnowledgeIpcFailure
export type KnowledgeSearchIpcResult =
  import('@personal-agent/protocol').KnowledgeSearchResult | KnowledgeIpcFailure
import type {
  ExecutionEventRecord,
  MessageRole,
  PermissionDecision,
  PermissionNotice,
  PermissionRecord,
  PermissionViewState,
  PlanRecord,
  PlanStep,
  TaskRecord,
  TaskStatus,
  TaskTimeline
} from './domain'
import type { AppearanceView, ThemePreference } from './theme'
import type { AgentEngineId, ExternalAgentId } from './agent-engines'

export type { AppearanceView, ThemePreference }

export type { PdfEntry, SummaryFact }

export type { ExecutionEventRecord, PlanRecord, PlanStep, TaskRecord, TaskStatus, TaskTimeline }

export type { PermissionDecision, PermissionRecord, PermissionViewState }

export type { PermissionNotice }

export type AgentStreamNotice = AgentStreamParams

export type RuntimeState = 'stopped' | 'starting' | 'ready' | 'crashed'

export interface RuntimeStatus {
  state: RuntimeState
  detail?: string
}

export type WireErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE]

export type RuntimeErrorCode = (typeof RUNTIME_ERROR_CODE)[keyof typeof RUNTIME_ERROR_CODE]
export type SettingsErrorCode = (typeof SETTINGS_ERROR_CODE)[keyof typeof SETTINGS_ERROR_CODE]
export type IpcErrorCode = WireErrorCode | RuntimeErrorCode | SettingsErrorCode

export type ListPdfsResult =
  { ok: true; entries: PdfEntry[] } | { ok: false; code: IpcErrorCode; message: string }

/** 侧栏历史会话列表的数据源：全量任务，按创建时间升序。只读，不写库。 */
export type ListTasksResult =
  { ok: true; tasks: TaskRecord[] } | { ok: false; code: IpcErrorCode; message: string }

export interface IndexedPdfEntry extends PdfEntry {
  rootId: string
  firstSeenAt: string
  lastSeenAt: string
}

export type IndexedPdfsResult =
  { ok: true; entries: IndexedPdfEntry[] } | { ok: false; code: IpcErrorCode; message: string }

export type RunTaskIpcResult =
  | {
      ok: true
      taskId: string
      status: RunTaskResult['status']
      reply?: string
      facts?: SummaryFact[]
      reason?: string
    }
  | { ok: false; code: IpcErrorCode; message: string }

export type ConversationTurnResult =
  RunTaskIpcResult | { ok: true; taskId: string; status: 'cancelled'; reason: string }

export type SendMessageIpcResult = ConversationTurnResult & { conversationId: string }

export interface ConversationSendInput {
  conversationId: string | null
  text: unknown
  botId?: string | null
  engineId?: AgentEngineId
}

export interface ExternalAgentSetting {
  id: ExternalAgentId
  name: string
  path: string | null
  source: 'settings' | 'environment' | 'detected' | null
  status: 'ready' | 'missing' | 'adapter-needed' | 'invalid'
  hint?: string
}

export interface CustomExternalAgentInput {
  name: string
  args: string[]
}

export type ExternalAgentSettingsResult =
  { ok: true; engines: ExternalAgentSetting[] } | { ok: false; message: string }

export interface RunWorkflowInput {
  workflowId: string
  inputs?: Record<string, unknown>
}

export type RunWorkflowIpcResult = RunTaskIpcResult

export type TimelineIpcResult =
  { ok: true; timeline: TaskTimeline | null } | { ok: false; code: IpcErrorCode; message: string }

/** repeated=true 表示这条早就有结论了，本次点击没产生任何副作用。
 *  UI 不能把它当失败：结论与用户点的一致，只是来晚了。 */
export type PermissionRespondResult =
  | { ok: true; permission: PermissionRecord; repeated: boolean }
  | { ok: false; code: IpcErrorCode; message: string }

/** state 是投影值，含 expired。库里只有 pending / approved / denied 三种 status */
export type PermissionListResult =
  | { ok: true; entries: { permission: PermissionRecord; state: PermissionViewState }[] }
  | { ok: false; code: IpcErrorCode; message: string }

/** 设置面板能看到的模型配置。**Key 明文不回传**：只给「配没配」的
 *  布尔值，面板显示「已配置，留空保持不变」。 */
export interface ModelSettingsView {
  apiKeySet: boolean
  model: string | null
  baseUrl: string | null
  apiProtocol: 'responses' | 'chat_completions' | null
  typesafeApiKeySet: boolean
  typesafeModel: string | null
  typesafeBaseUrl: string | null
  contextWindow: number | null
  mineruApiUrl: string | null
  mineruApiKeySet: boolean
  bgeM3Path: string | null
  bgeRerankerPath: string | null
  proposerModel: string | null
  reviewerModel: string | null
  postgresHost: string | null
  postgresPort: number | null
  postgresUser: string | null
  postgresDatabase: string | null
  postgresPasswordSet: boolean
  vikingStoreRoot: string | null
  tavilyApiKeySet: boolean
  tavilyEndpoint: string | null
  sidecarModel: string | null
  sidecarBaseUrl: string | null
  sidecarApiKeySet: boolean
  sidecarJevModel: string | null
  sidecarJevBaseUrl: string | null
  sidecarJevApiKeySet: boolean
}

export type GetModelSettingsResult =
  { ok: true; settings: ModelSettingsView } | { ok: false; code: IpcErrorCode; message: string }

/** 字段语义：不给 = 保持不变；model / baseUrl 传 null = 清空；
 *  apiKey 空串 = 保持不变，清空走显式的 clearApiKey。
 *  TypeSafe 与 MinerU 字段遵循相同语义。 */
export interface SetModelSettingsInput {
  model?: string | null
  baseUrl?: string | null
  apiKey?: string
  clearApiKey?: boolean
  apiProtocol?: 'responses' | 'chat_completions' | null
  typesafeApiKey?: string
  clearTypesafeApiKey?: boolean
  typesafeModel?: string | null
  typesafeBaseUrl?: string | null
  contextWindow?: number | null
  mineruApiUrl?: string | null
  mineruApiKey?: string
  clearMineruApiKey?: boolean
  bgeM3Path?: string | null
  bgeRerankerPath?: string | null
  proposerModel?: string | null
  reviewerModel?: string | null
  postgresHost?: string | null
  postgresPort?: number | null
  postgresUser?: string | null
  postgresPassword?: string
  clearPostgresPassword?: boolean
  postgresDatabase?: string | null
  vikingStoreRoot?: string | null
  tavilyApiKey?: string
  clearTavilyApiKey?: boolean
  tavilyEndpoint?: string | null
  sidecarModel?: string | null
  sidecarBaseUrl?: string | null
  sidecarApiKey?: string
  clearSidecarApiKey?: boolean
  sidecarJevModel?: string | null
  sidecarJevBaseUrl?: string | null
  sidecarJevApiKey?: string
  clearSidecarJevApiKey?: boolean
}

/** applied 区分「已经重启生效」与「有任务在跑、留到下次启动」——两种都算保存成功，
 *  界面文案不能把它说成失败。 */
export type SetModelSettingsResult =
  | { ok: true; applied: 'restarted' | 'on-next-restart' }
  | { ok: false; code: IpcErrorCode; message: string }

export interface ConversationSummary {
  id: string
  title: string
  updatedAt: string
  engineId?: ExternalAgentId
  archivedAt?: string
}

export interface SetConversationArchivedInput {
  conversationId: string
  archived: boolean
}

export type SetConversationArchivedResult =
  | { ok: true; conversation: ConversationSummary }
  | { ok: false; code: IpcErrorCode; message: string }
export interface BotView {
  id: string
  name: string
  avatar: string
  persona: string
  conversationId: string
  isDefault: boolean
  description: string
  createdAt: string
  updatedAt: string
}

export interface MessageView {
  seq: number
  id: string
  role: MessageRole
  text: string
  taskId: string | null
  createdAt: string
  timeline: TaskTimeline | null
}

export type ListConversationsResult =
  | {
      ok: true
      conversations: ConversationSummary[]
      externalEngines?: ExternalAgentId[]
      externalEngineLabels?: Partial<Record<ExternalAgentId, string>>
    }
  | { ok: false; code: IpcErrorCode; message: string }

export type ListBotsResult =
  { ok: true; bots: BotView[] } | { ok: false; code: IpcErrorCode; message: string }

export type GetBotResult =
  { ok: true; bot: BotView } | { ok: false; code: IpcErrorCode; message: string }

export type CreateBotResult =
  { ok: true; bot: BotView } | { ok: false; code: IpcErrorCode; message: string }

export type UpdateBotResult =
  { ok: true; bot: BotView } | { ok: false; code: IpcErrorCode; message: string }

export type GetConversationResult =
  { ok: true; messages: MessageView[] } | { ok: false; code: IpcErrorCode; message: string }

export interface CreateBotInput {
  name: string
  avatar: string
  persona: string
  description: string
  createdAt: string
  updatedAt: string
}

export interface UpdateBotInput {
  id: string
  name?: string
  avatar?: string
  persona?: string
  description?: string
  updatedAt: string
}

// 定义助手视图形状
export interface AgentProfileView {
  name: string
  persona: string
  reasoningSummary: boolean
}

export type GetAgentProfileResult =
  { ok: true; profile: AgentProfileView } | { ok: false; code: IpcErrorCode; message: string }

export interface SetAgentProfileInput {
  name?: string
  persona?: string
  reasoningSummary?: boolean
}

export type SetAgentProfileResult =
  { ok: true; profile: AgentProfileView } | { ok: false; code: IpcErrorCode; message: string }

// ====== 外观（主题）======
// preference 是用户的持久化选择，effective 是主进程按 nativeTheme 解析后的生效值。
// 切换立即生效并落盘，不参与「保存设置」那条提交链（改主题不该重启 runtime）。

export type GetAppearanceResult =
  { ok: true; appearance: AppearanceView } | { ok: false; code: IpcErrorCode; message: string }

export interface SetAppearanceInput {
  preference: ThemePreference
}

export type SetAppearanceResult = GetAppearanceResult

// ====== 错误日志（可观测性）======
// 观测性错误码自成一套（OBSERVABILITY_*），与 IpcErrorCode 不共用联合类型。

export interface LogRecordView {
  schemaVersion: number
  id: string
  ts: string
  level: string
  source: string
  event: string
  code?: string
  message: string
  stack?: string
  fingerprint: string
  sessionId: string
  taskId?: string
  traceId?: string
  durationMs?: number
  context?: Record<string, unknown>
}

export interface LogGroupView {
  fingerprint: string
  level: string
  source: string
  event: string
  message: string
  count: number
  firstTs: string
  lastTs: string
  sampleId: string
  taskId?: string
}

export interface LogsListParams {
  limit?: number
  minLevel?: string
  source?: string
}

export interface LogsGroupParams {
  minLevel?: string
  days?: number
}

export interface LogsReportInput {
  event: string
  message: string
  level?: string
  stack?: string
  taskId?: string
  context?: Record<string, unknown>
}

export type ListLogsIpcResult =
  { ok: true; records: LogRecordView[] } | { ok: false; code: string; message: string }

export type GroupLogsIpcResult =
  { ok: true; groups: LogGroupView[] } | { ok: false; code: string; message: string }

export type ExportLogsIpcResult =
  { ok: true; path: string } | { ok: false; code: string; message: string }

export type ClearLogsIpcResult =
  { ok: true; deleted: number } | { ok: false; code: string; message: string }

// ---------- 工作区选择 ----------

/** 侧栏与设置页共用的工作区视图。路径均为正斜杠绝对路径。 */
export interface WorkspaceView {
  /** 当前激活的工作区（写链路默认落点、终端 cwd、技能发现根） */
  current: string
  /** 首启创建的智能体家目录（~/.saki-bot），仅用于展示与定位 */
  home: string
  /** 历史选过的工作区书签，最近选择在前；current 恒在列表中 */
  bookmarks: string[]
}

export type ChooseWorkspaceResult =
  { ok: true; view: WorkspaceView; changed: boolean } | { ok: false; code: string; message: string }

export type WorkspaceMutateResult =
  { ok: true; view: WorkspaceView } | { ok: false; code: string; message: string }

// ---------- IPC 通道契约映射（Preload / Renderer 单一事实来源） ----------

export interface IpcInvokeMap {
  'personal-agent:runtime-status': { args: []; result: RuntimeStatus }
  'personal-agent:list-pdfs': { args: [rootId: 'workspace']; result: ListPdfsResult }
  'personal-agent:indexed-pdfs': { args: []; result: IndexedPdfsResult }
  'personal-agent:knowledge-import': {
    args: [input: { mode: KnowledgeMode; force: boolean }]
    result: KnowledgeImportIpcResult
  }
  'personal-agent:knowledge-list': { args: []; result: KnowledgeListIpcResult }
  'personal-agent:knowledge-search': {
    args: [input: { query: string; mode?: KnowledgeMode }]
    result: KnowledgeSearchIpcResult
  }
  'personal-agent:list-tasks': { args: []; result: ListTasksResult }
  'personal-agent:list-conversations': { args: []; result: ListConversationsResult }
  'personal-agent:get-conversation': {
    args: [conversationId: string]
    result: GetConversationResult
  }
  'personal-agent:set-conversation-archived': {
    args: [input: SetConversationArchivedInput]
    result: SetConversationArchivedResult
  }
  'personal-agent:send-message': {
    args: [input: ConversationSendInput]
    result: SendMessageIpcResult
  }
  'personal-agent:cancel-external-turn': { args: [taskId: string]; result: boolean }
  'personal-agent:list-bots': { args: []; result: ListBotsResult }
  'personal-agent:get-bot': { args: [botId: string]; result: GetBotResult }
  'personal-agent:create-bot': { args: [input: CreateBotInput]; result: CreateBotResult }
  'personal-agent:update-bot': { args: [input: UpdateBotInput]; result: UpdateBotResult }
  'personal-agent:get-timeline': { args: [taskId: string | null]; result: TimelineIpcResult }
  'personal-agent:permission-respond': {
    args: [permissionId: string, decision: PermissionDecision]
    result: PermissionRespondResult
  }
  'personal-agent:list-permissions': { args: [taskId: string]; result: PermissionListResult }
  'personal-agent:get-model-settings': { args: []; result: GetModelSettingsResult }
  'personal-agent:set-model-settings': {
    args: [input: SetModelSettingsInput]
    result: SetModelSettingsResult
  }
  'personal-agent:workspace-get': { args: []; result: WorkspaceView }
  'personal-agent:workspace-choose': { args: []; result: ChooseWorkspaceResult }
  'personal-agent:workspace-switch': { args: [dir: string]; result: ChooseWorkspaceResult }
  'personal-agent:workspace-remove-bookmark': { args: [dir: string]; result: WorkspaceMutateResult }
  'personal-agent:get-agent-profile': { args: []; result: GetAgentProfileResult }
  'personal-agent:set-agent-profile': {
    args: [input: SetAgentProfileInput]
    result: SetAgentProfileResult
  }
  'personal-agent:external-agents-get': { args: []; result: ExternalAgentSettingsResult }
  'personal-agent:external-agent-choose': {
    args: [id: ExternalAgentId]
    result: ExternalAgentSettingsResult
  }
  'personal-agent:external-agent-add': {
    args: [input: CustomExternalAgentInput]
    result: ExternalAgentSettingsResult
  }
  'personal-agent:external-agent-clear': {
    args: [id: ExternalAgentId]
    result: ExternalAgentSettingsResult
  }
  'personal-agent:run-workflow': { args: [input: RunWorkflowInput]; result: RunWorkflowIpcResult }
  'personal-agent:reset-circuit-breaker': {
    args: [taskId: string, reason?: string]
    result: ResetCircuitBreakerResult
  }
  'personal-agent:get-appearance': { args: []; result: GetAppearanceResult }
  'personal-agent:set-appearance': {
    args: [input: SetAppearanceInput]
    result: SetAppearanceResult
  }
  'personal-agent:logs:list': { args: [params?: LogsListParams]; result: ListLogsIpcResult }
  'personal-agent:logs:groups': { args: [params?: LogsGroupParams]; result: GroupLogsIpcResult }
  'personal-agent:logs:export': { args: [params?: { days?: number }]; result: ExportLogsIpcResult }
  'personal-agent:logs:clear': { args: []; result: ClearLogsIpcResult }
  'personal-agent:logs:open-dir': { args: []; result: string }
  'personal-agent:logs:report': {
    args: [input: LogsReportInput]
    result: { ok: true; dropped?: boolean }
  }
}
