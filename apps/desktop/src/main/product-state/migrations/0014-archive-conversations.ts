import type { Migration } from './0001-create-tasks'

export const M0014_ARCHIVE_CONVERSATIONS: Migration = {
  version: 14,
  name: 'archive-conversations',
  up: (db) => {
    db.exec(`ALTER TABLE conversations ADD COLUMN archived_at TEXT;`)
  }
}
