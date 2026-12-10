import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  applyStreamNotice,
  applyThinkingTraceNotice,
  createInitialStreamState,
  type LiveStreamState,
  type TaskThinkingTrace,
  type ThinkingSegment
} from '../view-model'

export interface UseAgentStreamResult {
  streamState: LiveStreamState | null
  thinkingByTaskId: Record<string, string>
  thinkingSegmentsByTaskId: Record<string, ThinkingSegment[]>
  typingTaskId: string | null
  beginStreamTurn: () => void
  finishStreamTurn: () => void
  clearTypingTask: () => void
}

/** 订阅主进程 agent-stream 推送并维护当前轮次的思考、工具与打字机状态。 */
export function useAgentStream(): UseAgentStreamResult {
  const [streamState, setStreamState] = useState<LiveStreamState | null>(null)
  const [thinkingByTaskId, setThinkingByTaskId] = useState<Record<string, string>>({})
  const [thinkingTraceByTaskId, setThinkingTraceByTaskId] = useState<
    Record<string, TaskThinkingTrace>
  >({})
  const thinkingSegmentsByTaskId = useMemo(() => {
    const out: Record<string, ThinkingSegment[]> = {}
    for (const [taskId, trace] of Object.entries(thinkingTraceByTaskId)) {
      out[taskId] = trace.segments
    }
    return out
  }, [thinkingTraceByTaskId])

  // 打字机归属：最近一次吐过正文增量的任务。发送/切换会话时清位，
  // 任务完成后不清——正式消息要接续同一条打字曲线，换场不蹦字。
  const [typingTaskId, setTypingTaskId] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = window.personalAgent.onAgentStream((notice) => {
      setStreamState((current) => applyStreamNotice(current, notice))
      setThinkingTraceByTaskId((prev) => applyThinkingTraceNotice(prev, notice))
      if (notice.kind === 'thinking') {
        setThinkingByTaskId((prev) => ({
          ...prev,
          [notice.taskId]: (prev[notice.taskId] ?? '') + notice.delta
        }))
      } else if (notice.kind === 'reply') {
        setTypingTaskId((current) => current ?? notice.taskId)
      }
    })
    return unsubscribe
  }, [])

  const beginStreamTurn = useCallback((): void => {
    setTypingTaskId(null)
    setStreamState(createInitialStreamState())
  }, [])

  const finishStreamTurn = useCallback((): void => {
    setStreamState(null)
  }, [])

  const clearTypingTask = useCallback((): void => {
    setTypingTaskId(null)
  }, [])

  return {
    streamState,
    thinkingByTaskId,
    thinkingSegmentsByTaskId,
    typingTaskId,
    beginStreamTurn,
    finishStreamTurn,
    clearTypingTask
  }
}
