import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RENDERER_SRC = join(__dirname, '../../../../src/renderer/src')
const SIDEBAR_PATH = join(RENDERER_SRC, 'components/Sidebar.tsx')
const APP_PATH = join(RENDERER_SRC, 'App.tsx')

const sidebarSource = readFileSync(SIDEBAR_PATH, 'utf8')
const appSource = readFileSync(APP_PATH, 'utf8')

function extractSidebarJsx(source: string): string {
  const start = source.indexOf('<Sidebar')
  expect(start).toBeGreaterThan(-1)
  const end = source.indexOf('/>', start)
  expect(end).toBeGreaterThan(start)
  return source.slice(start, end)
}

/**
 * 侧栏已重构为 Antigravity 2.0 骨架：
 * 顶部新对话 + 主导航 + PROJECTS 原生折叠对话树 + 底部运行状态与设置；
 * 智能体伴侣切换已迁移至对话顶栏与欢迎页。
 */
describe('侧栏 Antigravity 2.0 骨架与接线', () => {
  it('扫描范围有效（防止路径写错导致空跑通过）', () => {
    expect(sidebarSource.length).toBeGreaterThan(2000)
    expect(appSource.length).toBeGreaterThan(2000)
  })

  it('侧栏不再渲染旧版伴侣角色列表', () => {
    expect(sidebarSource).not.toContain('bots.map')
    expect(sidebarSource).not.toContain('onSelectBot')
  })

  it('侧栏包含 Antigravity 骨架要素与 Projects 对话树，且不展示冗余徽章与状态条', () => {
    expect(sidebarSource).toContain('新对话')
    expect(sidebarSource).toContain('aria-label="主导航"')
    expect(sidebarSource).toContain('PROJECTS')
    expect(sidebarSource).toContain('<details')
    expect(sidebarSource).toMatch(/activeConversations\.map|conversations\.map/)
    expect(sidebarSource).toContain('onSelectConversation')
    expect(sidebarSource).not.toContain('WORKFLOW')
    expect(sidebarSource).not.toContain('RUNTIME:')
  })

  it('App 将对话列表与选择回调接入 Sidebar，并在顶栏与欢迎页保留伴侣切换接线', () => {
    const sidebarJsx = extractSidebarJsx(appSource)
    expect(sidebarJsx).toContain('conversations={conversations}')
    expect(sidebarJsx).toContain('onSelectConversation={handleSelectConversation}')
    expect(appSource).toContain('handleSelectBot')
  })
})
