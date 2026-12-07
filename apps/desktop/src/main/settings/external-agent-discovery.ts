import {
  accessSync,
  closeSync,
  constants,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  statSync
} from 'node:fs'
import { homedir } from 'node:os'
import {
  basename,
  delimiter,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep
} from 'node:path'
import type { BuiltinExternalAgentId } from '../../shared/agent-engines'
import { CLI_PROFILES } from './external-agent-catalog'

export type ExternalAgentLaunch = [string, ...string[]]

const windows = process.platform === 'win32'
export const NODE_ENTRY_EXTENSIONS = ['.js', '.cjs', '.mjs']

export function isExecutablePath(path: string): boolean {
  return isAbsolute(path) && (!windows || extname(path).toLowerCase() === '.exe')
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function hasNodeShebang(path: string): boolean {
  const fd = openSync(path, 'r')
  try {
    const buffer = Buffer.alloc(256)
    const bytes = readSync(fd, buffer, 0, buffer.length, 0)
    return /^#![^\r\n]*\bnode(?:\.exe)?\b/.test(buffer.toString('utf8', 0, bytes))
  } finally {
    closeSync(fd)
  }
}

function canExecute(path: string): boolean {
  if (!isExecutablePath(path) || !isFile(path)) return false
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function realOrResolved(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

function contains(root: string, path: string): boolean {
  const fromRoot = relative(root, path)
  return !isAbsolute(fromRoot) && fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`)
}

function absoluteList(paths: Array<string | undefined>): string[] {
  return [
    ...new Set(
      paths.flatMap((path) => {
        const unquoted = path?.trim().replace(/^"(.*)"$/, '$1')
        return unquoted && isAbsolute(unquoted) ? [unquoted] : []
      })
    )
  ]
}

function inDirectory(root: string | undefined, ...parts: string[]): string | undefined {
  return root && isAbsolute(root) ? join(root, ...parts) : undefined
}

interface FoundLaunch {
  path: string
  launch: ExternalAgentLaunch
}

export interface ExternalAgentDiscovery {
  detect(id: BuiltinExternalAgentId): { found?: FoundLaunch; baseCli?: string }
  fromPath(path: string, args: readonly string[]): ExternalAgentLaunch
  fromBuiltinPath(id: BuiltinExternalAgentId, path: string): ExternalAgentLaunch
}

export function createExternalAgentDiscovery(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
  projectRoots: readonly string[] = [process.cwd(), env.PERSONAL_AGENT_WORKSPACE_DIR ?? '']
): ExternalAgentDiscovery {
  const appData = env.APPDATA
  const localAppData = env.LOCALAPPDATA
  const npmPrefix = env.NPM_CONFIG_PREFIX ?? env.npm_config_prefix
  const pathEntries = (env.PATH ?? env.Path ?? '').split(delimiter)
  const blocked = projectRoots.filter(isAbsolute).map(realOrResolved)
  const isOutsideProjects = (path: string): boolean => {
    const actual = realOrResolved(path)
    return !blocked.some((root) => contains(root, actual))
  }
  const binaryDirs = absoluteList([
    ...pathEntries,
    inDirectory(home, '.local', 'bin'),
    inDirectory(home, 'bin'),
    inDirectory(home, '.cargo', 'bin'),
    inDirectory(home, '.bun', 'bin'),
    inDirectory(appData, 'npm'),
    inDirectory(localAppData, 'Microsoft', 'WinGet', 'Links'),
    inDirectory(env.ProgramFiles, 'nodejs'),
    inDirectory(npmPrefix, windows ? '.' : 'bin')
  ]).filter((path) => !path.split(/[\\/]/).includes('node_modules') && isOutsideProjects(path))
  const npmRoots = absoluteList([
    inDirectory(appData, 'npm', 'node_modules'),
    inDirectory(home, '.bun', 'install', 'global', 'node_modules'),
    inDirectory(npmPrefix, 'node_modules'),
    inDirectory(npmPrefix, 'lib', 'node_modules'),
    ...binaryDirs.flatMap((dir) => [
      join(dir, 'node_modules'),
      join(dirname(dir), 'lib', 'node_modules')
    ])
  ]).filter(isOutsideProjects)

  const findCommand = (commands: readonly string[]): string | undefined => {
    for (const dir of binaryDirs) {
      for (const command of commands) {
        const name = windows && !extname(command) ? `${command}.exe` : command
        const candidate = join(dir, name)
        if (canExecute(candidate) && isOutsideProjects(candidate)) return candidate
      }
    }
    return undefined
  }

  function findBaseCli(commands: readonly string[]): string | undefined {
    const native = findCommand(commands)
    if (native || !windows) return native
    for (const dir of binaryDirs) {
      for (const command of commands) {
        const shim = join(dir, `${command}.cmd`)
        if (isFile(shim) && isOutsideProjects(shim)) return shim
      }
    }
    return undefined
  }

  const fromPath = (path: string, args: readonly string[]): ExternalAgentLaunch => {
    if (NODE_ENTRY_EXTENSIONS.includes(extname(path).toLowerCase())) {
      if (!isAbsolute(path) || !isFile(path)) throw new Error('找不到 Node.js 启动脚本。')
      const node = findCommand(['node'])
      if (!node) throw new Error('找不到 Node.js，请将它加入 PATH，或选择独立可执行文件。')
      return [node, path, ...args]
    }
    if (!canExecute(path))
      throw new Error('请选择可执行文件。Windows 上请选择 .exe 或 Node.js 入口。')
    return [path, ...args]
  }

  const findPackage = (id: BuiltinExternalAgentId): FoundLaunch | undefined => {
    const profile = CLI_PROFILES[id]
    for (const root of npmRoots) {
      for (const name of profile.packages ?? []) {
        const directory = join(root, name)
        try {
          const pkg = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')) as {
            name?: unknown
            bin?: string | Record<string, unknown>
          }
          if (pkg.name !== name || !isOutsideProjects(directory)) continue
          const direct =
            id === 'opencode'
              ? join(directory, 'bin', windows ? 'opencode.exe' : 'opencode')
              : undefined
          if (
            direct &&
            canExecute(direct) &&
            contains(realOrResolved(directory), realOrResolved(direct))
          ) {
            return { path: direct, launch: [direct, ...profile.args] }
          }
          const bins = pkg.bin
          const bin =
            typeof bins === 'string'
              ? bins
              : profile.commands
                  .map((command) => bins?.[command])
                  .find((path) => typeof path === 'string')
          if (typeof bin !== 'string' || isAbsolute(bin)) continue
          const path = resolve(directory, bin)
          if (!contains(realOrResolved(directory), realOrResolved(path)) || !isFile(path)) continue
          if (canExecute(path) || NODE_ENTRY_EXTENSIONS.includes(extname(path).toLowerCase())) {
            return { path, launch: fromPath(path, profile.args) }
          }
          // Some npm packages publish a JS shebang entry without an extension.
          const node = hasNodeShebang(path) ? findCommand(['node']) : undefined
          if (node) return { path, launch: [node, path, ...profile.args] }
        } catch {
          // Missing or incomplete installations are left unavailable.
        }
      }
    }
    return undefined
  }

  return {
    fromPath,
    fromBuiltinPath(id, path) {
      const profile = CLI_PROFILES[id]
      const name = basename(path)
      const command = windows ? name.toLowerCase().replace(/\.exe$/, '') : name
      const fallback = profile.fallback
      // Older saved paths may point to a renamed standalone server.
      const args = fallback && !profile.commands.includes(command) ? fallback.args : profile.args
      return fromPath(path, args)
    },
    detect(id) {
      const profile = CLI_PROFILES[id]
      const path = findCommand(profile.commands)
      if (path) return { found: { path, launch: [path, ...profile.args] } }
      const defaultPath =
        id === 'antigravity' && windows
          ? inDirectory(localAppData, 'agy', 'bin', 'agy.exe')
          : id === 'cursor'
            ? inDirectory(home, '.cursor', 'bin', windows ? 'agent.exe' : 'agent')
            : undefined
      if (defaultPath && canExecute(defaultPath) && isOutsideProjects(defaultPath)) {
        return { found: { path: defaultPath, launch: [defaultPath, ...profile.args] } }
      }
      const found = findPackage(id)
      if (found) return { found }
      const fallback = profile.fallback
      if (fallback) {
        const fallbackPath = findCommand(fallback.commands)
        if (fallbackPath) {
          return { found: { path: fallbackPath, launch: [fallbackPath, ...fallback.args] } }
        }
      }
      return { baseCli: findBaseCli(profile.adapterFor ?? []) }
    }
  }
}
