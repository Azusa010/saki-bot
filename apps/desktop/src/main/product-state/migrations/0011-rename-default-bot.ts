import type { Migration } from './0001-create-tasks'

export const M0011_RENAME_DEFAULT_BOT: Migration = {
  version: 11,
  name: 'rename-default-bot',
  up: (db) => {
    db.exec(`
      UPDATE bots SET name = 'saki-bot'
      WHERE id = 'bot-default' AND name = 'PersonalAgent'
    `)
  }
}
