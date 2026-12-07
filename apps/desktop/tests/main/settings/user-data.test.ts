import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureUserDataPath } from '../../../src/main/settings/user-data'

let appData: string

beforeEach(() => {
  appData = mkdtempSync(join(tmpdir(), 'saki-bot-app-data-'))
})

afterEach(() => {
  rmSync(appData, { recursive: true, force: true })
})

describe('configureUserDataPath', () => {
  it('在首次启动时先创建数据目录，再交给 Electron', () => {
    const getPath = vi.fn(() => appData)
    const setPath = vi.fn((_name: string, path: string) => {
      expect(existsSync(path)).toBe(true)
    })

    configureUserDataPath({ getPath, setPath })

    expect(getPath).toHaveBeenCalledExactlyOnceWith('appData')
    expect(setPath).toHaveBeenCalledExactlyOnceWith('userData', join(appData, 'PersonalAgent'))
  })

  it('使用原数据目录并保留已有设置文件', () => {
    const originalPath = join(appData, 'PersonalAgent')
    const profilePath = join(originalPath, 'agent-profile.json')
    const profile = '{"name":"我的助手"}'
    mkdirSync(originalPath)
    writeFileSync(profilePath, profile)
    const setPath = vi.fn()

    configureUserDataPath({ getPath: () => appData, setPath })

    expect(setPath).toHaveBeenCalledExactlyOnceWith('userData', originalPath)
    expect(readFileSync(profilePath, 'utf8')).toBe(profile)
    expect(existsSync(join(appData, 'saki-bot'))).toBe(false)
  })
})
