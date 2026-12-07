import { ChildProcess, spawn } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAcpTurn, type AcpTurnInput } from '../../../src/main/runtime/acp-turn'

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn: vi.fn()
}))

afterEach(() => vi.resetAllMocks())

describe('ACP startup errors', () => {
  it.each<{
    launch: NonNullable<AcpTurnInput['launch']>
    code: number
    reason: string
  }>([
    {
      launch: ['agy.exe', 'acp'],
      code: -32000,
      reason: 'Antigravity 需要登录。请在终端运行 agy acp --login，完成后重试。'
    },
    {
      launch: ['agy.exe', 'acp'],
      code: -32603,
      reason: 'ACP 请求失败（-32603）'
    },
    {
      launch: ['agy_acp_server.exe'],
      code: -32000,
      reason: '外部引擎需要登录'
    }
  ])('reports $reason for $launch', async ({ launch, code, reason }) => {
    const requests: string[] = []
    const child = Object.assign(new ChildProcess(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough()
    })
    child.stdin.on('data', (chunk: Buffer) => {
      const { id, method } = JSON.parse(chunk.toString()) as { id: number; method: string }
      requests.push(method)
      const response =
        method === 'initialize'
          ? { result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } }
          : {
              error: {
                code,
                message: code === -32000 ? 'Authentication required' : 'Internal error'
              }
            }
      child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...response })}\n`)
    })
    child.stdin.once('finish', () => child.emit('close', 0))
    vi.mocked(spawn).mockReturnValueOnce(child)
    const onSession = vi.fn()
    const onReply = vi.fn()

    await expect(
      runAcpTurn({
        agentId: 'antigravity',
        launch,
        cwd: process.cwd(),
        text: 'hello',
        signal: new AbortController().signal,
        onSession,
        onReply
      })
    ).rejects.toThrow(reason)
    expect(requests).toEqual(['initialize', 'session/new'])
    expect(onSession).not.toHaveBeenCalled()
    expect(onReply).not.toHaveBeenCalled()
  })
})
