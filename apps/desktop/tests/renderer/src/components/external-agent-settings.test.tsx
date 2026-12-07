import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ExternalAgentSettings } from '../../../../src/renderer/src/components/ExternalAgentSettings'
import { SettingsPage } from '../../../../src/renderer/src/components/SettingsPage'
import type { ExternalAgentSetting } from '../../../../src/shared/ipc-contract'

describe('execution engine settings page', () => {
  it('shows the configuration entry in the normal Settings navigation', () => {
    const html = renderToStaticMarkup(<SettingsPage onBack={vi.fn()} onSaved={vi.fn()} />)
    expect(html).toMatch(/<nav[^>]*>[\s\S]*?>执行引擎<\/[\s\S]*?<\/nav>/)
  })

  it('renders configuration controls and the source of existing settings', () => {
    const client = new QueryClient()
    client.setQueryData<ExternalAgentSetting[]>(
      ['external-agent-settings'],
      [
        {
          id: 'opencode',
          name: 'OpenCode',
          path: 'C:/tools/opencode.exe',
          source: 'settings',
          status: 'ready'
        },
        {
          id: 'codex',
          name: 'Codex CLI',
          path: 'C:/tools/node.exe',
          source: 'environment',
          status: 'ready'
        },
        {
          id: 'claude',
          name: 'Claude Code',
          path: 'C:/tools/claude.exe',
          source: 'detected',
          status: 'adapter-needed'
        }
      ]
    )
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ExternalAgentSettings onSaved={vi.fn()} />
      </QueryClientProvider>
    )
    expect(html).toContain('选择 OpenCode 启动文件')
    expect(html).toContain('data-engine-icon="opencode"')
    expect(html).toContain('移除 OpenCode 配置')
    expect(html).toContain('选择 Codex CLI 启动文件')
    expect(html).toContain('data-engine-icon="codex"')
    expect(html).toContain('来自环境变量')
    expect(html).toContain('重新检测')
    expect(html).toContain('添加自定义 ACP 引擎')
    expect(html).toContain('已找到 CLI，缺少适配器')
    expect(html).not.toContain('移除 Codex CLI 配置')
  })
})
