import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  migrate,
  openProductState,
  type SqliteDatabase
} from '../../../src/main/product-state/database'
import { SqliteConversationRepository } from '../../../src/main/product-state/conversation-repository'
import { SqliteMessageRepository } from '../../../src/main/product-state/message-repository'
import { SqliteTaskRepository } from '../../../src/main/product-state/task-repository'
import {
  createExternalAgentSettings,
  readExternalAgentEnvironment,
  type ExternalAgentSettings
} from '../../../src/main/settings/external-agent-settings'
import { MIGRATIONS } from '../../../src/main/product-state/migrations'
import { onAgentStream } from '../../../src/main/runtime/stream-fanout'
import { buildHistory } from '../../../src/main/tasks/history'
import { cancelExternalTurn, runExternalTurn } from '../../../src/main/tasks/run-external-turn'
import { sendMessage, type SendMessageDeps } from '../../../src/main/tasks/send-message'

const fixture = resolve('tests/fixtures/acp-agent.cjs')
let directory: string | undefined
let db: SqliteDatabase | undefined

afterEach(() => {
  db?.close()
  db = undefined
  if (directory && dirname(realpathSync(directory)) === realpathSync(tmpdir())) {
    rmSync(directory, { recursive: true, force: true })
  }
  directory = undefined
  vi.unstubAllEnvs()
})

function configure(mode: string, ...args: string[]): void {
  const launch = JSON.stringify([process.execPath, fixture, mode, ...args])
  vi.stubEnv('SAKI_OPENCODE_ACP', launch)
  vi.stubEnv('SAKI_CODEX_ACP', launch)
}

function wire(store: SqliteDatabase, settings?: ExternalAgentSettings): SendMessageDeps {
  return {
    conversations: new SqliteConversationRepository(store),
    messages: new SqliteMessageRepository(store),
    buildHistory,
    runTask: vi.fn(),
    isExternalEngineAvailable: (id) =>
      (settings ? settings.launch(id) : readExternalAgentEnvironment(id)) !== undefined,
    runExternal: (conversationId, engineId, text) =>
      runExternalTurn(store, conversationId, engineId, text, settings?.launch(engineId))
  }
}

function setup(): string {
  directory = mkdtempSync(join(tmpdir(), 'saki-engine-test-'))
  vi.stubEnv('PERSONAL_AGENT_WORKSPACE_DIR', directory)
  const databaseFile = join(directory, 'state.db')
  db = openProductState(databaseFile)
  migrate(db)
  return databaseFile
}

describe('external engines through sendMessage', () => {
  it('routes a full turn, persists the binding, and resumes after reopening SQLite', async () => {
    const file = setup()
    configure('load')
    let deps = wire(db!)
    const chunks: string[] = []
    const unsubscribe = onAgentStream((notice) => {
      if (notice.kind === 'reply') chunks.push(notice.delta)
    })
    try {
      const first = await sendMessage(
        { conversationId: null, engineId: 'opencode', text: 'first' },
        deps
      )
      expect(first).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: first' })
      expect(deps.runTask).not.toHaveBeenCalled()
      expect(deps.conversations.findById(first.conversationId)?.engineId).toBe('opencode')
      expect(deps.conversations.findByBotId('bot-default')?.engineId).toBeUndefined()
      expect(db!.prepare('SELECT session_id FROM external_agent_sessions').get()).toEqual({
        session_id: 'fixture-session'
      })
      db!.close()
      db = openProductState(file)
      expect(migrate(db)).toEqual([])
      deps = wire(db)
      const follow = await sendMessage(
        { conversationId: first.conversationId, text: 'follow' },
        deps
      )
      expect(follow).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: follow' })
      expect(chunks).toEqual(['Agent: ', 'first', 'Agent: ', 'follow'])
      expect(
        deps.messages.listByConversation(first.conversationId).map((message) => message.text)
      ).toEqual(['first', 'Agent: first', 'follow', 'Agent: follow'])
      const mismatch = await sendMessage(
        {
          conversationId: first.conversationId,
          engineId: 'codex',
          text: 'wrong engine'
        },
        deps
      )
      expect(mismatch).toMatchObject({ ok: false, message: expect.stringContaining('已绑定') })
      expect(deps.messages.listByConversation(first.conversationId)).toHaveLength(4)
    } finally {
      unsubscribe()
    }
  })

  it('uses the advertised resume method and keeps the Codex binding separate', async () => {
    setup()
    configure('resume')
    const deps = wire(db!)
    const first = await sendMessage(
      { conversationId: null, engineId: 'codex', text: 'first' },
      deps
    )
    expect(first).toMatchObject({ ok: true, status: 'completed' })
    const second = await sendMessage({ conversationId: first.conversationId, text: 'second' }, deps)
    expect(second).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: second' })
    expect(deps.conversations.findById(first.conversationId)?.engineId).toBe('codex')
  })

  it('uses the launcher picked in Settings for a normal conversation', async () => {
    setup()
    vi.stubEnv('PATH', dirname(process.execPath))
    configure('auth')
    const settings = createExternalAgentSettings(join(directory!, 'external-agents.json'))
    expect(await settings.choose('codex', async () => fixture)).toMatchObject({ ok: true })
    const result = await sendMessage(
      { conversationId: null, engineId: 'codex', text: 'from settings' },
      wire(db!, settings)
    )
    expect(result).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: from settings' })
  })

  it('executes a registered custom ACP CLI and persists its engine ID with the reply', async () => {
    setup()
    vi.stubEnv('PATH', dirname(process.execPath))
    const settings = createExternalAgentSettings(
      join(directory!, 'external-agents.json'),
      { PATH: dirname(process.execPath) },
      directory
    )
    expect(
      await settings.add(
        { name: 'Fixture ACP', args: ['load'] },
        async () => fixture,
        async () => true
      )
    ).toMatchObject({ ok: true })
    const [id] = settings.active().ids
    expect(id).toMatch(/^custom-/)
    const deps = wire(db!, settings)
    const result = await sendMessage({ conversationId: null, engineId: id, text: 'custom' }, deps)
    expect(result).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: custom' })
    expect(deps.conversations.findById(result.conversationId)?.engineId).toBe(id)
  })

  it('upgrades v12 bindings and keeps existing messages and ACP sessions intact', () => {
    directory = mkdtempSync(join(tmpdir(), 'saki-engine-upgrade-'))
    db = openProductState(join(directory, 'old.db'))
    migrate(
      db,
      MIGRATIONS.filter((migration) => migration.version <= 12)
    )
    const conversation = 'c-bot-default'
    db.prepare('UPDATE conversations SET engine_id = ? WHERE id = ?').run('opencode', conversation)
    db.prepare('INSERT INTO external_agent_sessions VALUES (?, ?, ?)').run(
      conversation,
      'old-session',
      directory
    )
    const messages = new SqliteMessageRepository(db)
    messages.append({
      id: 'old-message',
      conversationId: conversation,
      role: 'user',
      text: 'keep this message',
      taskId: null,
      createdAt: new Date().toISOString()
    })
    expect(migrate(db)).toEqual(
      MIGRATIONS.filter((migration) => migration.version > 12).map((migration) => migration.version)
    )
    expect(new SqliteConversationRepository(db).findById(conversation)?.engineId).toBe('opencode')
    expect(db.prepare('SELECT session_id FROM external_agent_sessions').get()).toEqual({
      session_id: 'old-session'
    })
    expect(messages.listByConversation(conversation)[0]?.text).toBe('keep this message')
  })

  it('rejects an external tool approval without granting access', async () => {
    setup()
    configure('permission')
    const result = await sendMessage(
      { conversationId: null, engineId: 'codex', text: 'review' },
      wire(db!)
    )
    expect(result).toMatchObject({ ok: true, status: 'completed', reply: 'declined' })
  })

  it('launches with an allowlisted environment', async () => {
    setup()
    vi.stubEnv('SAKI_TEST_PRIVATE_TOKEN', 'fixture-secret')
    configure('environment')
    const result = await sendMessage(
      { conversationId: null, engineId: 'opencode', text: 'hello' },
      wire(db!)
    )
    expect(result).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: hello' })
  })

  it('keeps the native session bound to its original workspace', async () => {
    setup()
    configure('load')
    const deps = wire(db!)
    const first = await sendMessage(
      { conversationId: null, engineId: 'opencode', text: 'first' },
      deps
    )
    expect(first).toMatchObject({ ok: true, status: 'completed' })
    vi.stubEnv('PERSONAL_AGENT_WORKSPACE_DIR', process.cwd())
    const next = await sendMessage({ conversationId: first.conversationId, text: 'next' }, deps)
    expect(next).toMatchObject({ status: 'failed', reason: expect.stringContaining('请先切回') })
  })

  it.each([
    ['exit', '外部引擎已退出（7）'],
    ['auth', '外部引擎需要登录'],
    ['bad-frame', '无效的 ACP 消息']
  ])('records a failure for %s without invoking Saki Core', async (mode, reason) => {
    setup()
    configure(mode)
    const deps = wire(db!)
    const result = await sendMessage(
      { conversationId: null, engineId: 'opencode', text: 'review' },
      deps
    )
    expect(result).toMatchObject({
      ok: true,
      status: 'failed',
      reason: expect.stringContaining(reason)
    })
    if (result.ok)
      expect(new SqliteTaskRepository(db!).findById(result.taskId)?.status).toBe('failed')
    expect(deps.runTask).not.toHaveBeenCalled()
  })

  it('cancels the running turn and releases the task slot', async () => {
    setup()
    const marker = join(directory!, 'cancel-marker')
    configure('cancel', marker)
    let accepted = false
    const unsubscribe = onAgentStream((notice) => {
      if (notice.kind === 'reply') {
        expect(cancelExternalTurn('unknown-task')).toBe(false)
        accepted = cancelExternalTurn(notice.taskId)
      }
    })
    try {
      const deps = wire(db!)
      const result = await sendMessage(
        { conversationId: null, engineId: 'opencode', text: 'review' },
        deps
      )
      expect(accepted).toBe(true)
      expect(result).toMatchObject({ ok: true, status: 'cancelled' })
      expect(readFileSync(marker, 'utf8')).toBe('fixture-session')
      if (result.ok) expect(cancelExternalTurn(result.taskId)).toBe(false)
      configure('load')
      unsubscribe()
      const follow = await sendMessage(
        { conversationId: result.conversationId, text: 'next' },
        deps
      )
      expect(follow).toMatchObject({ ok: true, status: 'completed', reply: 'Agent: next' })
    } finally {
      unsubscribe()
    }
  })

  it('disables an unconfigured engine and validates existing native rows after the migration', async () => {
    setup()
    vi.stubEnv('SAKI_OPENCODE_ACP', JSON.stringify(['opencode', 'acp']))
    const deps = wire(db!)
    const invalid = await sendMessage(
      { conversationId: null, engineId: 'opencode', text: 'review' },
      deps
    )
    expect(invalid).toMatchObject({
      ok: false,
      conversationId: '',
      message: expect.stringContaining('尚未配置')
    })
    expect(deps.conversations.findById('c-bot-default')).toBeTruthy()
    expect(() =>
      db!
        .prepare('UPDATE conversations SET engine_id = ? WHERE id = ?')
        .run('invalid id!', 'c-bot-default')
    ).toThrow()
  })
})
