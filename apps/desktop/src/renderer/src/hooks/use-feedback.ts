import { useCallback, useEffect, useRef, useState } from 'react'

export interface UseFeedbackResult {
  feedback: string | null
  showFeedback: (text: string) => void
}

export function useFeedback(durationMs = 2600): UseFeedbackResult {
  const [feedback, setFeedback] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)

  const showFeedback = useCallback(
    (text: string): void => {
      setFeedback(text)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setFeedback(null)
      }, durationMs)
    },
    [durationMs]
  )

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  return { feedback, showFeedback }
}
