import { describe, expect, it } from 'vitest'
import { IPC_INVOKE_CHANNELS, IPC_PUSH_CHANNELS } from '../../../src/shared/ipc-channels'
import { LOGS_CHANNELS } from '../../../src/main/observability/logs-ipc'

describe('ipc-channels 注册表', () => {
  it('IPC_INVOKE_CHANNELS 不含重复通道名且全部以 personal-agent: 开头', () => {
    const values = Object.values(IPC_INVOKE_CHANNELS)
    expect(values.length).toBeGreaterThan(0)
    expect(new Set(values).size).toBe(values.length)
    for (const channel of values) {
      expect(channel.startsWith('personal-agent:')).toBe(true)
    }
  })

  it('IPC_PUSH_CHANNELS 不含重复通道名且与 invoke 通道不冲突', () => {
    const pushValues = Object.values(IPC_PUSH_CHANNELS)
    const invokeSet = new Set<string>(Object.values(IPC_INVOKE_CHANNELS))
    expect(pushValues).toEqual([
      'personal-agent:permission-notice',
      'personal-agent:agent-stream',
      'personal-agent:appearance-changed'
    ])
    expect(new Set(pushValues).size).toBe(pushValues.length)
    for (const channel of pushValues) {
      expect(invokeSet.has(channel)).toBe(false)
    }
  })

  it('LOGS_CHANNELS 与 IPC_INVOKE_CHANNELS 对应键保持一致', () => {
    expect(LOGS_CHANNELS.list).toBe(IPC_INVOKE_CHANNELS.logsList)
    expect(LOGS_CHANNELS.groups).toBe(IPC_INVOKE_CHANNELS.logsGroups)
    expect(LOGS_CHANNELS.export).toBe(IPC_INVOKE_CHANNELS.logsExport)
    expect(LOGS_CHANNELS.clear).toBe(IPC_INVOKE_CHANNELS.logsClear)
    expect(LOGS_CHANNELS.openDir).toBe(IPC_INVOKE_CHANNELS.logsOpenDir)
  })
})
