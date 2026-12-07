import type { PlanStep } from '../../shared/domain'
import type { TaskScope } from '../capabilities/scope'
import type { ExternalAgentId } from '../../shared/agent-engines'

/**
 * 一个正在跑的任务在策略眼里的样子。
 */
export interface ActiveTask {
  readonly taskId: string
  readonly goal: string
  readonly plan: readonly PlanStep[]
  readonly scope?: TaskScope
  readonly engineId?: ExternalAgentId
  readonly signal: AbortSignal
  executedCalls: number
}

/**
 * 已经有一个任务在跑，又来一个 beginTask。
 */
export class TaskBusyError extends Error {
  constructor(readonly runningTaskId: string) {
    super(`已有任务在跑: ${runningTaskId}`)
    this.name = 'TaskBusyError'
  }
}

// 当前正在跑的任务
let current: ActiveTask | null = null
let taskController: AbortController | null = null

export function beginTask(
  taskId: string,
  goal: string,
  plan: readonly PlanStep[],
  scope?: TaskScope,
  engineId?: ExternalAgentId
): ActiveTask {
  if (current !== null) {
    throw new TaskBusyError(current.taskId)
  }
  taskController = new AbortController()
  current = {
    taskId,
    goal,
    plan,
    scope,
    signal: taskController.signal,
    executedCalls: 0,
    ...(engineId ? { engineId } : {})
  }
  return current
}

/** 幂等：run-task.ts 在 finally 里调，重复调或在没有任务时调都不能抛。
 *  抛了就会盖掉真正的失败原因。
 */
export function endTask(): void {
  cancelActiveTask()
  current = null
  taskController = null
}

/** 撤销执行权限，任务仍占槽，直到调用方记录终态。 */
export function cancelActiveTask(): void {
  taskController?.abort()
}

export function currentTask(): ActiveTask | null {
  return current
}

/** 放行一次工具调用后由策略自己加一，返回加完之后的序号（第几次，从 1 起）。 */
export function recordExecutedCall(): number {
  if (current === null) return 0
  current.executedCalls += 1
  return current.executedCalls
}

/** 动态重规划（Re-planning）后更新内存中活动任务的 plan。 */
export function updateActiveTaskPlan(plan: readonly PlanStep[]): void {
  if (current !== null) {
    current = { ...current, plan }
  }
}
