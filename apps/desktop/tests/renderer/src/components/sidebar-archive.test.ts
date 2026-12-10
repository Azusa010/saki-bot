import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RENDERER_SRC = join(__dirname, '../../../../src/renderer/src')
const SIDEBAR_PATH = join(RENDERER_SRC, 'components/Sidebar.tsx')
const CHAT_HEADER_PATH = join(RENDERER_SRC, 'components/ChatHeader.tsx')
const APP_PATH = join(RENDERER_SRC, 'App.tsx')

const sidebarSource = readFileSync(SIDEBAR_PATH, 'utf8')
const chatHeaderSource = readFileSync(CHAT_HEADER_PATH, 'utf8')
const appSource = readFileSync(APP_PATH, 'utf8')

describe('侧栏与顶栏对话归档交互与接线', () => {
  it('Sidebar 按 archivedAt 拆分活跃与已归档列表并提供归档/取消归档按钮', () => {
    expect(sidebarSource).toContain('activeConversations')
    expect(sidebarSource).toContain('archivedConversations')
    expect(sidebarSource).toContain('已归档')
    expect(sidebarSource).toContain('onArchiveConversation')
    expect(sidebarSource).toContain('归档对话')
    expect(sidebarSource).toContain('取消归档')
  })

  it('App 将归档操作接入 Sidebar、IPC 与 ChatHeader 顶栏菜单', () => {
    expect(appSource).toContain('window.personalAgent.setConversationArchived')
    expect(appSource).toContain('handleArchiveConversation')
    expect(appSource).toContain('onArchiveConversation=')
    expect(appSource).toContain('<ChatHeader')
    expect(chatHeaderSource).toContain('selected?.archivedAt')
    expect(chatHeaderSource).toContain('conversationMenuOpen')
  })
})
