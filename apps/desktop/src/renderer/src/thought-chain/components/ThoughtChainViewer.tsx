import React, { useMemo } from 'react'
import type { TaskTimeline } from '../../../../shared/ipc-contract'
import type { LiveStreamState, ThinkingSegment } from '../../view-model'
import { stepsToFlowLines } from '../flow'
import { streamStateToSteps, timelineToSteps } from '../transformer'
import type { ToolStepView } from '../types'
import { StepFlow } from './StepFlow'

export interface ThoughtChainViewerProps {
  timeline?: TaskTimeline | null
  liveStream?: LiveStreamState | null
  isStreaming?: boolean
  hasReplyStarted?: boolean
  cachedThinking?: string
  thinkingSegments?: readonly ThinkingSegment[]
  onRetryStep?: (step: ToolStepView) => void
  className?: string
}

/**
 * 执行轨迹的入口：把时间线/流式状态转成步骤，再翻成可自动折叠的叙述流。
 */
export const ThoughtChainViewer: React.FC<ThoughtChainViewerProps> = ({
  timeline = null,
  liveStream = null,
  isStreaming = false,
  hasReplyStarted = false,
  cachedThinking,
  thinkingSegments,
  className = ''
}) => {
  const lines = useMemo(() => {
    const steps = liveStream
      ? streamStateToSteps(liveStream, thinkingSegments)
      : timeline
        ? timelineToSteps(timeline, cachedThinking, thinkingSegments)
        : []
    return stepsToFlowLines(steps)
  }, [timeline, liveStream, cachedThinking, thinkingSegments])

  if (lines.length === 0) return null

  const autoExpand = Boolean(isStreaming) && !hasReplyStarted

  return <StepFlow lines={lines} autoExpand={autoExpand} className={className} />
}
