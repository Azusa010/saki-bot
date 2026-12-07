import type { BuiltinExternalAgentId } from '../../shared/agent-engines'

interface LaunchProfile {
  commands: readonly string[]
  args: readonly string[]
  packages?: readonly string[]
  adapterFor?: readonly string[]
  fallback?: { commands: readonly string[]; args: readonly string[] }
  hint?: string
}

// Command names and ACP arguments follow the vendors' documentation and ACPX's agent table.
export const CLI_PROFILES: Record<BuiltinExternalAgentId, LaunchProfile> = {
  opencode: { commands: ['opencode'], args: ['acp'], packages: ['@opencode/cli', 'opencode-ai'] },
  codex: {
    commands: ['codex-acp'],
    args: [],
    packages: ['@agentclientprotocol/codex-acp', '@zed-industries/codex-acp'],
    adapterFor: ['codex'],
    hint: '需要 Codex ACP 适配器 · npm install -g @agentclientprotocol/codex-acp'
  },
  claude: {
    commands: ['claude-agent-acp', 'claude-code-acp'],
    args: [],
    packages: ['@agentclientprotocol/claude-agent-acp', '@zed-industries/claude-code-acp'],
    adapterFor: ['claude'],
    hint: '需要 Claude Agent ACP 适配器 · npm install -g @agentclientprotocol/claude-agent-acp'
  },
  gemini: { commands: ['gemini'], args: ['--acp'], packages: ['@google/gemini-cli'] },
  copilot: { commands: ['copilot'], args: ['--acp', '--stdio'], packages: ['@github/copilot'] },
  cursor: {
    commands: ['cursor-agent'],
    args: ['acp'],
    hint: '如果终端命令叫 agent，可选择 Cursor CLI 的启动文件。'
  },
  qwen: { commands: ['qwen'], args: ['--acp'], packages: ['@qwen-code/qwen-code'] },
  cline: { commands: ['cline'], args: ['--acp'], packages: ['cline'] },
  codebuddy: {
    commands: ['codebuddy'],
    args: ['--acp'],
    packages: ['@tencent-ai/codebuddy-code']
  },
  zcode: {
    commands: ['zcode-acp-server'],
    args: [],
    packages: ['zcode-acp-server'],
    adapterFor: ['zcode'],
    hint: '通过社区 zcode-acp-server 适配器连接。'
  },
  aider: {
    commands: ['aider-acp'],
    args: [],
    adapterFor: ['aider'],
    hint: '通过社区 aider-acp 连接，可手动选择编译后的 dist/index.js。'
  },
  aiderdesk: {
    commands: ['aiderdesk'],
    args: ['acp'],
    packages: ['@aiderdesk/aiderdesk']
  },
  'deepseek-harness': {
    commands: ['dsh'],
    args: ['--profile', 'acp'],
    packages: ['@deepseek-ai/dsh']
  },
  qoder: { commands: ['qoder', 'qodercli'], args: ['--acp'], packages: ['@qoder-ai/qodercli'] },
  kiro: { commands: ['kiro-cli', 'kiro-cli-chat'], args: ['acp'] },
  antigravity: {
    commands: ['agy'],
    args: ['acp'],
    fallback: {
      commands: ['agy_acp_server.exe', 'agy_acp_server.par'],
      args: process.platform === 'linux' ? [`--uid=${process.getuid?.() ?? ''}`] : []
    },
    hint: '请安装支持 ACP 的 Google Antigravity CLI（agy），或选择独立 ACP Server。'
  },
  pi: {
    commands: ['pi-acp'],
    args: [],
    packages: ['pi-acp'],
    adapterFor: ['pi'],
    hint: '需要 Pi ACP 适配器 · npm install -g pi-acp'
  },
  droid: { commands: ['droid'], args: ['exec', '--output-format', 'acp'] },
  auggie: { commands: ['auggie'], args: ['--acp'], packages: ['@augmentcode/auggie'] },
  amp: {
    commands: ['amp-acp'],
    args: [],
    adapterFor: ['amp'],
    hint: '需要独立的 Amp ACP 适配器。'
  },
  kimi: { commands: ['kimi'], args: ['acp'] },
  'grok-build': { commands: ['grok'], args: ['agent', 'stdio'] },
  openclaw: { commands: ['openclaw'], args: ['acp'], packages: ['openclaw'] },
  goose: { commands: ['goose'], args: ['acp'] },
  kilocode: { commands: ['kilo'], args: ['acp'], packages: ['@kilocode/cli'] },
  iflow: { commands: ['iflow'], args: ['--experimental-acp'], packages: ['@iflow-ai/iflow-cli'] },
  trae: { commands: ['traecli'], args: ['acp', 'serve'] },
  junie: { commands: ['junie'], args: ['--acp=true'] },
  devin: { commands: ['devin'], args: ['acp'] },
  'fast-agent': { commands: ['fast-agent-acp'], args: [] },
  ante: { commands: ['ante'], args: ['acp'] },
  fx: { commands: ['fx'], args: ['acp'] },
  mcode: { commands: ['mcode'], args: ['acp'] },
  mux: { commands: ['mux'], args: ['acp'], packages: ['mux'] },
  octomind: { commands: ['octomind'], args: ['acp', 'developer:general'] },
  poolside: { commands: ['pool'], args: ['acp'] },
  zeroclaw: { commands: ['zeroclaw'], args: ['acp'] }
}
