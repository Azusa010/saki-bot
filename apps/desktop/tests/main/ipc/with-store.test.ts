import { describe, it, expect } from 'vitest'
import {
  MEMORY_DB,
  migrate,
  openProductState,
  type SqliteDatabase
} from '../../../src/main/product-state/database'
import { RUNTIME_ERROR_CODE } from '../../../src/main/runtime/error-code'
import { dbFailed, withStore, withStoreAsync } from '../../../src/main/ipc/with-store'

describe('withStore / withStoreAsync', () => {
  it('openStore 正常且回调成功时直接透传返回值', () => {
    const db = openProductState(MEMORY_DB)
    migrate(db)
    try {
      const result = withStore(
        (store) => {
          const row = store.prepare('SELECT COUNT(*) AS count FROM bots').get() as { count: number }
          return { ok: true as const, count: row.count }
        },
        () => db
      )
      expect(result).toEqual({ ok: true, count: 3 })
    } finally {
      db.close()
    }
  })

  it('openStore 抛错时统一收口为 DB_FAILED', () => {
    const result = withStore(
      () => ({ ok: true as const }),
      (): SqliteDatabase => {
        throw new Error('store not opened')
      }
    )
    expect(result).toEqual({
      ok: false,
      code: RUNTIME_ERROR_CODE.DB_FAILED,
      message: 'store not opened'
    })
  })

  it('回调内部抛错时统一收口为 DB_FAILED', () => {
    const db = openProductState(MEMORY_DB)
    try {
      const result = withStore(
        () => {
          throw new Error('query exploded')
        },
        () => db
      )
      expect(result).toEqual(dbFailed(new Error('query exploded')))
    } finally {
      db.close()
    }
  })

  it('withStoreAsync 支持异步回调并在 reject 时转为 DB_FAILED', async () => {
    const db = openProductState(MEMORY_DB)
    try {
      const ok = await withStoreAsync(
        async () => ({ ok: true as const, value: 42 }),
        () => db
      )
      expect(ok).toEqual({ ok: true, value: 42 })

      const err = await withStoreAsync(
        async () => {
          throw 'async boom'
        },
        () => db
      )
      expect(err).toEqual({
        ok: false,
        code: RUNTIME_ERROR_CODE.DB_FAILED,
        message: 'async boom'
      })
    } finally {
      db.close()
    }
  })
})
