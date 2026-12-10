import { afterEach, describe, expect, it } from 'vitest'
import { findAll, upsertMany } from '../../../src/main/db/pdf-repository'
import {
  MEMORY_DB,
  migrate,
  openProductState,
  type SqliteDatabase
} from '../../../src/main/product-state/database'
import { MIGRATIONS } from '../../../src/main/product-state/migrations'
import { M0014_CREATE_PDF_FILES } from '../../../src/main/product-state/migrations/0014-create-pdf-files'

let db: SqliteDatabase | null = null

afterEach(() => {
  db?.close()
  db = null
})

describe('Migration 0014: create-pdf-files', () => {
  it('从 v13 增量升级到 v14 并创建 pdf_files 表', () => {
    db = openProductState(MEMORY_DB)
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 13)
    )

    expect(migrate(db)).toEqual([14])
    expect(M0014_CREATE_PDF_FILES.version).toBe(14)

    const cols = db
      .prepare(`SELECT name FROM pragma_table_info('pdf_files') ORDER BY cid`)
      .all() as { name: string }[]
    expect(cols.map((c) => c.name)).toEqual([
      'absolute_path',
      'root_id',
      'name',
      'modified_at',
      'size_bytes',
      'first_seen_at',
      'last_seen_at'
    ])
  })

  it('pdf-repository 在 product-state 迁移后的库上读写正常', () => {
    db = openProductState(MEMORY_DB)
    migrate(db)

    upsertMany(
      db,
      'workspace',
      [
        {
          name: 'report.pdf',
          absolutePath: 'C:/docs/report.pdf',
          modifiedAt: '2026-12-01T00:00:00Z',
          sizeBytes: 4096
        }
      ],
      '2026-12-10T00:00:00Z'
    )

    expect(findAll(db)).toEqual([
      {
        name: 'report.pdf',
        absolutePath: 'C:/docs/report.pdf',
        modifiedAt: '2026-12-01T00:00:00Z',
        sizeBytes: 4096,
        rootId: 'workspace',
        firstSeenAt: '2026-12-10T00:00:00Z',
        lastSeenAt: '2026-12-10T00:00:00Z'
      }
    ])
  })
})
