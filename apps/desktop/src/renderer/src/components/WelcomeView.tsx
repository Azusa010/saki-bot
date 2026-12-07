import React, { useEffect, useState } from 'react'
import { Edit2 } from 'lucide-react'
import type { BotView } from '../../../shared/ipc-contract'
import type { AsciiPlateKey } from '@renderer/lib/ascii-plates'
import { resolveCircadianMood } from '@renderer/lib/circadian'
import { AsciiArtExhibit } from './AsciiArtExhibit'
import { AsciiRule } from './AsciiInk'

export interface WelcomeViewProps {
  activeBot?: BotView | null
  plate: AsciiPlateKey
  animated?: boolean
  onAction: (text: string) => void
  onEditBot?: (bot: BotView) => void
  /** 新对话态把输入区收进同一列，hero 与输入框是一个整体 */
  composer?: React.ReactNode
}

interface SuggestionItem {
  text: string
  prompt: string
}

function getSuggestionsForBot(bot?: BotView | null): SuggestionItem[] {
  if (!bot) {
    return [
      { text: '规划开发路线', prompt: '帮助我分步骤规划新项目的核心功能与开发路线。' },
      { text: '编写高内聚组件', prompt: '编写一个遵循规范的高内聚 TypeScript 组件与完备单元测试。' },
      { text: '研读本地知识库', prompt: '请对当前索引里的 PDF 文档做深入研读与关键信息提取。' },
      { text: '方案头脑风暴', prompt: '针对当前业务需求开展头脑风暴并输出可落地的架构建议。' }
    ]
  }

  const identity = `${bot.name} ${bot.description} ${bot.persona}`.toLowerCase()

  if (
    identity.includes('代码') ||
    identity.includes('code') ||
    identity.includes('极客') ||
    identity.includes('编程') ||
    identity.includes('开发')
  ) {
    return [
      { text: '代码审计与重构', prompt: '请审查我的一段核心代码，指出潜在性能陷阱并给出优雅重构方案。' },
      { text: '异常诊断排查', prompt: '分析最近一次的异常报错堆栈，指出根本原因并提供最小修复补丁。' },
      { text: '架构与契约设计', prompt: '为新功能设计模块划分、接口契约与单向数据流转图。' },
      {
        text: '算法与复杂度优化',
        prompt: '针对特定业务逻辑设计纯函数算法，降低时空复杂度并保证测试覆盖。'
      }
    ]
  }

  if (
    identity.includes('分析') ||
    identity.includes('analyst') ||
    identity.includes('研') ||
    identity.includes('数据') ||
    identity.includes('文档')
  ) {
    return [
      {
        text: '条款与风险提取',
        prompt: '请提取当前索引合同或技术文档中的关键条款、责任边界与潜在风险点。'
      },
      { text: '多文档差异对比', prompt: '对比索引中多份 PDF 文件的核心指标、约定与条款差异。' },
      { text: '全库深度研读', prompt: '对当前索引的全部业务与技术文档生成结构化深度研读报告。' },
      { text: '可行性评估', prompt: '评估当前方案的权衡利弊与潜在瓶颈，给出清晰的决策参考。' }
    ]
  }

  return [
    { text: '规划任务步骤', prompt: `作为${bot.name}，请帮助我分步骤规划新任务的实施细节。` },
    { text: '查阅知识库', prompt: '请查阅当前本地索引中的知识库，并回答相关专业问题。' },
    { text: '专业探讨建议', prompt: '结合你的专业人设，为我当前的场景提供建议。' },
    { text: '撰写方案产出', prompt: '协助我撰写高质量的方案、文档或执行清单。' }
  ]
}

const DEFAULT_BOT_DESC = '系统默认主智能体，提供全局任务编排与全能对话支持'

export function WelcomeView({
  activeBot,
  plate,
  animated = true,
  onAction,
  onEditBot,
  composer
}: WelcomeViewProps): React.JSX.Element {
  const [mood, setMood] = useState(() => resolveCircadianMood(new Date().getHours()))

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMood(resolveCircadianMood(new Date().getHours()))
    }, 300_000)
    return () => window.clearInterval(timer)
  }, [])

  const suggestions = getSuggestionsForBot(activeBot)
  const customDesc =
    activeBot?.description && activeBot.description !== DEFAULT_BOT_DESC
      ? activeBot.description
      : null

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-center overflow-y-auto bg-background px-0 py-4 text-foreground">
      <div className="flex w-full flex-col items-center gap-4">
        {/* 首页唯一保留的占满左右全宽的 ASCII 动态艺术 */}
        <div className="w-full">
          <AsciiArtExhibit variant="hero" plate={plate} animated={animated} mood={mood} />
        </div>

        {/* 居中的问候语、输入区与快捷条目 */}
        <div className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-3.5 px-6 text-center">
          {/* 随昼夜时辰变化的克制衬线问候语 */}
          <div className="group flex flex-col items-center gap-1">
            <div className="flex items-center gap-1.5">
              <h1 className="m-0 font-serif text-[24px] font-normal leading-tight tracking-[0.08em] text-foreground">
                {mood.greeting}
              </h1>
              {activeBot && onEditBot && (
                <button
                  type="button"
                  title="修改人设"
                  onClick={() => onEditBot(activeBot)}
                  className="grid size-7 place-items-center rounded-full m3-state text-muted-foreground opacity-0 transition-opacity hover:bg-surface-high hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Edit2 size={13} />
                </button>
              )}
            </div>
            <p className="m-0 flex items-center gap-2 text-[12.5px] leading-relaxed tracking-[0.04em] text-muted-foreground/80">
              <span>{customDesc ?? mood.subtitle}</span>
              <span aria-hidden="true" className="font-mono text-[10px] text-ink-faint">
                │
              </span>
              <span className="font-mono text-[10.5px] tracking-[0.12em] text-gold">
                {mood.label}
              </span>
            </p>
          </div>

          {/* 内嵌输入区 */}
          {composer !== undefined && <div className="w-full text-left">{composer}</div>}

          {/* 字符编号的快捷条目：01 / 02 / 03 / 04 */}
          <div className="flex w-full flex-wrap items-center justify-center gap-x-1 gap-y-1.5 pt-0.5">
            {suggestions.map((item, index) => (
              <button
                key={item.text}
                type="button"
                onClick={() => onAction(item.prompt)}
                className="group inline-flex items-center gap-2 rounded-full m3-state px-3 py-1.5 text-[12.5px] text-muted-foreground hover:bg-surface-container/70 hover:text-foreground"
              >
                <span
                  aria-hidden="true"
                  className="font-mono text-[10px] tracking-[0.08em] text-ink transition-colors group-hover:text-gold"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span aria-hidden="true" className="font-mono text-[10px] text-ink-faint/70">
                  ·
                </span>
                <span>{item.text}</span>
              </button>
            ))}
          </div>

          <AsciiRule className="w-full max-w-[420px] opacity-70" ornament="" />
        </div>
      </div>
    </div>
  )
}
