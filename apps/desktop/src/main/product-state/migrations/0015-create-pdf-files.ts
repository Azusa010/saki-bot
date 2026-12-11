import type { Migration } from './0001-create-tasks'

export const M0015_CREATE_PDF_FILES: Migration = {
  version: 15,
  name: 'create-pdf-files',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS pdf_files (
        absolute_path TEXT PRIMARY KEY,
        root_id       TEXT NOT NULL,
        name          TEXT NOT NULL,
        modified_at   TEXT NOT NULL,
        size_bytes    INTEGER NOT NULL,
        first_seen_at TEXT NOT NULL,
        last_seen_at  TEXT NOT NULL
      );
    `)
  }
}
