import type { BotView } from '../../../shared/ipc-contract'
import { BotDialog } from './BotDialog'
import { DiagnosticsDialog } from './DiagnosticsDialog'
import { IndexDialog } from './IndexDialog'

export interface AppDialogsProps {
  indexOpen: boolean
  onIndexOpenChange: (open: boolean) => void
  diagnosticsOpen: boolean
  onDiagnosticsOpenChange: (open: boolean) => void
  lastTaskId: string | null
  botDialogOpen: boolean
  onBotDialogOpenChange: (open: boolean) => void
  editingBot: BotView | null
  onBotSaved: (bot: BotView) => void
}

export function AppDialogs({
  indexOpen,
  onIndexOpenChange,
  diagnosticsOpen,
  onDiagnosticsOpenChange,
  lastTaskId,
  botDialogOpen,
  onBotDialogOpenChange,
  editingBot,
  onBotSaved
}: AppDialogsProps): React.JSX.Element {
  return (
    <>
      <IndexDialog open={indexOpen} onOpenChange={onIndexOpenChange} />
      <DiagnosticsDialog
        open={diagnosticsOpen}
        onOpenChange={onDiagnosticsOpenChange}
        taskId={lastTaskId}
      />
      <BotDialog
        open={botDialogOpen}
        onOpenChange={onBotDialogOpenChange}
        bot={editingBot}
        onSaved={onBotSaved}
      />
    </>
  )
}
