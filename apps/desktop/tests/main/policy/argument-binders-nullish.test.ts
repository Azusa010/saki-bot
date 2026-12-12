import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ERROR_CODE } from '@personal-agent/protocol'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bindArguments } from '../../../src/main/policy/argument-binders'

let workspaceDir: string

beforeEach(async () => {
  workspaceDir = await mkdtemp(join(tmpdir(), 'pa-bind-nullish-'))
  vi.stubEnv('PERSONAL_AGENT_WORKSPACE_DIR', workspaceDir)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(workspaceDir, { recursive: true, force: true })
})

describe('bindArguments：跨插件可选参数传 null 容错', () => {
  it('filesystem_list 可选 path / pattern 为 null 时正常通过', async () => {
    const out = await bindArguments('filesystem_list', {
      rootId: 'workspace',
      path: null,
      pattern: null
    })
    expect(out).toEqual({
      ok: true,
      bound: { args: { rootId: 'workspace' }, paths: {} }
    })
  })

  it('filesystem_list 必填 rootId 为 null 时仍返回 INVALID_ARGUMENT', async () => {
    const out = await bindArguments('filesystem_list', { rootId: null })
    expect(out.ok).toBe(false)
    if (!out.ok) {
      expect(out.code).toBe(ERROR_CODE.INVALID_ARGUMENT)
    }
  })

  it('terminal_execute 可选 cwd / timeoutMs / expected_cwd_exists 为 null 时正常通过', async () => {
    const out = await bindArguments('terminal_execute', {
      command: 'echo ok',
      cwd: null,
      timeoutMs: null,
      expected_cwd_exists: null
    })
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(out.bound.args).toEqual({ command: 'echo ok' })
    }
  })

  it('read_document 可选 pageEnd 为 null 时正常通过', async () => {
    await writeFile(join(workspaceDir, 'sample.txt'), 'hello')
    const out = await bindArguments('read_document', {
      path: join(workspaceDir, 'sample.txt'),
      pageEnd: null
    })
    expect(out.ok).toBe(true)
  })
})
