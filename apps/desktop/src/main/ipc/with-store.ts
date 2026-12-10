import { getStore, type SqliteDatabase } from '../product-state/database'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'

export interface DbFailure {
  ok: false
  code: typeof RUNTIME_ERROR_CODE.DB_FAILED
  message: string
}

/** 将未预期的库访问异常统一转为 DB_FAILED 失败结果。 */
export function dbFailed(err: unknown): DbFailure {
  return {
    ok: false,
    code: RUNTIME_ERROR_CODE.DB_FAILED,
    message: err instanceof Error ? err.message : String(err)
  }
}

/** 在已打开的 product-state store 上同步执行回调，异常统一收口为 DB_FAILED。 */
export function withStore<T>(
  fn: (store: SqliteDatabase) => T,
  openStore: () => SqliteDatabase = getStore
): T | DbFailure {
  let store: SqliteDatabase
  try {
    store = openStore()
  } catch (err) {
    return dbFailed(err)
  }
  try {
    return fn(store)
  } catch (err) {
    return dbFailed(err)
  }
}

/** 在已打开的 product-state store 上异步执行回调，异常统一收口为 DB_FAILED。 */
export async function withStoreAsync<T>(
  fn: (store: SqliteDatabase) => Promise<T>,
  openStore: () => SqliteDatabase = getStore
): Promise<T | DbFailure> {
  let store: SqliteDatabase
  try {
    store = openStore()
  } catch (err) {
    return dbFailed(err)
  }
  try {
    return await fn(store)
  } catch (err) {
    return dbFailed(err)
  }
}
