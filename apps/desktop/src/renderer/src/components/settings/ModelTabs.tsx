import { cn } from '@renderer/lib/utils'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import type { SettingsTabFormProps } from './types'

interface ModelTabsProps extends SettingsTabFormProps {
  tab: 'model' | 'typesafe'
}

export function ModelTabs({ tab, values, onChange, modelView }: ModelTabsProps): React.JSX.Element {
  if (tab === 'typesafe') {
    return (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="settings-typesafe-api-key">TypeSafe API Key</Label>
          <Input
            id="settings-typesafe-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={values.typesafeApiKey}
            onChange={(e) => onChange('typesafeApiKey', e.target.value)}
            placeholder={
              modelView.typesafeApiKeySet ? '已配置，留空保持不变' : '未配置，粘贴 TypeSafe API Key'
            }
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            以系统安全密钥库加密保存在本机（与 OpenAI Key 等级相同），已保存的 Key
            不回显、不进日志。
            {modelView.typesafeApiKeySet && ' 需要换掉时直接粘贴新的，需要删除时点下方清除按钮。'}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-typesafe-model">TypeSafe / Jev 模型名称</Label>
          <Input
            id="settings-typesafe-model"
            value={values.typesafeModel}
            onChange={(e) => onChange('typesafeModel', e.target.value)}
            placeholder="留空使用 SDK 默认模型"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应运行时环境变量 TYPESAFE_DEFAULT_MODEL。留空时使用 TypeSafe SDK 内部默认值。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-typesafe-base-url">API Base URL</Label>
          <Input
            id="settings-typesafe-base-url"
            value={values.typesafeBaseUrl}
            onChange={(e) => onChange('typesafeBaseUrl', e.target.value)}
            placeholder="留空用官方默认端点；私有化或反代时填它的 Base URL"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应运行时环境变量 TYPESAFE_BASE_URL。
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="settings-api-key">API Key</Label>
        <Input
          id="settings-api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={values.apiKey}
          onChange={(e) => onChange('apiKey', e.target.value)}
          placeholder={modelView.apiKeySet ? '已配置，留空保持不变' : '未配置，粘贴 sk-...'}
        />
        <p className="m-0 text-[11px] text-muted-foreground">
          以系统密钥库加密保存在本机，已保存的 Key 不回显、不进日志。
          {modelView.apiKeySet && ' 需要换掉时直接粘贴新的，需要删除时点下方清除按钮。'}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="settings-model">模型名称</Label>
        <Input
          id="settings-model"
          value={values.model}
          onChange={(e) => onChange('model', e.target.value)}
          placeholder="gpt-4o-mini"
          spellCheck={false}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="settings-context-window">上下文窗口 (Tokens)</Label>
        <Input
          id="settings-context-window"
          type="number"
          min={1000}
          step={1000}
          value={values.contextWindow}
          onChange={(e) => onChange('contextWindow', e.target.value)}
          placeholder="128000"
          spellCheck={false}
        />
        <p className="m-0 text-[11px] text-muted-foreground">
          模型最大上下文窗口（Tokens），默认 128K (128,000)。当多轮历史与工具执行负荷达到 75%
          时自动启动记忆提炼与安全压缩。
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="settings-base-url">API Base URL</Label>
        <Input
          id="settings-base-url"
          value={values.baseUrl}
          onChange={(e) => onChange('baseUrl', e.target.value)}
          placeholder="留空用官方地址；用中转站时填它的 /v1 地址"
          spellCheck={false}
        />
      </div>

      <div className="space-y-1.5">
        <Label>接口协议 / 格式</Label>
        <div className="grid grid-cols-2 gap-2">
          <label
            className={cn(
              'flex cursor-pointer items-center justify-center rounded border p-2.5 text-xs transition-colors',
              values.apiProtocol === 'responses'
                ? 'border-primary bg-primary/10 font-medium text-primary'
                : 'border-border text-muted-foreground hover:bg-muted'
            )}
          >
            <input
              type="radio"
              name="apiProtocol"
              value="responses"
              checked={values.apiProtocol === 'responses'}
              onChange={() => onChange('apiProtocol', 'responses')}
              className="sr-only"
            />
            Responses API (推荐)
          </label>
          <label
            className={cn(
              'flex cursor-pointer items-center justify-center rounded border p-2.5 text-xs transition-colors',
              values.apiProtocol === 'chat_completions'
                ? 'border-primary bg-primary/10 font-medium text-primary'
                : 'border-border text-muted-foreground hover:bg-muted'
            )}
          >
            <input
              type="radio"
              name="apiProtocol"
              value="chat_completions"
              checked={values.apiProtocol === 'chat_completions'}
              onChange={() => onChange('apiProtocol', 'chat_completions')}
              className="sr-only"
            />
            Chat Completions API
          </label>
        </div>
        <p className="m-0 text-[11px] text-muted-foreground">
          Responses API 支持原生结构化决策与思考流（适合官方模型）；Chat Completions API 走 Function
          Calling（适合第三方中转站）。
        </p>
      </div>
    </div>
  )
}
