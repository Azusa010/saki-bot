import { ERROR_CODE } from '@personal-agent/protocol'
import type {
  ConversationSummary,
  SetConversationArchivedInput,
  SetConversationArchivedResult
} from '../../shared/ipc-contract'
import type {
  ConversationRecord,
  ConversationRepository
} from '../product-state/conversation-repository'

export interface ArchiveConversationDeps {
  conversations: ConversationRepository
  now?: () => string
}

function toSummary(record: ConversationRecord): ConversationSummary {
  return {
    id: record.id,
    title: record.title,
    updatedAt: record.updatedAt,
    ...(record.engineId ? { engineId: record.engineId } : {}),
    ...(record.archivedAt ? { archivedAt: record.archivedAt } : {})
  }
}

export function setConversationArchived(
  input: unknown,
  deps: ArchiveConversationDeps
): SetConversationArchivedResult {
  if (!input || typeof input !== 'object') {
    return {
      ok: false,
      code: ERROR_CODE.PROTOCOL_INVALID_REQUEST,
      message: '归档参数不能为空'
    }
  }

  const raw = input as Partial<SetConversationArchivedInput>
  const conversationId = typeof raw.conversationId === 'string' ? raw.conversationId.trim() : ''
  if (conversationId === '') {
    return {
      ok: false,
      code: ERROR_CODE.PROTOCOL_INVALID_REQUEST,
      message: 'conversationId 必须是非空字符串'
    }
  }

  if (typeof raw.archived !== 'boolean') {
    return {
      ok: false,
      code: ERROR_CODE.PROTOCOL_INVALID_REQUEST,
      message: 'archived 必须是布尔值'
    }
  }

  const existing = deps.conversations.findById(conversationId)
  if (!existing) {
    return {
      ok: false,
      code: ERROR_CODE.PROTOCOL_INVALID_REQUEST,
      message: `会话不存在: ${conversationId}`
    }
  }

  const nextArchivedAt = raw.archived
    ? (existing.archivedAt ?? deps.now?.() ?? new Date().toISOString())
    : null

  deps.conversations.setArchived(conversationId, nextArchivedAt)
  const updated = deps.conversations.findById(conversationId) ?? {
    ...existing,
    ...(nextArchivedAt ? { archivedAt: nextArchivedAt } : {})
  }

  return {
    ok: true,
    conversation: toSummary(updated)
  }
}
