import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import {
  agentEngineLabel,
  CUSTOM_AGENT_ID_PATTERN,
  EXTERNAL_AGENT_IDS,
  isBuiltinExternalAgentId,
  isExternalAgentId,
  type CustomExternalAgentId,
  type ExternalAgentId
} from '../../shared/agent-engines'
import type { ExternalAgentSetting, ExternalAgentSettingsResult } from '../../shared/ipc-contract'
import { CLI_PROFILES } from './external-agent-catalog'
import {
  createExternalAgentDiscovery,
  isExecutablePath,
  type ExternalAgentLaunch
} from './external-agent-discovery'

export type { ExternalAgentLaunch } from './external-agent-discovery'
export const EXTERNAL_AGENT_SETTINGS_FILE = 'external-agents.json'

const launchArgs = z.tuple([z.string().min(1)], z.string())
const customInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^\p{Cc}\p{Bidi_Control}]+$/u),
  args: z
    .array(
      z
        .string()
        .min(1)
        .max(1024)
        .regex(/^[^\p{Cc}\p{Bidi_Control}]+$/u)
    )
    .max(24)
})
const customProfile = customInput.extend({
  id: z.custom<CustomExternalAgentId>(
    (value) => typeof value === 'string' && CUSTOM_AGENT_ID_PATTERN.test(value)
  ),
  path: z.string().min(1)
})
const storedSchema = z.object({
  version: z.literal(1),
  paths: z.partialRecord(z.enum(EXTERNAL_AGENT_IDS), z.string().min(1)),
  custom: z.array(customProfile).default([])
})
type StoredSettings = z.infer<typeof storedSchema>

export function readExternalAgentEnvironment(
  id: ExternalAgentId,
  env = process.env
): ExternalAgentLaunch | undefined {
  if (!isBuiltinExternalAgentId(id)) return undefined
  const value = env[`SAKI_${id.toUpperCase().replaceAll('-', '_')}_ACP`]
  if (!value) return undefined
  try {
    const parsed = launchArgs.safeParse(JSON.parse(value))
    if (parsed.success && isExecutablePath(parsed.data[0])) return parsed.data
  } catch {
    // Environment overrides are optional.
  }
  return undefined
}

function load(filePath: string): StoredSettings {
  let contents: string
  try {
    contents = readFileSync(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return { version: 1, paths: {}, custom: [] }
    throw error
  }
  return storedSchema.parse(JSON.parse(contents))
}

function save(filePath: string, settings: StoredSettings): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const temporary = `${filePath}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`, { flag: 'wx' })
    renameSync(temporary, filePath)
  } finally {
    rmSync(temporary, { force: true })
  }
}

const failure = (error: unknown): ExternalAgentSettingsResult => ({
  ok: false,
  message: error instanceof Error ? error.message : String(error)
})

type Pick = (name: string, currentPath?: string) => Promise<string | undefined>
type Confirm = (name: string, launch: ExternalAgentLaunch) => Promise<boolean>
interface Route {
  view: ExternalAgentSetting
  launch?: ExternalAgentLaunch
}

export interface ExternalAgentSettings {
  get(): ExternalAgentSettingsResult
  choose(id: unknown, pick: Pick, confirm?: Confirm): Promise<ExternalAgentSettingsResult>
  add(input: unknown, pick: Pick, confirm: Confirm): Promise<ExternalAgentSettingsResult>
  clear(id: unknown): ExternalAgentSettingsResult
  launch(id: ExternalAgentId): ExternalAgentLaunch | undefined
  active(): { ids: ExternalAgentId[]; labels: Partial<Record<ExternalAgentId, string>> }
}

export function createExternalAgentSettings(
  filePath: string,
  env: NodeJS.ProcessEnv = process.env,
  home?: string
): ExternalAgentSettings {
  const route = (
    settings: StoredSettings,
    id: ExternalAgentId,
    discovery: ReturnType<typeof createExternalAgentDiscovery>
  ): Route => {
    const custom = settings.custom.find((item) => item.id === id)
    const name = custom?.name ?? agentEngineLabel(id)
    const base = { id, name }
    const profile = isBuiltinExternalAgentId(id) ? CLI_PROFILES[id] : undefined
    const path = custom?.path ?? (isBuiltinExternalAgentId(id) ? settings.paths[id] : undefined)
    if (path) {
      try {
        return {
          view: { ...base, path, source: 'settings', status: 'ready', hint: profile?.hint },
          launch: isBuiltinExternalAgentId(id)
            ? discovery.fromBuiltinPath(id, path)
            : discovery.fromPath(path, custom?.args ?? [])
        }
      } catch (error) {
        return {
          view: {
            ...base,
            path,
            source: 'settings',
            status: 'invalid',
            hint: String(error instanceof Error ? error.message : error)
          }
        }
      }
    }
    const environment = readExternalAgentEnvironment(id, env)
    if (environment) {
      return {
        view: { ...base, path: environment[0], source: 'environment', status: 'ready' },
        launch: environment
      }
    }
    const detected = isBuiltinExternalAgentId(id) ? discovery.detect(id) : undefined
    if (detected?.found) {
      return {
        view: { ...base, path: detected.found.path, source: 'detected', status: 'ready' },
        launch: detected.found.launch
      }
    }
    return {
      view: {
        ...base,
        path: detected?.baseCli ?? null,
        source: detected?.baseCli ? 'detected' : null,
        status: detected?.baseCli ? 'adapter-needed' : 'missing',
        hint: profile?.hint
      }
    }
  }

  let scanCache: { routes: Route[]; workspace?: string; expiresAt: number } | undefined
  const snapshot = (refresh = false): Route[] => {
    const workspace = env.PERSONAL_AGENT_WORKSPACE_DIR
    if (
      !refresh &&
      scanCache &&
      scanCache.workspace === workspace &&
      scanCache.expiresAt > Date.now()
    ) {
      return scanCache.routes
    }
    scanCache = undefined
    const settings = load(filePath)
    const discovery = createExternalAgentDiscovery(env, home)
    const routes = [...EXTERNAL_AGENT_IDS, ...settings.custom.map((item) => item.id)].map((id) =>
      route(settings, id, discovery)
    )
    scanCache = { routes, workspace, expiresAt: Date.now() + 10_000 }
    return routes
  }
  const get = (): ExternalAgentSettingsResult => {
    try {
      return { ok: true, engines: snapshot(true).map(({ view }) => view) }
    } catch (error) {
      return failure(error)
    }
  }

  return {
    get,
    async choose(id, pick, confirm) {
      if (!isExternalAgentId(id)) return { ok: false, message: '未知的执行引擎。' }
      try {
        const before = load(filePath)
        const custom = before.custom.find((item) => item.id === id)
        if (!custom && !isBuiltinExternalAgentId(id))
          return { ok: false, message: '该引擎已移除。' }
        const discovery = createExternalAgentDiscovery(env, home)
        const current = route(before, id, discovery).view
        const path = await pick(
          current.name,
          current.status === 'ready' ? (current.path ?? undefined) : undefined
        )
        if (path === undefined) return get()
        if (isBuiltinExternalAgentId(id)) {
          discovery.fromBuiltinPath(id, path)
          const settings = load(filePath)
          settings.paths[id] = path
          save(filePath, settings)
        } else if (custom && confirm) {
          const launch = discovery.fromPath(path, custom.args)
          if (await confirm(custom.name, launch)) {
            const settings = load(filePath)
            const entry = settings.custom.find((item) => item.id === id)
            if (entry) {
              entry.path = path
              save(filePath, settings)
            }
          }
        }
        return get()
      } catch (error) {
        return failure(error)
      }
    },
    async add(input, pick, confirm) {
      const result = customInput.safeParse(input)
      if (!result.success)
        return { ok: false, message: '请输入有效的名称。每行一个参数，最多 24 个。' }
      const { name, args } = result.data
      try {
        const path = await pick(name)
        if (path === undefined) return get()
        const launch = createExternalAgentDiscovery(env, home).fromPath(path, args)
        if (!(await confirm(name, launch))) return get()
        const settings = load(filePath)
        settings.custom.push({ id: `custom-${randomUUID().replaceAll('-', '')}`, name, path, args })
        save(filePath, settings)
        return get()
      } catch (error) {
        return failure(error)
      }
    },
    clear(id) {
      if (!isExternalAgentId(id)) return { ok: false, message: '未知的执行引擎。' }
      try {
        const settings = load(filePath)
        if (isBuiltinExternalAgentId(id)) delete settings.paths[id]
        else settings.custom = settings.custom.filter((item) => item.id !== id)
        save(filePath, settings)
        return get()
      } catch (error) {
        return failure(error)
      }
    },
    launch(id) {
      try {
        return route(load(filePath), id, createExternalAgentDiscovery(env, home)).launch
      } catch {
        return undefined
      }
    },
    active() {
      try {
        const routes = snapshot()
        return {
          ids: routes.filter(({ launch }) => launch !== undefined).map(({ view }) => view.id),
          labels: Object.fromEntries(routes.map(({ view }) => [view.id, view.name]))
        }
      } catch {
        return { ids: [], labels: {} }
      }
    }
  }
}
