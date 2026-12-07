export const AGENT_ENGINE_LABELS = {
  saki: 'Saki Core',
  opencode: 'OpenCode',
  codex: 'Codex CLI',
  claude: 'Claude Code',
  gemini: 'Gemini CLI',
  copilot: 'GitHub Copilot CLI',
  cursor: 'Cursor CLI',
  qwen: 'Qwen Code',
  cline: 'Cline CLI',
  codebuddy: 'CodeBuddy Code',
  zcode: 'ZCode',
  aider: 'Aider',
  aiderdesk: 'AiderDesk',
  'deepseek-harness': 'DeepSeek Harness',
  qoder: 'Qoder CLI',
  kiro: 'Kiro CLI',
  antigravity: 'Antigravity',
  pi: 'Pi Coding Agent',
  droid: 'Factory Droid',
  auggie: 'Auggie CLI',
  amp: 'Amp',
  kimi: 'Kimi CLI',
  'grok-build': 'Grok Build',
  openclaw: 'OpenClaw',
  goose: 'Goose',
  kilocode: 'Kilo Code',
  iflow: 'iFlow CLI',
  trae: 'Trae CLI',
  junie: 'Junie CLI',
  devin: 'Devin',
  'fast-agent': 'fast-agent',
  ante: 'Ante',
  fx: 'fx',
  mcode: 'MCode',
  mux: 'Mux',
  octomind: 'Octomind',
  poolside: 'Poolside',
  zeroclaw: 'ZeroClaw'
} as const

export type BuiltinExternalAgentId = Exclude<keyof typeof AGENT_ENGINE_LABELS, 'saki'>
export type CustomExternalAgentId = `custom-${string}`
export type ExternalAgentId = BuiltinExternalAgentId | CustomExternalAgentId
export type AgentEngineId = 'saki' | ExternalAgentId

export const EXTERNAL_AGENT_IDS = Object.keys(AGENT_ENGINE_LABELS).filter(
  (id): id is BuiltinExternalAgentId => id !== 'saki'
)

export function isBuiltinExternalAgentId(value: unknown): value is BuiltinExternalAgentId {
  return typeof value === 'string' && value !== 'saki' && Object.hasOwn(AGENT_ENGINE_LABELS, value)
}

export const CUSTOM_AGENT_ID_PATTERN = /^custom-[a-f0-9]{32}$/

export function isCustomExternalAgentId(value: unknown): value is CustomExternalAgentId {
  return typeof value === 'string' && CUSTOM_AGENT_ID_PATTERN.test(value)
}

export function isExternalAgentId(value: unknown): value is ExternalAgentId {
  return isBuiltinExternalAgentId(value) || isCustomExternalAgentId(value)
}

export function agentEngineLabel(
  id: AgentEngineId,
  labels?: Partial<Record<ExternalAgentId, string>>
): string {
  if (id === 'saki') return AGENT_ENGINE_LABELS.saki
  if (isCustomExternalAgentId(id)) return labels?.[id] ?? '自定义 ACP'
  return AGENT_ENGINE_LABELS[id]
}
