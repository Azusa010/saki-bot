import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ModelSettingsView, WorkspaceView } from '../../../../src/shared/ipc-contract'
import { AppearanceTab } from '../../../../src/renderer/src/components/settings/AppearanceTab'
import { DataTabs } from '../../../../src/renderer/src/components/settings/DataTabs'
import { ModelTabs } from '../../../../src/renderer/src/components/settings/ModelTabs'
import { ProfileTab } from '../../../../src/renderer/src/components/settings/ProfileTab'
import { SidecarTab } from '../../../../src/renderer/src/components/settings/SidecarTab'
import {
  CLEAR_SECRET_ACTIONS,
  NAV_ITEMS,
  type SettingsFormValues
} from '../../../../src/renderer/src/components/settings/types'
import { queryKeys } from '../../../../src/renderer/src/queries/query-keys'

const MOCK_VALUES: SettingsFormValues = {
  model: 'gpt-4o',
  baseUrl: 'https://api.example.com/v1',
  apiKey: '',
  apiProtocol: 'responses',
  contextWindow: '128000',
  typesafeModel: 'jev-mini',
  typesafeBaseUrl: '',
  typesafeApiKey: '',
  mineruApiUrl: 'https://mineru.net/api/v4',
  mineruApiKey: '',
  bgeM3Path: '',
  bgeRerankerPath: '',
  proposerModel: '',
  reviewerModel: '',
  postgresHost: 'localhost',
  postgresPort: '5432',
  postgresUser: 'postgres',
  postgresPassword: '',
  postgresDatabase: 'personal_agent',
  vikingStoreRoot: '',
  tavilyApiKey: '',
  tavilyEndpoint: '',
  sidecarModel: '',
  sidecarBaseUrl: '',
  sidecarApiKey: '',
  sidecarJevModel: '',
  sidecarJevBaseUrl: '',
  sidecarJevApiKey: '',
  name: 'Saki',
  persona: '冷静简洁',
  reasoningSummary: true
}

const MOCK_MODEL_VIEW: ModelSettingsView = {
  apiKeySet: true,
  model: 'gpt-4o',
  baseUrl: null,
  apiProtocol: 'responses',
  typesafeApiKeySet: false,
  typesafeModel: null,
  typesafeBaseUrl: null,
  contextWindow: 128000,
  mineruApiUrl: null,
  mineruApiKeySet: false,
  bgeM3Path: null,
  bgeRerankerPath: null,
  proposerModel: null,
  reviewerModel: null,
  postgresHost: 'localhost',
  postgresPort: 5432,
  postgresUser: 'postgres',
  postgresDatabase: 'personal_agent',
  postgresPasswordSet: true,
  vikingStoreRoot: null,
  tavilyApiKeySet: false,
  tavilyEndpoint: null,
  sidecarModel: null,
  sidecarBaseUrl: null,
  sidecarApiKeySet: false,
  sidecarJevModel: null,
  sidecarJevBaseUrl: null,
  sidecarJevApiKeySet: false
}

const MOCK_WORKSPACE: WorkspaceView = {
  current: '/tmp/workspace',
  home: '/home/user/.saki-bot',
  bookmarks: ['/tmp/workspace']
}

describe('settings 模块化与 queryKeys', () => {
  it('queryKeys 工厂暴露完整且不重复的查询键', () => {
    const serialized = Object.values(queryKeys).map((k) => JSON.stringify(k))
    expect(new Set(serialized).size).toBe(serialized.length)
    expect(queryKeys.conversations).toEqual(['conversations'])
    expect(queryKeys.bots).toEqual(['bots'])
    expect(queryKeys.agentProfile).toEqual(['agentProfile'])
    expect(queryKeys.workspace).toEqual(['workspace'])
    expect(queryKeys.knowledgeCount).toEqual(['knowledgeCount'])
    expect(queryKeys.externalAgentSettings).toEqual(['external-agent-settings'])
  })

  it('NAV_ITEMS 与 CLEAR_SECRET_ACTIONS 覆盖所有分组与密钥清除入口', () => {
    expect(NAV_ITEMS).toHaveLength(11)
    expect(new Set(NAV_ITEMS.map((i) => i.id)).size).toBe(11)
    const activeClearLabels = CLEAR_SECRET_ACTIONS.filter((a) => a.isSet(MOCK_MODEL_VIEW)).map(
      (a) => a.label
    )
    expect(activeClearLabels).toEqual(['清除已存 Key', '清除数据库密码'])
  })

  it('所有拆分 Tab 子组件均可独立渲染且包含关键表单字段', () => {
    const onChange = vi.fn()
    const appearanceHtml = renderToStaticMarkup(
      <AppearanceTab themePreference="dark" themeSaving={false} onThemeChange={vi.fn()} />
    )
    expect(appearanceHtml).toContain('界面主题')
    expect(appearanceHtml).toContain('aria-pressed="true"')

    const profileHtml = renderToStaticMarkup(
      <ProfileTab
        values={MOCK_VALUES}
        onChange={onChange}
        workspaceView={MOCK_WORKSPACE}
        workspaceError={null}
        onChooseWorkspace={vi.fn()}
      />
    )
    expect(profileHtml).toContain('workspace-current')
    expect(profileHtml).toContain('开启思维链摘要')

    const modelHtml = renderToStaticMarkup(
      <ModelTabs tab="model" values={MOCK_VALUES} onChange={onChange} modelView={MOCK_MODEL_VIEW} />
    )
    expect(modelHtml).toContain('settings-context-window')
    expect(modelHtml).toContain('Responses API')

    const typesafeHtml = renderToStaticMarkup(
      <ModelTabs
        tab="typesafe"
        values={MOCK_VALUES}
        onChange={onChange}
        modelView={MOCK_MODEL_VIEW}
      />
    )
    expect(typesafeHtml).toContain('settings-typesafe-api-key')

    const sidecarHtml = renderToStaticMarkup(
      <SidecarTab values={MOCK_VALUES} onChange={onChange} modelView={MOCK_MODEL_VIEW} />
    )
    expect(sidecarHtml).toContain('settings-sidecar-model')
    expect(sidecarHtml).toContain('settings-sidecar-jev-model')

    for (const tab of ['knowledge', 'storage', 'mineru', 'tavily'] as const) {
      const dataHtml = renderToStaticMarkup(
        <DataTabs tab={tab} values={MOCK_VALUES} onChange={onChange} modelView={MOCK_MODEL_VIEW} />
      )
      expect(dataHtml.length).toBeGreaterThan(100)
    }
  })
})
