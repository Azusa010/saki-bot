import { useCallback } from 'react'

export interface UseWorkspaceActionsResult {
  switchWorkspace: (dir: string) => void
  chooseWorkspace: () => void
  removeBookmark: (dir: string) => void
}

export function useWorkspaceActions(
  invalidateWorkspace: () => Promise<void>,
  showFeedback: (text: string) => void
): UseWorkspaceActionsResult {
  const applyResult = useCallback(
    (label: string, result: { ok: boolean; message?: string; changed?: boolean }): void => {
      if (result.ok) {
        void invalidateWorkspace()
        if (result.changed !== false) showFeedback(`${label}完成。`)
      } else {
        showFeedback(result.message ?? `${label}失败。`)
      }
    },
    [invalidateWorkspace, showFeedback]
  )

  const switchWorkspace = useCallback(
    (dir: string): void => {
      void window.personalAgent.switchWorkspace(dir).then((r) => applyResult('切换工作区', r))
    },
    [applyResult]
  )

  const chooseWorkspace = useCallback((): void => {
    void window.personalAgent.chooseWorkspace().then((r) => applyResult('切换工作区', r))
  }, [applyResult])

  const removeBookmark = useCallback(
    (dir: string): void => {
      void window.personalAgent.removeWorkspaceBookmark(dir).then((r) => applyResult('删除书签', r))
    },
    [applyResult]
  )

  return { switchWorkspace, chooseWorkspace, removeBookmark }
}
