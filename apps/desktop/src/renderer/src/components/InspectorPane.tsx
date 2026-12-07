import { useMemo, useState } from 'react'
import type { BotView, MessageView, WorkspaceView } from '../../../shared/ipc-contract'
import { extractFacts, type LiveStreamState } from '../view-model'
import { getTreeConnector } from '@renderer/lib/ascii-micro'
import type { AsciiPlateKey } from '@renderer/lib/ascii-plates'
import { AsciiArtExhibit } from './AsciiArtExhibit'
import { AsciiEmptyState } from './AsciiPrimitives'
import { cn } from '@renderer/lib/utils'

export interface InspectorPaneProps {
  open: boolean
  plate: AsciiPlateKey
  activeBot: BotView | null
  workspace: WorkspaceView | null
  messages: MessageView[]
  streamState: LiveStreamState | null
  onSelectPlate: (plate: AsciiPlateKey) => void
}

type InspectorTab = 'exhibit' | 'activity' | 'facts'

export function InspectorPane({
  open,
  plate,
  activeBot,
  workspace,
  messages,
  streamState,
  onSelectPlate
}: InspectorPaneProps): React.JSX.Element | null {
  const [tab, setTab] = useState<InspectorTab>('exhibit')

  const facts = useMemo(() => {
    const collected = []
    for (const msg of messages) {
      if (msg.timeline) {
        collected.push(...extractFacts(msg.timeline.events))
      }
    }
    return collected
  }, [messages])

  const recentEvents = useMemo(() => {
    if (streamState && streamState.events.length > 0) {
      return streamState.events.slice(-8)
    }
    const lastWithTimeline = [...messages].reverse().find((m) => m.timeline !== null)
    return lastWithTimeline?.timeline?.events.slice(-8) ?? []
  }, [messages, streamState])

  if (!open) return null

  const tabs: { id: InspectorTab; label: string }[] = [
    { id: 'exhibit', label: '展品' },
    { id: 'activity', label: '动态' },
    { id: 'facts', label: `依据 (${facts.length})` }
  ]

  return (
    <aside
      aria-label="辅助检查器"
      className="flex w-[320px] shrink-0 flex-col border-l border-border/50 bg-surface-low"
    >
      <div className="shrink-0 border-b border-border/50 p-2.5">
        <div className="grid grid-cols-3 gap-1 rounded-full bg-surface-container p-1">
          {tabs.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  'h-8 rounded-full m3-state font-mono text-[11px]',
                  active
                    ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
        {tab === 'exhibit' && (
          <>
            <AsciiArtExhibit
              variant="mini"
              animated={false}
              plate={plate}
              onSelectPlate={onSelectPlate}
            />
            <div className="space-y-1.5 rounded-2xl m3-squircle border border-border/40 bg-surface-container p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-gold">
                :: ACTIVE COMPANION
              </div>
              <div className="text-[13px] font-medium text-foreground">
                {activeBot ? `${activeBot.avatar || '◈'} ${activeBot.name}` : 'Saki Bot'}
              </div>
              {activeBot?.description && (
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                  {activeBot.description}
                </p>
              )}
            </div>
            <div className="space-y-1 rounded-2xl m3-squircle border border-border/40 bg-surface-container p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                :: WORKSPACE
              </div>
              <div className="break-all font-mono text-[11px] text-foreground/85">
                {workspace?.current || '尚未指定工作区'}
              </div>
            </div>
          </>
        )}

        {tab === 'activity' && (
          <div className="space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-gold">
              :: EXECUTION TRACE
            </div>
            {recentEvents.length === 0 ? (
              <AsciiEmptyState kind="trace" message="当前会话暂无工具执行轨迹。" />
            ) : (
              recentEvents.map((ev, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl m3-squircle border border-border/40 bg-surface-container p-3"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                    <span>
                      <span aria-hidden="true" className="mr-1.5 text-muted-foreground/60">
                        {getTreeConnector(idx, recentEvents.length)}
                      </span>
                      {ev.type}
                    </span>
                    <span>#{idx + 1}</span>
                  </div>
                  <div className="mt-1 break-all font-mono text-[11px] text-foreground/90">
                    {JSON.stringify(ev.payload).slice(0, 140)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'facts' && (
          <div className="space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-gold">
              :: GROUNDED FACTS
            </div>
            {facts.length === 0 ? (
              <AsciiEmptyState kind="facts" message="本轮对话尚未提取本地文档依据。" />
            ) : (
              facts.map((fact, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl m3-squircle border border-border/40 bg-surface-container p-3 text-[12px]"
                >
                  <p className="text-foreground/90">{fact.text}</p>
                  {fact.pageRefs.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {fact.pageRefs.map((p) => (
                        <span
                          key={p}
                          className="rounded-full bg-tonal px-2 py-0.5 font-mono text-[10px] text-tonal-foreground"
                        >
                          p.{p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
