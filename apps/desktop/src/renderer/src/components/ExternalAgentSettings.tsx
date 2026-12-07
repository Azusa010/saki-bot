import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderOpen, RefreshCw } from 'lucide-react'
import type { ExternalAgentId } from '../../../shared/agent-engines'
import type {
  CustomExternalAgentInput,
  ExternalAgentSetting,
  ExternalAgentSettingsResult
} from '../../../shared/ipc-contract'
import { Button } from './ui/button'
import { AgentEngineIcon } from './AgentEngineIcon'
import { Input } from './ui/input'
import { Textarea } from './ui/textarea'

const queryKey = ['external-agent-settings']
const statusLabels: Record<ExternalAgentSetting['status'], string> = {
  ready: '可用',
  'adapter-needed': '已找到 CLI，缺少适配器',
  missing: '未检测到',
  invalid: '启动文件不可用'
}

type Update =
  | { action: 'choose' | 'clear'; id: ExternalAgentId }
  | { action: 'add'; input: CustomExternalAgentInput }

function readEngines(result: ExternalAgentSettingsResult): ExternalAgentSetting[] {
  if (!result.ok) throw new Error(result.message)
  return result.engines
}

export function ExternalAgentSettings({ onSaved }: { onSaved: () => void }): React.JSX.Element {
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [args, setArgs] = useState('')
  const settings = useQuery({
    queryKey,
    queryFn: async () => readEngines(await window.personalAgent.getExternalAgentSettings())
  })
  const update = useMutation({
    mutationFn: async (change: Update) => {
      if (change.action === 'add') {
        return readEngines(await window.personalAgent.addExternalAgent(change.input))
      }
      return readEngines(
        await (change.action === 'clear'
          ? window.personalAgent.clearExternalAgent(change.id)
          : window.personalAgent.chooseExternalAgent(change.id))
      )
    },
    onSuccess: (engines) => {
      client.setQueryData(queryKey, engines)
      onSaved()
    }
  })
  const error = update.error ?? settings.error
  const engines = settings.data ?? []
  const ready = engines.filter((engine) => engine.status === 'ready').length
  const visible = engines
    .filter((engine) =>
      `${engine.name} ${engine.id}`.toLowerCase().includes(search.trim().toLowerCase())
    )
    .sort((a, b) => Number(b.status === 'ready') - Number(a.status === 'ready'))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{ready} 个外部引擎可在「新对话」中选择。</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={settings.isFetching || update.isPending}
          onClick={() => {
            void settings.refetch().then(({ isSuccess }) => {
              if (isSuccess) onSaved()
            })
          }}
        >
          <RefreshCw size={14} />
          重新检测
        </Button>
      </div>
      <Input
        aria-label="搜索执行引擎"
        placeholder="搜索执行引擎"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <details className="rounded-xl border border-border p-4">
        <summary className="cursor-pointer text-sm font-medium">添加自定义 ACP 引擎</summary>
        <form
          className="mt-3 space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            update.mutate({
              action: 'add',
              input: { name, args: args.split(/\r?\n/).filter((line) => line.trim() !== '') }
            })
          }}
        >
          <Input
            aria-label="引擎名称"
            placeholder="引擎名称"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
          <Textarea
            aria-label="启动参数"
            placeholder="启动参数，每行一个。可留空。"
            value={args}
            onChange={(event) => setArgs(event.target.value)}
            rows={3}
          />
          <Button type="submit" size="sm" disabled={!name.trim() || update.isPending}>
            选择启动文件并添加
          </Button>
        </form>
      </details>
      {settings.isPending && <p role="status">正在读取执行引擎…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error.message}
        </p>
      )}
      {visible.map((engine) => {
        const name = engine.name
        return (
          <section key={engine.id} className="space-y-3 rounded-xl border border-border p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex min-w-0 items-center gap-2 text-sm font-medium">
                  <AgentEngineIcon id={engine.id} />
                  <span className="break-words">{name}</span>
                </h3>
                <span className="text-xs text-muted-foreground">{statusLabels[engine.status]}</span>
              </div>
              {engine.hint && (
                <p className="break-words text-xs text-muted-foreground">{engine.hint}</p>
              )}
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">
              {engine.path}
              {engine.source === 'detected' && ' · 自动检测'}
              {engine.source === 'environment' && ' · 来自环境变量'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`选择 ${name} 启动文件`}
                disabled={update.isPending}
                onClick={() => update.mutate({ action: 'choose', id: engine.id })}
              >
                <FolderOpen size={14} />
                {engine.status === 'ready' ? '更换启动文件' : '选择启动文件'}
              </Button>
              {engine.source === 'settings' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`移除 ${name} 配置`}
                  disabled={update.isPending}
                  onClick={() => update.mutate({ action: 'clear', id: engine.id })}
                >
                  移除配置
                </Button>
              )}
            </div>
          </section>
        )
      })}
      {settings.isSuccess && visible.length === 0 && (
        <p className="text-sm text-muted-foreground">没有匹配的引擎。</p>
      )}
    </div>
  )
}
