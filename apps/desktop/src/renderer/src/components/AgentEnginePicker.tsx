import { Check, ChevronDown } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import {
  agentEngineLabel,
  isExternalAgentId,
  type AgentEngineId,
  type ExternalAgentId
} from '../../../shared/agent-engines'
import { AgentEngineIcon } from './AgentEngineIcon'

interface AgentEnginePickerProps {
  value: AgentEngineId
  engines: readonly ExternalAgentId[]
  labels?: Partial<Record<ExternalAgentId, string>>
  disabled: boolean
  onChange: (engine: AgentEngineId) => void
}

export function AgentEnginePicker({
  value,
  engines,
  labels,
  disabled,
  onChange
}: AgentEnginePickerProps): React.JSX.Element {
  const options: AgentEngineId[] = ['saki', ...engines]
  const currentLabel = agentEngineLabel(value, labels)

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="执行引擎"
          title={currentLabel}
          disabled={disabled}
          className="inline-flex h-7 min-w-0 max-w-44 items-center gap-1.5 rounded-lg bg-surface-container px-2 text-xs text-foreground hover:bg-surface-high focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
        >
          <AgentEngineIcon id={value} />
          <span className="truncate">{currentLabel}</span>
          <ChevronDown aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-48 max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-border bg-surface-container p-1 text-foreground shadow-lg"
        >
          <DropdownMenu.RadioGroup
            value={value}
            onValueChange={(engine) => {
              if (engine === 'saki' || isExternalAgentId(engine)) onChange(engine)
            }}
          >
            {options.map((id) => (
              <DropdownMenu.RadioItem
                key={id}
                value={id}
                className="flex min-h-8 cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-xs outline-none data-[highlighted]:bg-surface-high"
              >
                <AgentEngineIcon id={id} />
                <span className="min-w-0 flex-1 truncate">{agentEngineLabel(id, labels)}</span>
                <span className="grid size-4 shrink-0 place-items-center">
                  <DropdownMenu.ItemIndicator>
                    <Check aria-hidden="true" className="size-3.5 text-primary" />
                  </DropdownMenu.ItemIndicator>
                </span>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
