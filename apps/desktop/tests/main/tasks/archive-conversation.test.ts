import { describe, it, expect, afterEach } from 'vitest'
import {
  openProductState,
  migrate,
  MEMORY_DB,
  type SqliteDatabase
} from '../../../src/main/product-state/database'
import { SqliteConversationRepository } from '../../../src/main/product-state/conversation-repository'
import { setConversationArchived } from '../../../src/main/tasks/archive-conversation'

let db: SqliteDatabase | null = null

afterEach(() => {
  db?.close()
  db = null
})

function makeRepo(): SqliteConversationRepository {
  const d = openProductState(MEMORY_DB)
  db = d
  migrate(d)
  d.prepare('DELETE FROM conversations').run()
  return new SqliteConversationRepository(d)
}

describe('setConversationArchived', () => {
  it('归档成功时写入 archivedAt 并返回完整摘要', () => {
    const conversations = makeRepo()
    conversations.insert({
      id: 'c-1',
      title: '测试会话',
      createdAt: '2026-09-17T09:00:00.000Z',
      updatedAt: '2026-09-17T10:00:00.000Z'
    })

    const result = setConversationArchived(
      { conversationId: 'c-1', archived: true },
      { conversations, now: () => '2026-09-17T12:00:00.000Z' }
    )

    expect(result).toEqual({
      ok: true,
      conversation: {
        id: 'c-1',
        title: '测试会话',
        updatedAt: '2026-09-17T10:00:00.000Z',
        archivedAt: '2026-09-17T12:00:00.000Z'
      }
    })
    expect(conversations.findById('c-1')?.archivedAt).toBe('2026-09-17T12:00:00.000Z')
  })

  it('幂等重复归档保留原 archivedAt 时间戳', () => {
    const conversations = makeRepo()
    conversations.insert({
      id: 'c-1',
      title: '测试会话',
      createdAt: '2026-09-17T09:00:00.000Z',
      updatedAt: '2026-09-17T10:00:00.000Z',
      archivedAt: '2026-09-17T11:00:00.000Z'
    })

    const result = setConversationArchived(
      { conversationId: 'c-1', archived: true },
      { conversations, now: () => '2026-09-17T12:00:00.000Z' }
    )

    expect(result).toEqual({
      ok: true,
      conversation: {
        id: 'c-1',
        title: '测试会话',
        updatedAt: '2026-09-17T10:00:00.000Z',
        archivedAt: '2026-09-17T11:00:00.000Z'
      }
    })
  })

  it('取消归档时清除 archivedAt，返回摘要不包含 archivedAt', () => {
    const conversations = makeRepo()
    conversations.insert({
      id: 'c-1',
      title: '测试会话',
      createdAt: '2026-09-17T09:00:00.000Z',
      updatedAt: '2026-09-17T10:00:00.000Z',
      archivedAt: '2026-09-17T11:00:00.000Z'
    })

    const result = setConversationArchived(
      { conversationId: 'c-1', archived: false },
      { conversations }
    )

    expect(result).toEqual({
      ok: true,
      conversation: {
        id: 'c-1',
        title: '测试会话',
        updatedAt: '2026-09-17T10:00:00.000Z'
      }
    })
    expect(conversations.findById('c-1')?.archivedAt).toBeUndefined()
  })

  it('会话不存在或入参非法时返回 PROTOCOL_INVALID_REQUEST', () => {
    const conversations = makeRepo()

    const missing = setConversationArchived(
      { conversationId: 'c-missing', archived: true },
      { conversations }
    )
    expect(missing).toEqual({
      ok: false,
      code: 'PROTOCOL_INVALID_REQUEST',
      message: '会话不存在: c-missing'
    })

    for (const bad of [
      null,
      undefined,
      {},
      { conversationId: '   ', archived: true },
      { conversationId: 'c-1', archived: 'true' }
    ]) {
      const res = setConversationArchived(bad, { conversations })
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.code).toBe('PROTOCOL_INVALID_REQUEST')
      }
    }
  })
})
