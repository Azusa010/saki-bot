import type { Migration } from './0001-create-tasks'

export const M0013_EXPAND_CONVERSATION_ENGINES: Migration = {
  version: 13,
  name: 'expand-conversation-engines',
  up: (db) => {
    db.exec(`
      ALTER TABLE conversations RENAME COLUMN engine_id TO legacy_engine_id;
      ALTER TABLE conversations ADD COLUMN engine_id TEXT CHECK (
        length(engine_id) BETWEEN 2 AND 64
        AND engine_id GLOB '[a-z]*'
        AND engine_id NOT GLOB '*[^a-z0-9-]*'
        AND engine_id <> 'saki'
      );
      UPDATE conversations SET engine_id = legacy_engine_id;
      ALTER TABLE conversations DROP COLUMN legacy_engine_id;
    `)
  }
}
