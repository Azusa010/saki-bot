import { afterEach, describe, expect, it } from 'vitest'
import {
  MEMORY_DB,
  migrate,
  openProductState,
  type SqliteDatabase
} from '../../../src/main/product-state/database'
import { SqliteConversationRepository } from '../../../src/main/product-state/conversation-repository'
import { MIGRATIONS } from '../../../src/main/product-state/migrations'

let memDb: SqliteDatabase | null = null

afterEach(() => {
  memDb?.close()
  memDb = null
})

describe('M0016_ENSURE_CONVERSATIONS_ARCHIVED_AT', () => {
  it('从缺少 archived_at 的 user_version=15 旧库升级时自动补齐该列并恢复会话读写', () => {
    memDb = openProductState(MEMORY_DB)
    // 模拟历史版本：跑了 1..13 与 15（跳过了后来插入的 14），user_version 停在 15
    const legacyMigrations = MIGRATIONS.filter((m) => m.version !== 14 && m.version !== 16)
    migrate(memDb, legacyMigrations)
    expect(memDb.pragma('user_version', { simple: true })).toBe(15)

    const colsBefore = memDb.prepare('PRAGMA table_info(conversations)').all() as { name: string }[]
    expect(colsBefore.some((c) => c.name === 'archived_at')).toBe(false)

    // 升级到最新 MIGRATIONS，应触发 0016 并补齐 archived_at
    const applied = migrate(memDb, MIGRATIONS)
    expect(applied).toEqual([16])
    expect(memDb.pragma('user_version', { simple: true })).toBe(16)

    const colsAfter = memDb.prepare('PRAGMA table_info(conversations)').all() as { name: string }[]
    expect(colsAfter.some((c) => c.name === 'archived_at')).toBe(true)

    const repo = new SqliteConversationRepository(memDb)
    const record = {
      id: 'conv-upgrade-1',
      botId: 'bot-default',
      title: '升级后新对话',
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z'
    }
    repo.insert(record)
    expect(repo.findById(record.id)).toEqual(record)
    const archivedAt = '2026-12-12T01:00:00Z'
    expect(repo.setArchived(record.id, archivedAt)).toBe(true)
    expect(repo.findById(record.id)?.archivedAt).toBe(archivedAt)
  })
})
