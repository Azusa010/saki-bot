import {
  BookOpen,
  Bot,
  Cpu,
  Database,
  FileText,
  FileWarning,
  Globe,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  ShieldCheck,
  Sun
} from 'lucide-react'
import type {
  ModelSettingsView,
  SetModelSettingsInput,
  ThemePreference,
  WorkspaceView
} from '../../../../shared/ipc-contract'

export type SettingsTab =
  | 'appearance'
  | 'profile'
  | 'model'
  | 'engines'
  | 'sidecar'
  | 'knowledge'
  | 'storage'
  | 'typesafe'
  | 'mineru'
  | 'tavily'
  | 'logs'

export interface NavItem {
  group: '助手' | '数据' | '连接'
  id: SettingsTab
  label: string
  description: string
  icon: typeof Bot
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'appearance',
    group: '助手',
    label: '外观主题',
    description: '浅色 / 深色 / 跟随系统',
    icon: Palette
  },
  {
    id: 'profile',
    group: '助手',
    label: '助手人设',
    description: '称呼与口吻设定',
    icon: Bot
  },
  {
    id: 'model',
    group: '助手',
    label: '通用大模型',
    description: 'OpenAI 兼容接口',
    icon: KeyRound
  },
  {
    id: 'engines',
    group: '助手',
    label: '执行引擎',
    description: '自动检测与自定义 ACP 引擎',
    icon: Cpu
  },
  {
    id: 'sidecar',
    group: '助手',
    label: 'Sidecar 安全审查',
    description: '独立模型与 Jev 门控防护',
    icon: ShieldCheck
  },
  {
    id: 'knowledge',
    group: '数据',
    label: '知识库与 RAG',
    description: 'Embedding, Reranker 与评审',
    icon: BookOpen
  },
  {
    id: 'storage',
    group: '数据',
    label: '存储与维基',
    description: 'PostgreSQL 与 Viking 存储',
    icon: Database
  },
  {
    id: 'typesafe',
    group: '助手',
    label: 'TypeSafe AI',
    description: 'Jev 决策模型与 API',
    icon: Cpu
  },
  {
    id: 'mineru',
    group: '数据',
    label: 'MinerU 解析',
    description: 'PDF 高精度版面识别',
    icon: FileText
  },
  {
    id: 'tavily',
    group: '连接',
    label: '联网搜索',
    description: 'Tavily 搜索 API 与端点',
    icon: Globe
  },
  {
    id: 'logs',
    group: '数据',
    label: '错误日志',
    description: '按指纹归组的报错与导出',
    icon: FileWarning
  }
]

export interface ThemeOption {
  value: ThemePreference
  label: string
  hint: string
  icon: typeof Sun
}

export const THEME_OPTIONS: ThemeOption[] = [
  { value: 'light', label: '浅色', hint: '白底深字', icon: Sun },
  { value: 'dark', label: '深色', hint: '近黑底浅字', icon: Moon },
  { value: 'system', label: '跟随系统', hint: '随操作系统切换', icon: Monitor }
]

export interface SettingsFormValues {
  model: string
  baseUrl: string
  apiKey: string
  apiProtocol: 'responses' | 'chat_completions'
  contextWindow: string
  typesafeModel: string
  typesafeBaseUrl: string
  typesafeApiKey: string
  mineruApiUrl: string
  mineruApiKey: string
  bgeM3Path: string
  bgeRerankerPath: string
  proposerModel: string
  reviewerModel: string
  postgresHost: string
  postgresPort: string
  postgresUser: string
  postgresPassword: string
  postgresDatabase: string
  vikingStoreRoot: string
  tavilyApiKey: string
  tavilyEndpoint: string
  sidecarModel: string
  sidecarBaseUrl: string
  sidecarApiKey: string
  sidecarJevModel: string
  sidecarJevBaseUrl: string
  sidecarJevApiKey: string
  name: string
  persona: string
  reasoningSummary: boolean
}

export type SettingsFieldChange = <K extends keyof SettingsFormValues>(
  key: K,
  value: SettingsFormValues[K]
) => void

export interface SettingsTabFormProps {
  values: SettingsFormValues
  onChange: SettingsFieldChange
  modelView: ModelSettingsView
}

export interface ProfileTabProps {
  values: SettingsFormValues
  onChange: SettingsFieldChange
  workspaceView: WorkspaceView | null
  workspaceError: string | null
  onChooseWorkspace: () => void
}

export interface AppearanceTabProps {
  themePreference: ThemePreference
  themeSaving: boolean
  onThemeChange: (preference: ThemePreference) => Promise<void>
}

export interface ClearSecretAction {
  tab: SettingsTab
  isSet: (m: ModelSettingsView) => boolean
  label: string
  patch: SetModelSettingsInput
}

export const CLEAR_SECRET_ACTIONS: ClearSecretAction[] = [
  { tab: 'model', isSet: (m) => m.apiKeySet, label: '清除已存 Key', patch: { clearApiKey: true } },
  {
    tab: 'sidecar',
    isSet: (m) => m.sidecarApiKeySet,
    label: '清除 Sidecar Key',
    patch: { clearSidecarApiKey: true }
  },
  {
    tab: 'sidecar',
    isSet: (m) => m.sidecarJevApiKeySet,
    label: '清除 Jev Key',
    patch: { clearSidecarJevApiKey: true }
  },
  {
    tab: 'typesafe',
    isSet: (m) => m.typesafeApiKeySet,
    label: '清除 TypeSafe Key',
    patch: { clearTypesafeApiKey: true }
  },
  {
    tab: 'mineru',
    isSet: (m) => m.mineruApiKeySet,
    label: '清除 MinerU Key',
    patch: { clearMineruApiKey: true }
  },
  {
    tab: 'tavily',
    isSet: (m) => m.tavilyApiKeySet,
    label: '清除 Tavily Key',
    patch: { clearTavilyApiKey: true }
  },
  {
    tab: 'storage',
    isSet: (m) => m.postgresPasswordSet,
    label: '清除数据库密码',
    patch: { clearPostgresPassword: true }
  }
]
