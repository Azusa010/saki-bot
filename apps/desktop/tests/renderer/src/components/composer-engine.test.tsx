import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AgentEngineIcon } from '../../../../src/renderer/src/components/AgentEngineIcon'
import { Composer, type ComposerProps } from '../../../../src/renderer/src/components/Composer'
import { EXTERNAL_AGENT_IDS } from '../../../../src/shared/agent-engines'

const props: ComposerProps = {
  running: false,
  inputRef: createRef<HTMLTextAreaElement>(),
  onSend: vi.fn()
}

describe('Composer execution engine', () => {
  it.each(EXTERNAL_AGENT_IDS)('bundles a brand icon for %s', (id) => {
    const html = renderToStaticMarkup(<AgentEngineIcon id={id} />)
    expect(html).toContain(`data-engine-icon="${id}"`)
  })

  it('offers configured engines when creating a conversation', () => {
    const html = renderToStaticMarkup(
      <Composer {...props} externalEngines={['opencode']} onEngineChange={vi.fn()} />
    )
    expect(html).toContain('aria-label="执行引擎"')
    expect(html).toContain('aria-haspopup="menu"')
    expect(html).toContain('data-engine-icon="saki"')
    expect(html).toContain('Saki Core')
  })

  it('shows the selected CLI logo on the picker trigger', () => {
    const html = renderToStaticMarkup(
      <Composer
        {...props}
        engineId="opencode"
        externalEngines={['opencode', 'codex']}
        onEngineChange={vi.fn()}
      />
    )
    expect(html).toContain('data-engine-icon="opencode"')
    expect(html).toContain('title="OpenCode"')
  })

  it('shows the existing binding without offering an engine change', () => {
    const html = renderToStaticMarkup(
      <Composer {...props} engineId="codex" externalEngines={['codex', 'opencode']} />
    )
    expect(html).toContain('Codex CLI')
    expect(html).toContain('data-engine-icon="codex"')
    expect(html).not.toContain('aria-label="执行引擎"')
  })

  it('uses a neutral icon for a custom CLI', () => {
    const id = 'custom-1234567890abcdef1234567890abcdef'
    const html = renderToStaticMarkup(
      <Composer {...props} engineId={id} externalEngineLabels={{ [id]: 'Local ACP' }} />
    )
    expect(html).toContain('Local ACP')
    expect(html).toContain('data-engine-icon="fallback"')
  })

  it('offers cancellation only when the active turn is cancellable', () => {
    const native = renderToStaticMarkup(<Composer {...props} running />)
    const external = renderToStaticMarkup(
      <Composer {...props} running engineId="opencode" onCancel={vi.fn()} />
    )
    expect(native).toContain('aria-label="执行中"')
    expect(native).not.toContain('停止')
    expect(external).toContain('停止')
    expect(external).not.toContain('aria-label="执行中"')
  })
})
