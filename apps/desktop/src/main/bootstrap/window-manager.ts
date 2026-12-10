import { BrowserWindow, nativeTheme, shell } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import icon from '../../../resources/icon.png?asset'
import { IPC_PUSH_CHANNELS } from '../../shared/ipc-channels'
import type { AppearanceView } from '../../shared/ipc-contract'
import {
  THEME_ARGV_PREFIX,
  TITLE_BAR_OVERLAYS,
  WINDOW_BACKGROUNDS,
  type EffectiveTheme
} from '../../shared/theme'

const PRELOAD_PATH = join(__dirname, '../preload/index.js')
const RENDERER_HTML_PATH = join(__dirname, '../renderer/index.html')

export function broadcastToWindows<T>(channel: string, payload: T): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(channel, payload)
    }
  }
}

// 系统窗控钮与窗口底色跟着主题走：这两个是 OS 绘制的部分，CSS 管不到。
// 单个窗口失败只影响观感，不让它冒泡打断切换流程。
export function applyThemeToWindows(theme: EffectiveTheme): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.setBackgroundColor(WINDOW_BACKGROUNDS[theme])
      if (process.platform === 'win32') {
        win.setTitleBarOverlay({ ...TITLE_BAR_OVERLAYS[theme], height: 40 })
      }
    } catch (err) {
      console.warn('[main] 应用窗口主题失败:', err)
    }
  }
}

/** 应用并广播：窗口层（底色 + 窗控钮）与渲染层（class + token）必须同帧对齐。 */
export function applyAppearance(appearance: AppearanceView): void {
  // themeSource 只影响原生控件（对话框、滚动条、系统菜单）与 prefers-color-scheme；
  // 渲染层的配色由 .dark class 决定。两处取值同源，不会互相打脸。
  nativeTheme.themeSource = appearance.preference
  applyThemeToWindows(appearance.effective)
  broadcastToWindows(IPC_PUSH_CHANNELS.appearanceChanged, appearance)
}

export function createMainWindow(theme: EffectiveTheme): BrowserWindow {
  // 隐藏原生标题栏：窗口顶栏由渲染层自绘。
  // backgroundColor 与首帧主题同值：窗口先于 renderer 首帧显示，底色不同会白闪一下。
  // additionalArguments 把主题带进 preload（CSP 禁内联脚本，首帧没法从 HTML 注入）。
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth: 720,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    backgroundColor: WINDOW_BACKGROUNDS[theme],
    ...(process.platform === 'win32'
      ? { titleBarOverlay: { ...TITLE_BAR_OVERLAYS[theme], height: 40 } }
      : {}),
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: PRELOAD_PATH,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`${THEME_ARGV_PREFIX}${theme}`]
    }
  })

  mainWindow.on('ready-to-show', () => {
    console.log('[main] ready-to-show event fired, showing mainWindow')
    mainWindow.show()
    mainWindow.focus()
  })

  setTimeout(() => {
    if (!mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      console.warn('[main] ready-to-show fallback triggered: forcing mainWindow.show()')
      mainWindow.show()
      mainWindow.focus()
    }
  }, 3000)

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('[main] webContents did-finish-load')
  })

  mainWindow.webContents.on('did-fail-load', (_, errorCode, errorDescription, validatedURL) => {
    console.error('[main] webContents did-fail-load:', errorCode, errorDescription, validatedURL)
  })

  mainWindow.webContents.on('render-process-gone', (_, details) => {
    console.error('[main] render-process-gone:', details)
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(RENDERER_HTML_PATH)
  }

  return mainWindow
}
