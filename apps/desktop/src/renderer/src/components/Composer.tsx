import { useState } from 'react'
import { ArrowUp, FolderOpen, Paperclip, Plus } from 'lucide-react'
import type { BotView } from '../../../shared/ipc-contract'
import {
  agentEngineLabel,
  type AgentEngineId,
  type ExternalAgentId
} from '../../../shared/agent-engines'
import { AsciiSpinner } from './AsciiPrimitives'
import { AgentEngineIcon } from './AgentEngineIcon'
import { AgentEnginePicker } from './AgentEnginePicker'

export interface ComposerProps {
  running: boolean
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  activeBot?: BotView | null
  onSend: (goal: string) => void
  engineId?: AgentEngineId
  externalEngines?: ExternalAgentId[]
  externalEngineLabels?: Partial<Record<ExternalAgentId, string>>
  onEngineChange?: (engineId: AgentEngineId) => void
  onCancel?: () => void
  onScan?: () => void
  onOpenIndex?: () => void
  onOpenDiagnostics?: () => void
  onExport?: () => void
  /** docked = 贴窗口底部的常驻输入区；inline = 新对话态里跟随 hero 居中 */
  variant?: 'docked' | 'inline'
}

export function Composer(props: ComposerProps): React.JSX.Element {
  const { running, inputRef, onSend, activeBot, variant = 'docked' } = props
  const {
    engineId = 'saki',
    externalEngines = [],
    externalEngineLabels,
    onEngineChange,
    onCancel
  } = props
  const [value, setValue] = useState('')

  const send = (): void => {
    const goal = value.trim()
    if (goal.length === 0 || running) return
    setValue('')
    onSend(goal)
  }

  const placeholderText = activeBot
    ? `向${activeBot.name}发送消息，或让它去做一件事…`
    : '问点什么，或让它去读某份 PDF…'

  return (
    <footer className={variant === 'inline' ? 'w-full' : 'shrink-0 px-6 pb-4 pt-1'}>
      <div className={variant === 'inline' ? 'w-full' : 'mx-auto w-full max-w-[740px]'}>
        <div
          className={`composer-breath rounded-[26px] m3-squircle border border-border/60 bg-surface-container shadow-[var(--elevation-1)] transition-all duration-200 focus-within:border-gold/70 focus-within:bg-surface-high/60 ${running ? 'composer-breath--active' : ''}`}
        >
          <div className="flex items-start gap-2.5 px-4 pt-3">
            <span aria-hidden="true" className="select-none pt-1 font-mono text-[13px] text-gold">
              §
            </span>
            <textarea
              ref={inputRef}
              rows={2}
              aria-label="输入消息"
              placeholder={placeholderText}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  send()
                }
              }}
              className="block max-h-40 w-full resize-none border-0 bg-transparent py-1 text-[14px] leading-[1.68] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                aria-label="扫描工作区里的 PDF"
                title="扫描工作区里的 PDF"
                onClick={props.onScan}
                className="grid size-8 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-highest/70 hover:text-foreground"
              >
                <Plus size={15} />
              </button>
              <button
                type="button"
                aria-label="查看索引"
                title="查看索引"
                onClick={props.onOpenIndex}
                className="grid size-8 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-highest/70 hover:text-foreground"
              >
                <Paperclip size={14} />
              </button>
              <button
                type="button"
                aria-label="运行诊断"
                title="运行诊断"
                onClick={props.onOpenDiagnostics}
                className="grid size-8 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-highest/70 hover:text-foreground"
              >
                <FolderOpen size={14} />
              </button>
              {activeBot && (
                <span className="ml-1 inline-flex h-7 max-w-[168px] items-center gap-1.5 rounded-full bg-tonal px-2.5 font-mono text-[10.5px] text-tonal-foreground">
                  <span className="leading-none">{activeBot.avatar || '◈'}</span>
                  <span className="truncate">{activeBot.name}</span>
                </span>
              )}
              {onEngineChange && externalEngines.length > 0 ? (
                <AgentEnginePicker
                  value={engineId}
                  engines={externalEngines}
                  labels={externalEngineLabels}
                  disabled={running}
                  onChange={onEngineChange}
                />
              ) : (
                engineId !== 'saki' && (
                  <span className="inline-flex min-w-0 items-center gap-1.5 px-1 text-xs text-muted-foreground">
                    <AgentEngineIcon id={engineId} />
                    <span className="truncate">
                      {agentEngineLabel(engineId, externalEngineLabels)}
                    </span>
                  </span>
                )
              )}
            </div>

            {running && onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="h-9 shrink-0 rounded-full bg-tonal px-4 text-xs text-tonal-foreground"
              >
                停止
              </button>
            ) : (
              <button
                type="button"
                disabled={running || value.trim().length === 0}
                onClick={send}
                aria-label={running ? '执行中' : '发送'}
                className="inline-flex h-9 items-center gap-1.5 rounded-full m3-state bg-primary px-4 font-sans text-[12px] font-medium text-primary-foreground shadow-xs hover:shadow-[var(--elevation-1)] active:scale-95 disabled:bg-surface-highest disabled:text-muted-foreground/50 disabled:shadow-none"
              >
                {running ? (
                  <>
                    <AsciiSpinner />
                    <span>处理中</span>
                  </>
                ) : (
                  <>
                    <span>发送</span>
                    <span aria-hidden="true" className="font-mono text-[11px] opacity-70">
                      ↵
                    </span>
                    <ArrowUp size={13} />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  )
}
