import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  openProductState,
  migrate,
  MEMORY_DB,
  type SqliteDatabase
} from '../../../src/main/product-state/database'
import { M0014_CREATE_PDF_FILES } from '../../../src/main/product-state/migrations/0014-create-pdf-files'

let memDb: SqliteDatabase | null = null
let fileDb: SqliteDatabase | null = null
let tmpDir: string | null = null

afterEach(() => {
  memDb?.close()
  memDb = null
  fileDb?.close()
  fileDb = null
  if (tmpDir) {
    rmSync(tmpDir, { recursive: true, force: true })
    tmpDir = null
  }
})

describe('product-state pdf_files schema', () => {
  it('内存库:WAL 请求被 SQLite 降级为 memory', () => {
    memDb = openProductState(MEMORY_DB)
    migrate(memDb)
    expect(memDb.pragma('journal_mode', { simple: true })).toBe('memory')
  })

  it('文件库:journal_mode 真的切到 wal', () => {
    tmpDir = mkdtempSync(join(tmpdir(), 'pa-db-'))
    fileDb = openProductState(join(tmpDir, 'product-state.db'))
    migrate(fileDb)
    expect(fileDb.pragma('journal_mode', { simple: true })).toBe('wal')
  })

  it('M0014 建出 pdf_files 的 7 列，列名与顺序钉死', () => {
    memDb = openProductState(MEMORY_DB)
    const applied = migrate(memDb)
    expect(applied).toContain(M0014_CREATE_PDF_FILES.version)
    const cols = memDb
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
})
