import { app, BrowserWindow, nativeTheme } from 'electron'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { toAppearanceView } from '../shared/theme'
import { createAppContainer, type AppContainer } from './bootstrap/container'
import { createMainWindow } from './bootstrap/window-manager'
import { registerAllBridges } from './bridges'
import { startRuntime } from './runtime/runtime-host'
import { configureUserDataPath } from './settings/user-data'

configureUserDataPath(app)

let container: AppContainer | null = null
let isQuitting = false

app.whenReady().then(() => {
  // Set app user model id for windows
  // 与 electron-builder.yml 的 appId 一致：Windows 通知按 AUMID 匹配开始菜单快捷方式
  electronApp.setAppUserModelId('com.personalagent.app')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const appContainer = createAppContainer()
  container = appContainer
  registerAllBridges(appContainer)

  // 首帧主题：落盘偏好 + 系统偏好合成一次，窗口创建、窗控钮、preload 参数共用这一个值。
  const initialAppearance = toAppearanceView(
    appContainer.appearanceStore.load(),
    nativeTheme.shouldUseDarkColors
  )
  nativeTheme.themeSource = initialAppearance.preference

  createMainWindow(initialAppearance.effective)
  void startRuntime()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const current = toAppearanceView(
        appContainer.appearanceStore.load(),
        nativeTheme.shouldUseDarkColors
      )
      createMainWindow(current.effective)
    }
  })
})

app.on('before-quit', (event) => {
  if (isQuitting) return
  event.preventDefault()
  isQuitting = true
  if (container) {
    void container.dispose().finally(() => app.quit())
  } else {
    app.quit()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
