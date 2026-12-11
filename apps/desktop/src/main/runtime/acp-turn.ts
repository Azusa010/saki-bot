import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { join } from 'node:path'
import { z } from 'zod'
import type { ExternalAgentId } from '../../shared/agent-engines'
import {
  readExternalAgentEnvironment,
  type ExternalAgentLaunch
} from '../settings/external-agent-settings'

const MAX_FRAME = 1024 * 1024
const MAX_REPLY = 256 * 1024
const HANDSHAKE_TIMEOUT = 20_000
const CLOSE_GRACE_MS = 1250

const inheritedVariables = new Set([
  'PATH',
  'SYSTEMROOT',
  'WINDIR',
  'SYSTEMDRIVE',
  'COMSPEC',
  'PATHEXT',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'HOME',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'TEMP',
  'TMP',
  'TMPDIR',
  'LANG',
  'LC_ALL',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_CACHE_HOME',
  'XDG_STATE_HOME',
  'DISPLAY',
  'WAYLAND_DISPLAY',
  'DBUS_SESSION_BUS_ADDRESS',
  'SSH_AUTH_SOCK',
  'SHELL',
  'USER',
  'LOGNAME',
  'TERM',
  'COLORTERM',
  'CODEX_HOME',
  'CODEX_PATH',
  'OPENCODE_CONFIG'
])

export interface AcpSession {
  sessionId: string
  cwd: string
}

export interface AcpTurnInput {
  agentId: ExternalAgentId
  launch?: ExternalAgentLaunch
  session?: AcpSession
  cwd: string
  text: string
  signal: AbortSignal
  onSession: (session: AcpSession) => void
  onReply: (delta: string) => void
}

const id = z.union([z.string(), z.number()])
const envelope = z.object({
  jsonrpc: z.literal('2.0'),
  id: id.optional(),
  method: z.string().optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.object({ code: z.number() }).optional()
})
const initialize = z.object({
  protocolVersion: z.literal(1),
  agentCapabilities: z
    .object({
      loadSession: z.boolean().optional(),
      sessionCapabilities: z.object({ resume: z.object({}).optional() }).optional()
    })
    .default({})
})
const newSession = z.object({ sessionId: z.string().min(1).max(1024) })
const promptResult = z.object({ stopReason: z.string() })
const replyUpdate = z.object({
  sessionId: z.string(),
  update: z.object({
    sessionUpdate: z.literal('agent_message_chunk'),
    content: z.object({ type: z.literal('text'), text: z.string() })
  })
})
const permissionRequest = z.object({
  sessionId: z.string(),
  options: z.array(z.object({ kind: z.string(), optionId: z.string() }))
})

class AcpProcess {
  private buffer = ''
  private requestId = 0
  private failure: Error | undefined
  private pending:
    | {
        id: number
        resolve: (result: unknown) => void
        reject: (error: Error) => void
      }
    | undefined
  private exited = false
  sessionId: string | undefined
  prompting = false
  reply = ''

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly onReply: (delta: string) => void,
    private readonly authRequiredMessage: string
  ) {
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => this.receive(chunk))
    child.stderr.resume()
    child.stdin.on('error', () => this.fail(new Error('外部引擎输入通道已关闭')))
    child.once('error', (error: NodeJS.ErrnoException) =>
      this.fail(new Error(`外部引擎启动失败（${error.code ?? 'spawn'}）`))
    )
    child.once('close', (code) => {
      this.exited = true
      this.fail(new Error(`外部引擎已退出（${code ?? 'signal'}）`))
    })
  }

  async request(method: string, params: unknown, signal: AbortSignal): Promise<unknown> {
    if (this.failure) throw this.failure
    signal.throwIfAborted()
    const requestId = ++this.requestId
    const onAbort = (): void => {
      if (this.prompting && this.sessionId) {
        this.write({ method: 'session/cancel', params: { sessionId: this.sessionId } })
      }
      this.fail(new Error('外部引擎请求已取消或超时'))
    }
    try {
      return await new Promise((resolve, reject) => {
        this.pending = { id: requestId, resolve, reject }
        signal.addEventListener('abort', onAbort, { once: true })
        this.write({ id: requestId, method, params })
      })
    } finally {
      signal.removeEventListener('abort', onAbort)
      this.pending = undefined
    }
  }

  async close(): Promise<void> {
    if (this.exited) return
    this.child.stdin.end()
    await this.waitForClose()
    const { pid, exitCode, signalCode } = this.child
    if (!this.exited && pid !== undefined && exitCode === null && signalCode === null) {
      this.terminate(pid)
      await this.waitForClose()
    }
    this.child.stdout.destroy()
    this.child.stderr.destroy()
  }

  private async waitForClose(): Promise<void> {
    if (this.exited) return
    await new Promise<void>((resolve) => {
      const finish = (): void => {
        clearTimeout(timer)
        this.child.removeListener('close', finish)
        resolve()
      }
      const timer = setTimeout(finish, CLOSE_GRACE_MS)
      this.child.once('close', finish)
    })
  }

  private terminate(pid: number): void {
    if (process.platform === 'win32') {
      const systemRoot = process.env.SystemRoot ?? 'C:\\Windows'
      const killer = spawn(
        join(systemRoot, 'System32', 'taskkill.exe'),
        ['/PID', String(pid), '/T', '/F'],
        { windowsHide: true, stdio: 'ignore' }
      )
      const terminateDirectly = (): void => {
        if (this.child.exitCode === null && this.child.signalCode === null) this.child.kill()
      }
      killer.once('error', terminateDirectly)
      killer.once('exit', (code) => {
        if (code !== 0) terminateDirectly()
      })
      return
    }
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      this.child.kill('SIGKILL')
    }
  }

  private write(fields: Record<string, unknown>): void {
    if (this.child.stdin.writable) {
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...fields }) + '\n')
    }
  }

  private fail(error: Error): void {
    this.failure ??= error
    this.pending?.reject(this.failure)
  }

  private receive(chunk: string): void {
    if (this.failure) return
    this.buffer += chunk
    let end = this.buffer.indexOf('\n')
    while (end >= 0 && !this.failure) {
      if (end > MAX_FRAME) break
      const line = this.buffer.slice(0, end).trim()
      this.buffer = this.buffer.slice(end + 1)
      if (line) this.receiveLine(line)
      end = this.buffer.indexOf('\n')
    }
    if (this.buffer.length > MAX_FRAME) this.fail(new Error('ACP 消息超过大小限制'))
  }

  private receiveLine(line: string): void {
    let json: unknown
    try {
      json = JSON.parse(line)
    } catch {
      this.fail(new Error('外部引擎返回了无效的 ACP 消息'))
      return
    }
    const parsed = envelope.safeParse(json)
    if (!parsed.success) {
      this.fail(new Error('外部引擎返回了无效的 ACP 消息'))
      return
    }
    const message = parsed.data
    if (message.method) {
      if (message.id !== undefined) this.replyToRequest(message)
      else if (message.method === 'session/update') this.update(message.params)
    } else if (this.pending && message.id === this.pending.id) {
      if (message.error) {
        const code = message.error.code
        this.fail(new Error(code === -32000 ? this.authRequiredMessage : `ACP 请求失败（${code}）`))
      } else {
        this.pending.resolve(message.result)
      }
    }
  }

  private replyToRequest(message: z.infer<typeof envelope>): void {
    if (message.method === 'session/request_permission') {
      const permission = permissionRequest.safeParse(message.params)
      const reject =
        permission.success && permission.data.sessionId === this.sessionId
          ? permission.data.options.find((option) => option.kind === 'reject_once')
          : undefined
      const outcome = reject
        ? { outcome: 'selected', optionId: reject.optionId }
        : { outcome: 'cancelled' }
      this.write({ id: message.id, result: { outcome } })
      return
    }
    this.write({ id: message.id, error: { code: -32601, message: 'Method not supported' } })
  }

  private update(params: unknown): void {
    if (!this.prompting) return
    const result = replyUpdate.safeParse(params)
    if (!result.success || result.data.sessionId !== this.sessionId) return
    const text = result.data.update.content.text
    if (!text) return
    if (this.reply.length + text.length > MAX_REPLY) {
      this.fail(new Error('外部引擎回复超过大小限制'))
      return
    }
    this.reply += text
    this.onReply(text)
  }
}

export async function runAcpTurn(
  input: AcpTurnInput
): Promise<{ reply: string; cancelled: boolean }> {
  const launch = input.launch ?? readExternalAgentEnvironment(input.agentId)
  if (!launch) throw new Error('未配置外部引擎')
  input.signal.throwIfAborted()
  const [command, ...args] = launch
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => inheritedVariables.has(name.toUpperCase()))
  )
  const child = spawn(command, args, {
    cwd: input.cwd,
    env,
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32'
  })
  const authRequiredMessage =
    input.agentId === 'antigravity' && args[0] === 'acp'
      ? 'Antigravity 需要登录。请在终端运行 agy acp --login，完成后重试。'
      : '外部引擎需要登录'
  const acp = new AcpProcess(child, input.onReply, authRequiredMessage)
  try {
    const startupSignal = AbortSignal.any([input.signal, AbortSignal.timeout(HANDSHAKE_TIMEOUT)])
    const handshake = initialize.parse(
      await acp.request(
        'initialize',
        {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: { name: 'saki-bot', version: '1.0.0' }
        },
        startupSignal
      )
    )
    const sessionParams = { cwd: input.cwd, mcpServers: [] }
    if (input.session) {
      const { sessionId } = input.session
      const capabilities = handshake.agentCapabilities
      if (capabilities.sessionCapabilities?.resume !== undefined) {
        await acp.request('session/resume', { ...sessionParams, sessionId }, startupSignal)
      } else if (capabilities.loadSession) {
        await acp.request('session/load', { ...sessionParams, sessionId }, startupSignal)
      } else {
        throw new Error('外部引擎当前版本不支持恢复会话')
      }
      acp.sessionId = sessionId
    } else {
      const { sessionId } = newSession.parse(
        await acp.request('session/new', sessionParams, startupSignal)
      )
      input.onSession({ sessionId, cwd: input.cwd })
      acp.sessionId = sessionId
    }
    acp.prompting = true
    const { stopReason } = promptResult.parse(
      await acp.request(
        'session/prompt',
        {
          sessionId: acp.sessionId,
          prompt: [{ type: 'text', text: input.text }]
        },
        input.signal
      )
    )
    acp.prompting = false
    if (stopReason === 'cancelled') return { reply: acp.reply, cancelled: true }
    if (stopReason !== 'end_turn') throw new Error(`外部引擎提前停止（${stopReason.slice(0, 64)}）`)
    if (!acp.reply.trim()) throw new Error('外部引擎未返回回复正文')
    return { reply: acp.reply, cancelled: false }
  } finally {
    await acp.close()
  }
}
