import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { normalize } from 'node:path'
import type { ExternalAgentId } from '../../shared/agent-engines'
import type { ConversationTurnResult } from '../../shared/ipc-contract'
import { resolvePathReal } from '../capabilities/path-guard'
import { resolveRoot } from '../capabilities/roots'
import {
  beginTask,
  cancelActiveTask,
  currentTask,
  endTask,
  TaskBusyError
} from '../policy/task-context'
import type { SqliteDatabase } from '../product-state/database'
import { SqliteEventRepository } from '../product-state/event-repository'
import { SqliteTaskRepository } from '../product-state/task-repository'
import { type AcpSession, runAcpTurn } from '../runtime/acp-turn'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'
import { publishAgentStream } from '../runtime/stream-fanout'
import type { ExternalAgentLaunch } from '../settings/external-agent-settings'

const TURN_TIMEOUT_MS = 15 * 60_000
let activeTurnCompletion: Promise<void> | undefined

export function cancelExternalTurn(taskId: unknown): boolean {
  const task = currentTask()
  if (!task?.engineId || task.taskId !== taskId) return false
  cancelActiveTask()
  return true
}

export async function waitForExternalTurn(): Promise<void> {
  await activeTurnCompletion
}

export async function runExternalTurn(
  db: SqliteDatabase,
  conversationId: string,
  engineId: ExternalAgentId,
  text: string,
  launch?: ExternalAgentLaunch
): Promise<ConversationTurnResult> {
  const taskId = randomUUID()
  let signal: AbortSignal
  try {
    signal = beginTask(taskId, text, [], { taskId, capabilities: [] }, engineId).signal
  } catch (error) {
    if (!(error instanceof TaskBusyError)) throw error
    return { ok: false, code: RUNTIME_ERROR_CODE.TASK_BUSY, message: error.message }
  }
  const completion = Promise.withResolvers<void>()
  activeTurnCompletion = completion.promise
  const tasks = new SqliteTaskRepository(db)
  const events = new SqliteEventRepository(db)
  const stamp = (): string => new Date().toISOString()
  const deadline = AbortSignal.timeout(TURN_TIMEOUT_MS)
  try {
    const started = { type: 'task_started', occurredAt: stamp(), payload: { engineId } }
    db.transaction(() => {
      tasks.insert({
        id: taskId,
        goal: text,
        status: 'pending',
        createdAt: stamp(),
        updatedAt: stamp()
      })
      tasks.updateStatus(taskId, 'running', stamp())
      db.prepare('UPDATE tasks SET conversation_id = ? WHERE id = ?').run(conversationId, taskId)
      events.append({ taskId, ...started })
    })()
    publishAgentStream({ kind: 'event', taskId, event: started })

    let reply: string
    try {
      const workspace = await resolvePathReal(resolveRoot('workspace'))
      if (!workspace.ok) throw new Error(workspace.reason)
      const cwd = normalize(workspace.path)
      if (!(await stat(cwd)).isDirectory()) throw new Error('工作区必须是目录')
      const session = db
        .prepare(
          'SELECT session_id AS sessionId, cwd FROM external_agent_sessions WHERE conversation_id = ?'
        )
        .get(conversationId) as AcpSession | undefined
      if (session && session.cwd !== cwd) {
        throw new Error(`请先切回该会话的工作区 ${session.cwd}`)
      }
      const result = await runAcpTurn({
        agentId: engineId,
        launch,
        session,
        cwd,
        text,
        signal: AbortSignal.any([signal, deadline]),
        onSession: ({ sessionId, cwd }) => {
          db.prepare(
            'INSERT INTO external_agent_sessions (conversation_id, session_id, cwd) VALUES (?, ?, ?)'
          ).run(conversationId, sessionId, cwd)
        },
        onReply: (delta) => publishAgentStream({ kind: 'reply', taskId, delta })
      })
      if (result.cancelled && !signal.aborted) cancelActiveTask()
      signal.throwIfAborted()
      reply = result.reply
    } catch (error) {
      const status = signal.aborted ? 'cancelled' : 'failed'
      const code = signal.aborted
        ? RUNTIME_ERROR_CODE.CANCELLED
        : deadline.aborted
          ? RUNTIME_ERROR_CODE.TIMEOUT
          : RUNTIME_ERROR_CODE.CRASHED
      const reason = signal.aborted
        ? '已停止外部引擎任务'
        : deadline.aborted
          ? '外部引擎任务超时'
          : error instanceof Error
            ? error.message
            : String(error)
      db.transaction(() => {
        events.append({
          taskId,
          type: `task_${status}`,
          occurredAt: stamp(),
          payload: { engineId, code, reason }
        })
        tasks.updateStatus(taskId, status, stamp())
      })()
      return { ok: true, taskId, status, reason }
    }

    db.transaction(() => {
      events.append({
        taskId,
        type: 'task_completed',
        occurredAt: stamp(),
        payload: { engineId, reply }
      })
      tasks.updateStatus(taskId, 'completed', stamp())
    })()
    return { ok: true, taskId, status: 'completed', reply }
  } catch (error) {
    return {
      ok: false,
      code: RUNTIME_ERROR_CODE.DB_FAILED,
      message: error instanceof Error ? error.message : String(error)
    }
  } finally {
    endTask()
    activeTurnCompletion = undefined
    completion.resolve()
  }
}
