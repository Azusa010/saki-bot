import type { Migration } from './0001-create-tasks'

/**
 * 历史版本中 0015 (pdf_files) 曾先于 0014 (archived_at) 合入主干，
 * 导致已升级到 user_version=15 的旧库在拉取 0014 后跳过 ALTER TABLE。
 * 此迁移通过 PRAGMA table_info 幂等补齐 archived_at 列。
 */
export const M0016_ENSURE_CONVERSATIONS_ARCHIVED_AT: Migration = {
  version: 16,
  name: 'ensure-conversations-archived-at',
  up: (db) => {
    const columns = db.prepare('PRAGMA table_info(conversations)').all() as { name: string }[]
    if (!columns.some((col) => col.name === 'archived_at')) {
      db.exec(`ALTER TABLE conversations ADD COLUMN archived_at TEXT;`)
    }
  }
}
