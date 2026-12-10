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
  thinkingTraceByTaskId: Record<string, TaskThinkingTrace>
  thinkingSegmentsByTaskId: Record<string, ThinkingSegment[]>
  typingTaskId: string | null
  beginStream: () => void
  endStream: () => void
  resetTyping: () => void
}

export function useAgentStream(): UseAgentStreamResult {
  const [streamState, setStreamState] = useState<LiveStreamState | null>(null)
  const [thinkingByTaskId, setThinkingByTaskId] = useState<Record<string, string>>({})
  const [thinkingTraceByTaskId, setThinkingTraceByTaskId] = useState<
    Record<string, TaskThinkingTrace>
  >({})
  // 打字机归属：最近一次吐过正文增量的任务。发送/切换会话时清位，
  // 任务完成后不清——正式消息要接续同一条打字曲线，换场不蹦字。
  const [typingTaskId, setTypingTaskId] = useState<string | null>(null)

  const thinkingSegmentsByTaskId = useMemo(() => {
    const out: Record<string, ThinkingSegment[]> = {}
    for (const [taskId, trace] of Object.entries(thinkingTraceByTaskId)) {
      out[taskId] = trace.segments
    }
    return out
  }, [thinkingTraceByTaskId])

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

  const beginStream = useCallback((): void => {
    setTypingTaskId(null)
    setStreamState(createInitialStreamState())
  }, [])

  const endStream = useCallback((): void => {
    setStreamState(null)
  }, [])

  const resetTyping = useCallback((): void => {
    setTypingTaskId(null)
  }, [])

  return {
    streamState,
    thinkingByTaskId,
    thinkingTraceByTaskId,
    thinkingSegmentsByTaskId,
    typingTaskId,
    beginStream,
    endStream,
    resetTyping
  }
}
