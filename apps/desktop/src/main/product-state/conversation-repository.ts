import type { ConversationRecord } from 'src/shared/domain'
import type { SqliteDatabase } from './database'
import { isExternalAgentId } from '../../shared/agent-engines'

export type { ConversationRecord }

interface ConversationRow {
  id: string
  bot_id: string
  title: string
  created_at: string
  updated_at: string
  engine_id: string | null
  archived_at: string | null
}

function toRecord(row: ConversationRow): ConversationRecord {
  const record: ConversationRecord = {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
  if (row.bot_id !== null && row.bot_id !== undefined) {
    record.botId = row.bot_id
  }
  if (row.engine_id !== null) {
    if (!isExternalAgentId(row.engine_id))
      throw new Error(`无法识别会话的执行引擎：${row.engine_id}`)
    record.engineId = row.engine_id
  }
  if (row.archived_at !== null && row.archived_at !== undefined) {
    record.archivedAt = row.archived_at
  }
  return record
}

export interface ConversationRepository {
  insert(record: ConversationRecord): void
  findById(id: string): ConversationRecord | null
  findByBotId(botId: string): ConversationRecord | null
  list(): ConversationRecord[]
  // 刷一次 updated_at，表示这个会话刚被用过
  touch(id: string, updatedAt: string): void
  // 设置或清除归档时间戳（null 表示取消归档）
  setArchived(id: string, archivedAt: string | null): boolean
}

export class SqliteConversationRepository implements ConversationRepository {
  constructor(private db: SqliteDatabase) {}

  insert(record: ConversationRecord): void {
    this.db
      .prepare(
        `INSERT INTO conversations (id, bot_id, title, created_at, updated_at, engine_id, archived_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.botId,
        record.title,
        record.createdAt,
        record.updatedAt,
        record.engineId ?? null,
        record.archivedAt ?? null
      )
  }

  findById(id: string): ConversationRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, bot_id, title, created_at, updated_at, engine_id, archived_at FROM conversations WHERE id = ?`
      )
      .get(id) as ConversationRow | undefined
    return row === undefined ? null : toRecord(row)
  }
  findByBotId(botId: string): ConversationRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, bot_id, title, created_at, updated_at, engine_id, archived_at FROM conversations
         WHERE bot_id = ? AND engine_id IS NULL ORDER BY (archived_at IS NOT NULL), created_at, id LIMIT 1`
      )
      .get(botId) as ConversationRow | undefined
    return row === undefined ? null : toRecord(row)
  }

  list(): ConversationRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, bot_id, title, created_at, updated_at, engine_id, archived_at
         FROM conversations ORDER BY updated_at DESC`
      )
      .all() as ConversationRow[]
    return rows.map(toRecord)
  }

  touch(id: string, updatedAt: string): void {
    this.db.prepare(`UPDATE conversations SET updated_at = ? WHERE id = ?`).run(updatedAt, id)
  }

  setArchived(id: string, archivedAt: string | null): boolean {
    const result = this.db
      .prepare(`UPDATE conversations SET archived_at = ? WHERE id = ?`)
      .run(archivedAt, id)
    return result.changes > 0
  }
}
