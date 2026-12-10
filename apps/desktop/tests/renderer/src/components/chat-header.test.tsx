import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { BotView, ConversationSummary } from '../../../../src/shared/ipc-contract'
import { ChatHeader } from '../../../../src/renderer/src/components/ChatHeader'

const BOT: BotView = {
  id: 'bot-1',
  name: 'Saki',
  avatar: '◈',
  persona: '冷静可靠',
  conversationId: 'conv-bot-1',
  isDefault: true,
  description: '默认伴侣',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z'
}

const CONVERSATION: ConversationSummary = {
  id: 'conv-1',
  title: '架构重构讨论',
  updatedAt: '2026-01-01T00:00:00Z'
}

describe('ChatHeader', () => {
  it('新对话无消息时显示伴侣胶囊与「新对话」标题', () => {
    const html = renderToStaticMarkup(
      <ChatHeader
        activeBot={BOT}
        bots={[BOT]}
        selectedConversation={null}
        hasMessages={false}
        showWelcome={true}
        onSelectBot={vi.fn()}
        onEditBot={vi.fn()}
        onCreateBot={vi.fn()}
        onExport={vi.fn()}
        onMoreActions={vi.fn()}
      />
    )
    expect(html).toContain('Saki')
    expect(html).toContain('新对话')
    expect(html).toContain('导出本轮记录')
    expect(html).toContain('更多操作')
  })

  it('选中会话时显示会话标题', () => {
    const html = renderToStaticMarkup(
      <ChatHeader
        activeBot={BOT}
        bots={[BOT]}
        selectedConversation={CONVERSATION}
        hasMessages={true}
        showWelcome={false}
        onSelectBot={vi.fn()}
        onEditBot={vi.fn()}
        onCreateBot={vi.fn()}
        onExport={vi.fn()}
        onMoreActions={vi.fn()}
      />
    )
    expect(html).toContain('架构重构讨论')
    expect(html).not.toContain('新对话')
  })
})
