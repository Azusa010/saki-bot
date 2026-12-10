import { Globe } from 'lucide-react'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import type { SettingsTabFormProps } from './types'

interface DataTabsProps extends SettingsTabFormProps {
  tab: 'knowledge' | 'storage' | 'mineru' | 'tavily'
}

export function DataTabs({ tab, values, onChange, modelView }: DataTabsProps): React.JSX.Element {
  if (tab === 'knowledge') {
    return (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="settings-bge-m3">BGE-M3 嵌入模型路径或标识</Label>
          <Input
            id="settings-bge-m3"
            value={values.bgeM3Path}
            onChange={(e) => onChange('bgeM3Path', e.target.value)}
            placeholder="BAAI/bge-m3 (留空使用默认)"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 BGE_M3_PATH。可填写本地模型权重绝对路径或 HuggingFace / ModelScope 标识。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-bge-reranker">BGE-Reranker 重排模型路径或标识</Label>
          <Input
            id="settings-bge-reranker"
            value={values.bgeRerankerPath}
            onChange={(e) => onChange('bgeRerankerPath', e.target.value)}
            placeholder="BAAI/bge-reranker-v2-m3 (留空使用默认)"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 BGE_RERANKER_PATH。用于多路召回后的精准 Cross-Encoder 重排序。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-proposer-model">知识提案 Agent 模型 (Proposer Model)</Label>
          <Input
            id="settings-proposer-model"
            value={values.proposerModel}
            onChange={(e) => onChange('proposerModel', e.target.value)}
            placeholder="留空自动继承通用大模型"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 PERSONAL_AGENT_PROPOSER_MODEL。从会话历史与任务交付物中提取候选维基更新。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-reviewer-model">知识审核 Agent 模型 (Reviewer Model)</Label>
          <Input
            id="settings-reviewer-model"
            value={values.reviewerModel}
            onChange={(e) => onChange('reviewerModel', e.target.value)}
            placeholder="留空自动继承通用大模型"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 PERSONAL_AGENT_REVIEWER_MODEL。独立审查提案真实性与冲突检测（防幻觉）。
          </p>
        </div>
      </div>
    )
  }

  if (tab === 'storage') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="settings-postgres-host">PostgreSQL 主机 / Host</Label>
            <Input
              id="settings-postgres-host"
              value={values.postgresHost}
              onChange={(e) => onChange('postgresHost', e.target.value)}
              placeholder="localhost"
              spellCheck={false}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="settings-postgres-port">端口 / Port</Label>
            <Input
              id="settings-postgres-port"
              type="number"
              value={values.postgresPort}
              onChange={(e) => onChange('postgresPort', e.target.value)}
              placeholder="5432"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="settings-postgres-user">数据库用户 / User</Label>
            <Input
              id="settings-postgres-user"
              value={values.postgresUser}
              onChange={(e) => onChange('postgresUser', e.target.value)}
              placeholder="postgres"
              spellCheck={false}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="settings-postgres-db">数据库名 / Database</Label>
            <Input
              id="settings-postgres-db"
              value={values.postgresDatabase}
              onChange={(e) => onChange('postgresDatabase', e.target.value)}
              placeholder="personal_agent"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-postgres-password">PostgreSQL 密码</Label>
          <Input
            id="settings-postgres-password"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={values.postgresPassword}
            onChange={(e) => onChange('postgresPassword', e.target.value)}
            placeholder={
              modelView.postgresPasswordSet ? '已配置，留空保持不变' : '未配置，输入数据库密码'
            }
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            以系统密钥库加密保存在本机，已保存的密码不回显。对应环境变量 POSTGRES_PASSWORD。
          </p>
        </div>

        <div className="space-y-1.5 border-t border-border/40 pt-1">
          <Label htmlFor="settings-viking-root">OpenViking 本地存储根目录</Label>
          <Input
            id="settings-viking-root"
            value={values.vikingStoreRoot}
            onChange={(e) => onChange('vikingStoreRoot', e.target.value)}
            placeholder="留空使用工作区默认 .viking 目录"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应环境变量 PERSONAL_AGENT_VIKING_ROOT。L0/L1/L2 知识维基的实际持久化根路径。
          </p>
        </div>
      </div>
    )
  }

  if (tab === 'mineru') {
    return (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="settings-mineru-api-key">MinerU API Token (Key)</Label>
          <Input
            id="settings-mineru-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={values.mineruApiKey}
            onChange={(e) => onChange('mineruApiKey', e.target.value)}
            placeholder={
              modelView.mineruApiKeySet ? '已配置，留空保持不变' : '未配置，粘贴 MinerU API Token'
            }
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            以系统安全密钥库加密保存在本机，已保存的 Token 不回显、不进日志。
            {modelView.mineruApiKeySet && ' 需要换掉时直接粘贴新的，需要删除时点下方清除按钮。'}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-mineru-api-url">API 端点 (Base URL)</Label>
          <Input
            id="settings-mineru-api-url"
            value={values.mineruApiUrl}
            onChange={(e) => onChange('mineruApiUrl', e.target.value)}
            placeholder="https://mineru.net/api/v4"
            spellCheck={false}
          />
          <p className="m-0 text-[11px] text-muted-foreground">
            对应运行时环境变量 MINERU_API_URL。留空使用官方云端地址
            https://mineru.net/api/v4；私有化或本地 Docker 部署时填写实际服务地址。
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1 rounded-lg border border-border/60 bg-muted/30 p-3.5">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <Globe size={14} className="text-primary" />
          <span>Tavily AI 智能搜索引擎</span>
        </div>
        <p className="m-0 text-[11px] leading-relaxed text-muted-foreground">
          为 Agent 提供实时的互联网搜索能力（<code>web_search</code> 工具）。 获取 API Key 可访问{' '}
          <a
            href="https://tavily.com"
            target="_blank"
            rel="noreferrer"
            className="text-primary underline-offset-2 hover:underline"
          >
            tavily.com
          </a>
          。
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="settings-tavily-api-key">Tavily API Key</Label>
        <Input
          id="settings-tavily-api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={values.tavilyApiKey}
          onChange={(e) => onChange('tavilyApiKey', e.target.value)}
          placeholder={modelView.tavilyApiKeySet ? '已配置，留空保持不变' : '未配置，粘贴 tvly-...'}
        />
        <p className="m-0 text-[11px] text-muted-foreground">
          以系统安全密钥库加密保存在本机，已保存的 Key 不回显、不进日志。
          {modelView.tavilyApiKeySet && ' 需要换掉时直接粘贴新的，需要删除时点下方清除按钮。'}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="settings-tavily-endpoint">搜索 API 端点 (Endpoint)</Label>
        <Input
          id="settings-tavily-endpoint"
          value={values.tavilyEndpoint}
          onChange={(e) => onChange('tavilyEndpoint', e.target.value)}
          placeholder="https://api.tavily.com/search"
          spellCheck={false}
        />
        <p className="m-0 text-[11px] text-muted-foreground">
          对应环境变量 TAVILY_ENDPOINT。留空使用官方默认端点
          https://api.tavily.com/search；使用代理或中转反代时可自定义。
        </p>
      </div>
    </div>
  )
}
