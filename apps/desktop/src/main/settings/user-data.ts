import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { App } from 'electron'

export function configureUserDataPath(app: Pick<App, 'getPath' | 'setPath'>): void {
  // 产品名可以变化，已有数据库、设置和浏览器会话仍从原目录读取。
  const userDataPath = join(app.getPath('appData'), 'PersonalAgent')
  mkdirSync(userDataPath, { recursive: true })
  app.setPath('userData', userDataPath)
}
