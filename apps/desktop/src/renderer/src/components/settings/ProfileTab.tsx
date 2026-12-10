import { Sparkles } from 'lucide-react'
import { PRODUCT_NAME } from '../../../../shared/product-name'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Textarea } from '../ui/textarea'
import type { ProfileTabProps } from './types'

export function ProfileTab({
  values,
  onChange,
  workspaceView,
  workspaceError,
  onChooseWorkspace
}: ProfileTabProps): React.JSX.Element {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="workspace-current">工作区（智能体的活动范围）</Label>
        <div className="flex items-center gap-2">
          <Input
            id="workspace-current"
            value={workspaceView?.current ?? ''}
            readOnly
            spellCheck={false}
            className="font-mono text-[12px]"
          />
          <Button type="button" variant="outline" onClick={onChooseWorkspace}>
            更改…
          </Button>
        </div>
        {workspaceError !== null && (
          <p className="m-0 text-[11px] text-destructive">{workspaceError}</p>
        )}
        <p className="m-0 text-[11px] text-muted-foreground">
          智能体的家在 {workspaceView?.home ?? '~/.saki-bot'}
          ；切换会重启运行时，有任务运行时会被拒绝。
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="profile-name">助手称呼</Label>
        <Input
          id="profile-name"
          value={values.name}
          maxLength={40}
          onChange={(e) => onChange('name', e.target.value)}
          placeholder={PRODUCT_NAME}
          spellCheck={false}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="profile-persona">角色设定与口吻</Label>
        <Textarea
          id="profile-persona"
          value={values.persona}
          maxLength={2000}
          rows={5}
          onChange={(e) => onChange('persona', e.target.value)}
          placeholder="例如：你是一位专注文件整理与摘要总结的严肃助手，回答条理清晰、言简意赅…"
        />
        <p className="m-0 text-[11px] text-muted-foreground">
          设定将作为背景提示词下发，硬要求（能力白名单、真实事实溯源）始终严格优先于角色设定。
        </p>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <input
          type="checkbox"
          id="profile-reasoning"
          checked={values.reasoningSummary}
          onChange={(e) => onChange('reasoningSummary', e.target.checked)}
          className="h-4 w-4 rounded border-input accent-foreground"
        />
        <Label htmlFor="profile-reasoning" className="cursor-pointer font-normal">
          <span className="flex items-center gap-1.5">
            <Sparkles size={13} className="text-amber-500" />
            开启思维链摘要（仅推理模型可用，流式接收 thinking delta）
          </span>
        </Label>
      </div>
    </div>
  )
}
