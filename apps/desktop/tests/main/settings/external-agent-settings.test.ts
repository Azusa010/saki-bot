import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createExternalAgentDiscovery } from '../../../src/main/settings/external-agent-discovery'
import {
  createExternalAgentSettings,
  EXTERNAL_AGENT_SETTINGS_FILE,
  type ExternalAgentSettings
} from '../../../src/main/settings/external-agent-settings'

let directory: string | undefined

function isolatedStore(filePath: string): ExternalAgentSettings {
  return createExternalAgentSettings(
    filePath,
    { PATH: dirname(process.execPath), SAKI_OPENCODE_ACP: process.env.SAKI_OPENCODE_ACP },
    directory
  )
}

function setup(): string {
  directory = mkdtempSync(join(tmpdir(), 'saki-agent-settings-'))
  vi.stubEnv('SAKI_OPENCODE_ACP', '')
  vi.stubEnv('SAKI_CODEX_ACP', '')
  return join(directory, EXTERNAL_AGENT_SETTINGS_FILE)
}

afterEach(() => {
  vi.unstubAllEnvs()
  if (directory && dirname(realpathSync(directory)) === realpathSync(tmpdir())) {
    rmSync(directory, { recursive: true, force: true })
  }
  directory = undefined
})

describe('external agent settings', () => {
  it('persists the selected program and adds it to the conversation engine list', async () => {
    const file = setup()
    const store = isolatedStore(file)
    expect(store.active().ids).toEqual([])
    const pick = vi.fn(async () => process.execPath)
    expect(await store.choose('opencode', pick)).toMatchObject({
      ok: true,
      engines: expect.arrayContaining([
        expect.objectContaining({ id: 'opencode', path: process.execPath, source: 'settings' })
      ])
    })
    expect(pick).toHaveBeenCalledTimes(1)
    const reloaded = isolatedStore(file)
    expect(reloaded.launch('opencode')).toEqual([process.execPath, 'acp'])
    expect(reloaded.active().ids).toEqual(['opencode'])
  })

  it('launches the selected Codex ACP npm entry with the installed Node executable', async () => {
    const store = isolatedStore(setup())
    const entry = join(directory!, 'index.js')
    writeFileSync(entry, '')
    vi.stubEnv('PATH', dirname(process.execPath))
    expect(await store.choose('codex', async () => entry)).toMatchObject({ ok: true })
    expect(store.launch('codex')).toEqual([process.execPath, entry])
  })

  it('gives saved settings precedence and restores the environment after clearing', async () => {
    const file = setup()
    vi.stubEnv('SAKI_OPENCODE_ACP', JSON.stringify([process.execPath, 'legacy']))
    const store = isolatedStore(file)
    await store.choose('opencode', async () => process.execPath)
    expect(store.launch('opencode')).toEqual([process.execPath, 'acp'])
    expect(store.clear('opencode')).toMatchObject({
      ok: true,
      engines: expect.arrayContaining([
        expect.objectContaining({ id: 'opencode', path: process.execPath, source: 'environment' })
      ])
    })
    expect(store.launch('opencode')).toEqual([process.execPath, 'legacy'])
  })

  it('keeps existing settings when the picker is cancelled or returns an invalid path', async () => {
    const store = isolatedStore(setup())
    await store.choose('opencode', async () => process.execPath)
    const cancelled = vi.fn(async () => undefined)
    expect(await store.choose('opencode', cancelled)).toEqual(store.get())
    expect(cancelled).toHaveBeenCalledWith('OpenCode', process.execPath)
    expect(await store.choose('opencode', async () => 'opencode')).toMatchObject({ ok: false })
    expect(await store.choose('opencode', async () => directory)).toMatchObject({ ok: false })
    expect(await store.choose('unknown', cancelled)).toMatchObject({ ok: false })
    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(store.launch('opencode')).toEqual([process.execPath, 'acp'])
  })

  it('keeps both edits if the user completes two picks in reverse order', async () => {
    const store = isolatedStore(setup())
    const first = Promise.withResolvers<string>()
    const second = Promise.withResolvers<string>()
    const openCode = store.choose('opencode', () => first.promise)
    const codex = store.choose('codex', () => second.promise)
    second.resolve(process.execPath)
    expect(await codex).toMatchObject({ ok: true })
    first.resolve(process.execPath)
    expect(await openCode).toMatchObject({ ok: true })
    expect(store.active().ids).toEqual(['opencode', 'codex'])
  })

  it('autofills native CLIs and reports a detected CLI that lacks its ACP adapter', () => {
    const file = setup()
    const tools = join(directory!, 'bin')
    mkdirSync(tools)
    const extension = process.platform === 'win32' ? '.exe' : ''
    const opencode = join(tools, 'opencode' + extension)
    const deepseek = join(tools, 'dsh' + extension)
    const codex = join(tools, 'codex' + extension)
    for (const executable of [opencode, deepseek, codex]) {
      writeFileSync(executable, '', { mode: 0o755 })
    }
    const settings = createExternalAgentSettings(file, { PATH: tools }, directory)
    expect(settings.get()).toMatchObject({
      ok: true,
      engines: expect.arrayContaining([
        expect.objectContaining({
          id: 'opencode',
          status: 'ready',
          source: 'detected',
          path: opencode
        }),
        expect.objectContaining({ id: 'codex', status: 'adapter-needed', path: codex })
      ])
    })
    expect(settings.active().ids).toEqual(['opencode', 'deepseek-harness'])
    expect(settings.launch('deepseek-harness')).toEqual([deepseek, '--profile', 'acp'])
    expect(settings.launch('codex')).toBeUndefined()
  })

  it('detects native agy and prefers it over a standalone ACP server earlier on PATH', () => {
    const file = setup()
    const legacyDir = join(directory!, 'legacy')
    const nativeDir = join(directory!, 'native')
    mkdirSync(legacyDir)
    mkdirSync(nativeDir)
    const standalone = join(
      legacyDir,
      process.platform === 'win32' ? 'agy_acp_server.exe' : 'agy_acp_server.par'
    )
    const agy = join(nativeDir, process.platform === 'win32' ? 'agy.exe' : 'agy')
    writeFileSync(standalone, '', { mode: 0o755 })
    writeFileSync(agy, '', { mode: 0o755 })
    const settings = createExternalAgentSettings(
      file,
      { PATH: [legacyDir, nativeDir].join(delimiter) },
      directory
    )
    expect(settings.get()).toMatchObject({
      ok: true,
      engines: expect.arrayContaining([
        expect.objectContaining({
          id: 'antigravity',
          status: 'ready',
          source: 'detected',
          path: agy
        })
      ])
    })
    expect(settings.active().ids).toContain('antigravity')
    expect(settings.launch('antigravity')).toEqual([agy, 'acp'])
  })

  it('finds agy in the default installation folder without PATH', () => {
    const file = setup()
    const localAppData = join(directory!, 'AppData', 'Local')
    const windows = process.platform === 'win32'
    const agy = windows
      ? join(localAppData, 'agy', 'bin', 'agy.exe')
      : join(directory!, '.local', 'bin', 'agy')
    mkdirSync(dirname(agy), { recursive: true })
    writeFileSync(agy, '', { mode: 0o755 })
    const settings = createExternalAgentSettings(file, { LOCALAPPDATA: localAppData }, directory)
    expect(settings.launch('antigravity')).toEqual([agy, 'acp'])
  })

  it('preserves the registry server arguments for detected and previously saved paths', async () => {
    const file = setup()
    const windows = process.platform === 'win32'
    const standalone = join(directory!, windows ? 'agy_acp_server.exe' : 'agy_acp_server.par')
    const renamed = join(directory!, windows ? 'legacy.exe' : 'legacy')
    const agy = join(directory!, windows ? 'agy.EXE' : 'agy')
    for (const path of [standalone, renamed]) writeFileSync(path, '', { mode: 0o755 })
    const settings = createExternalAgentSettings(file, { PATH: directory }, directory)
    const legacyArgs = process.platform === 'linux' ? [`--uid=${process.getuid?.() ?? ''}`] : []
    expect(settings.launch('antigravity')).toEqual([standalone, ...legacyArgs])
    writeFileSync(file, JSON.stringify({ version: 1, paths: { antigravity: renamed } }))
    writeFileSync(agy, '', { mode: 0o755 })
    expect(settings.launch('antigravity')).toEqual([renamed, ...legacyArgs])
    expect(await settings.choose('antigravity', async () => agy)).toMatchObject({ ok: true })
    expect(settings.launch('antigravity')).toEqual([agy, 'acp'])
  })

  it('resolves an installed npm adapter to its package entry without running a shell shim', () => {
    const file = setup()
    const prefix = join(directory!, 'npm')
    const adapter = join(prefix, 'node_modules', '@agentclientprotocol', 'codex-acp')
    const script = join(adapter, 'dist', 'index.js')
    mkdirSync(dirname(script), { recursive: true })
    writeFileSync(
      join(adapter, 'package.json'),
      JSON.stringify({
        name: '@agentclientprotocol/codex-acp',
        bin: { 'codex-acp': 'dist/index.js' }
      })
    )
    writeFileSync(script, '')
    const settings = createExternalAgentSettings(
      file,
      {
        PATH: [prefix, dirname(process.execPath)].join(delimiter)
      },
      directory
    )
    expect(settings.launch('codex')).toEqual([process.execPath, script])
    expect(settings.active().ids).toContain('codex')
  })

  it('ignores project-local executables during automatic discovery', () => {
    setup()
    const name = process.platform === 'win32' ? 'opencode.exe' : 'opencode'
    writeFileSync(join(directory!, name), '', { mode: 0o755 })
    const discovery = createExternalAgentDiscovery({ PATH: directory }, directory, [directory!])
    expect(discovery.detect('opencode').found).toBeUndefined()
  })

  it('registers, reloads and removes custom ACP profiles with literal arguments', async () => {
    const file = setup()
    const settings = isolatedStore(file)
    const input = { name: 'My ACP', args: ['--stdio', 'one argument with spaces'] }
    const pick = async (): Promise<string> => process.execPath
    expect(await settings.add(input, pick, async () => false)).toMatchObject({ ok: true })
    expect(settings.active().ids).toEqual([])
    const confirm = vi.fn(async () => true)
    expect(await settings.add(input, pick, confirm)).toMatchObject({ ok: true })
    expect(confirm).toHaveBeenCalledWith('My ACP', [process.execPath, ...input.args])
    const reloaded = isolatedStore(file)
    const [id] = reloaded.active().ids
    expect(id).toMatch(/^custom-[a-f0-9]{32}$/)
    expect(reloaded.active().labels[id]).toBe('My ACP')
    expect(reloaded.launch(id)).toEqual([process.execPath, ...input.args])
    expect(reloaded.clear(id)).toMatchObject({ ok: true })
    expect(reloaded.launch(id)).toBeUndefined()
  })
})
