import type { Migration } from './0001-create-tasks'

export const M0012_CONVERSATION_ENGINES: Migration = {
  version: 12,
  name: 'conversation-engines',
  up: (db) => {
    db.exec(
      "ALTER TABLE conversations ADD COLUMN engine_id TEXT CHECK (engine_id IN ('opencode', 'codex'))"
    )
    db.exec(`CREATE TABLE external_agent_sessions (
      conversation_id TEXT PRIMARY KEY REFERENCES conversations(id),
      session_id TEXT NOT NULL,
      cwd TEXT NOT NULL
    )`)
  }
}
