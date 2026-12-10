import { nativeTheme } from 'electron'
import { IPC_PUSH_CHANNELS } from '../../shared/ipc-channels'
import type { AppContainer } from '../bootstrap/container'
import { broadcastToWindows } from '../bootstrap/window-manager'
import { onAgentStream } from '../runtime/stream-fanout'
import { applySystemAppearance } from '../theme/theme-ipc'
import { registerBotBridge } from './bot-bridge'
import { registerConversationBridge } from './conversation-bridge'
import { registerKnowledgeBridge } from './knowledge-bridge'
import { registerPermissionBridge } from './permission-bridge'
import { registerSettingsBridge } from './settings-bridge'
import { registerSystemBridge } from './system-bridge'

export function registerAllBridges(container: AppContainer): void {
  registerConversationBridge(container)
  registerBotBridge(container)
  registerKnowledgeBridge(container)
  registerPermissionBridge(container)
  registerSettingsBridge(container)
  registerSystemBridge(container)

  // 系统主题变化：只有 preference=system 时才跟随；手动模式不动。
  nativeTheme.on('updated', () => applySystemAppearance(container.themeDeps))
  onAgentStream((notice) => broadcastToWindows(IPC_PUSH_CHANNELS.agentStream, notice))
}
