import { useCallback, useEffect, useState } from 'react'
import type {
  PermissionDecision,
  PermissionRecord,
  PermissionRespondResult
} from '../../../shared/ipc-contract'

export interface UsePermissionGateResult {
  pendingPermission: PermissionRecord | null
  handleDecide: (decision: PermissionDecision) => Promise<void>
}

export function usePermissionGate(onFeedback: (text: string) => void): UsePermissionGateResult {
  const [pendingPermission, setPendingPermission] = useState<PermissionRecord | null>(null)

  useEffect(() => {
    const unsubscribe = window.personalAgent.onPermissionNotice((notice) => {
      if (notice.kind === 'requested') {
        setPendingPermission(notice.permission)
        return
      }
      setPendingPermission((current) =>
        current !== null && current.id === notice.permissionId ? null : current
      )
    })
    return unsubscribe
  }, [])

  const handleDecide = useCallback(
    async (decision: PermissionDecision): Promise<void> => {
      const target = pendingPermission
      if (target === null) return
      let result: PermissionRespondResult
      try {
        result = await window.personalAgent.respondPermission(target.id, decision)
      } catch (err) {
        onFeedback(`批准提交失败：${err instanceof Error ? err.message : String(err)}`)
        return
      }
      if (!result.ok) {
        onFeedback(`[${result.code}] ${result.message}`)
        return
      }
      setPendingPermission(null)
      onFeedback(
        (decision === 'approved' ? '已批准' : '已拒绝') +
          (result.repeated
            ? '（这条早就有同样的结论，本次点击没产生新副作用）'
            : ` ${target.capability}`)
      )
    },
    [onFeedback, pendingPermission]
  )

  return { pendingPermission, handleDecide }
}
