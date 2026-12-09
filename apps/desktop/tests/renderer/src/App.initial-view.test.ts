import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const appSource = readFileSync(join(__dirname, '../../../src/renderer/src/App.tsx'), 'utf8')

describe('App 首屏默认新对话', () => {
  it('挂载时不自动打开默认伴侣的常驻会话', () => {
    expect(appSource).not.toMatch(/initialBotAttached/)
    expect(appSource).not.toMatch(/setSelectedConversationId\(activeBot\.conversationId\)/)
  })

  it('selectedConversationId 初始为 null，由 handleNewChat 清空', () => {
    expect(appSource).toContain(
      'const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null)'
    )
    expect(appSource).toContain('setSelectedConversationId(null)')
  })
})
