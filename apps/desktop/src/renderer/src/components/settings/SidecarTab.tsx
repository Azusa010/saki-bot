import { Cpu, ShieldCheck } from 'lucide-react'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import type { SettingsTabFormProps } from './types'

export function SidecarTab({
  values,
  onChange,
  modelView
}: SettingsTabFormProps): React.JSX.Element {
  return (
    <div className="space-y-6">
      {/* Section 1: Sidecar 独立语言模型 */}
      <div className="space-y-4">
        <div className="space-y-1 rounded-lg border border-border/60 bg-muted/30 p-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-foreground">
            <ShieldCheck size={14} className="text-primary" />
            <span>Sidecar 独立审查语言模型 (Remediation &amp; Compaction)</span>
          </div>
          <p className="m-0 text-[11px] leading-relaxed text-muted-foreground">
            在每次高危工具调用被拦截时，独立生成建设性自愈修复指引 (Remediation)，指导 Agent
            修正参数而非盲目试错；并在工具返回超长内容时执行上下文事实压缩。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-sidecar-model">Sidecar 语言模型标识 (Model)</Label>
          <Input
            id="settings-sidecar-model"
            value={values.sidecarModel}
            onChange={(e) => onChange('sidecarModel', e.target.value)}
            placeholder="留空自动继承通用大模型 (推荐 gpt-4o-mini 或 claude-3-5-haiku)"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 PERSONAL_AGENT_SIDECAR_MODEL。建议选择低时延轻量大模型。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-sidecar-base-url">Sidecar API Base URL</Label>
          <Input
            id="settings-sidecar-base-url"
            value={values.sidecarBaseUrl}
            onChange={(e) => onChange('sidecarBaseUrl', e.target.value)}
            placeholder="留空自动继承通用大模型 Base URL"
            spellCheck={false}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-sidecar-api-key">Sidecar 独立 API Key</Label>
          <Input
            id="settings-sidecar-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={values.sidecarApiKey}
            onChange={(e) => onChange('sidecarApiKey', e.target.value)}
            placeholder={
              modelView.sidecarApiKeySet ? '已配置，留空保持不变' : '未配置，留空继承通用 API Key'
            }
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            以系统安全密钥库加密保存在本机，已保存的 Key 不回显。
            {modelView.sidecarApiKeySet && ' 需要换掉时直接粘贴新的，需要删除时点下方清除按钮。'}
          </p>
        </div>
      </div>

      {/* Section 2: Jev 极速安全决策模型 */}
      <div className="space-y-4 border-t border-border/60 pt-2">
        <div className="space-y-1 rounded-lg border border-border/60 bg-muted/30 p-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-foreground">
            <Cpu size={14} className="text-primary" />
            <span>Jev 毫秒级安全决策模型 (TypeSafe System One)</span>
          </div>
          <p className="m-0 text-[11px] leading-relaxed text-muted-foreground">
            在工具实际执行前并发审查风险，对高危破坏命令、敏感凭据外发与 Prompt
            注入进行毫秒级判定与打分拦截。未配置或异常时自动无缝降级至本地确定性正则规则。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-sidecar-jev-model">Jev 决策模型标识 (Model)</Label>
          <Input
            id="settings-sidecar-jev-model"
            value={values.sidecarJevModel}
            onChange={(e) => onChange('sidecarJevModel', e.target.value)}
            placeholder="留空自动继承 TypeSafe 默认决策模型"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 PERSONAL_AGENT_SIDECAR_JEV_MODEL。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-sidecar-jev-base-url">Jev API Base URL</Label>
          <Input
            id="settings-sidecar-jev-base-url"
            value={values.sidecarJevBaseUrl}
            onChange={(e) => onChange('sidecarJevBaseUrl', e.target.value)}
            placeholder="留空自动继承 TypeSafe Base URL"
            spellCheck={false}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-sidecar-jev-api-key">Jev 独立 API Key</Label>
          <Input
            id="settings-sidecar-jev-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={values.sidecarJevApiKey}
            onChange={(e) => onChange('sidecarJevApiKey', e.target.value)}
            placeholder={
              modelView.sidecarJevApiKeySet
                ? '已配置，留空保持不变'
                : '未配置，留空继承 TypeSafe API Key'
            }
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            以系统安全密钥库加密保存在本机。
            {modelView.sidecarJevApiKeySet && ' 需要换掉时直接粘贴新的，需要删除时点下方清除按钮。'}
          </p>
        </div>
      </div>
    </div>
  )
}
