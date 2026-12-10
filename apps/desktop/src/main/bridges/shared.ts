import type { IpcErrorCode } from '../../shared/ipc-contract'
import type { SqliteDatabase } from '../product-state/database'
import { RUNTIME_ERROR_CODE } from '../runtime/error-code'

export interface IpcFailure {
  ok: false
  code: IpcErrorCode
  message: string
}

export function dbFailure(error: unknown): IpcFailure {
  return {
    ok: false,
    code: RUNTIME_ERROR_CODE.DB_FAILED,
    message: error instanceof Error ? error.message : String(error)
  }
}

export function withStore<T>(
  getStore: () => SqliteDatabase,
  fn: (store: SqliteDatabase) => T
): T | IpcFailure {
  let store: SqliteDatabase
  try {
    store = getStore()
  } catch (err) {
    return dbFailure(err)
  }
  try {
    return fn(store)
  } catch (err) {
    return dbFailure(err)
  }
}

export async function withStoreAsync<T>(
  getStore: () => SqliteDatabase,
  fn: (store: SqliteDatabase) => Promise<T>
): Promise<T | IpcFailure> {
  let store: SqliteDatabase
  try {
    store = getStore()
  } catch (err) {
    return dbFailure(err)
  }
  try {
    return await fn(store)
  } catch (err) {
    return dbFailure(err)
  }
}
