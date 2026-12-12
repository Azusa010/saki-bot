import type { Migration } from './0001-create-tasks'
import { M0001_CREATE_TASKS } from './0001-create-tasks'
import { M0002_CREATE_PLANS } from './0002-create-plans'
import { M0003_CREATE_EXECUTION_EVENTS } from './0003-create-execution-events'
import { M0004_CREATE_PERMISSIONS } from './0004-create-permissions'
import { M0005_WIDEN_TASK_STATUS } from './0005-widen-task-status-check'
import { M0006_CREATE_TOOL_EXECUTIONS } from './0006-create-tool-executions'
import { M0007_CREATE_REMINDERS } from './0007-create-reminders'
import { M0008_SCOPE_PERMISSION_UNIQUE_BY_TASK } from './0008-scope-permission-unique-by-task'
import { M0009_CREATE_CONVERSATIONS } from './0009-create-conversations'
import { M0010_CREATE_BOTS } from './0010-create-bots'
import { M0011_RENAME_DEFAULT_BOT } from './0011-rename-default-bot'
import { M0012_CONVERSATION_ENGINES } from './0012-conversation-engines'
import { M0013_EXPAND_CONVERSATION_ENGINES } from './0013-expand-conversation-engines'
import { M0014_ARCHIVE_CONVERSATIONS } from './0014-archive-conversations'
import { M0015_CREATE_PDF_FILES } from './0015-create-pdf-files'
import { M0016_ENSURE_CONVERSATIONS_ARCHIVED_AT } from './0016-ensure-conversations-archived-at'

export type { Migration }

export const MIGRATIONS: Migration[] = [
  M0001_CREATE_TASKS,
  M0002_CREATE_PLANS,
  M0003_CREATE_EXECUTION_EVENTS,
  M0004_CREATE_PERMISSIONS,
  M0005_WIDEN_TASK_STATUS,
  M0006_CREATE_TOOL_EXECUTIONS,
  M0007_CREATE_REMINDERS,
  M0008_SCOPE_PERMISSION_UNIQUE_BY_TASK,
  M0009_CREATE_CONVERSATIONS,
  M0010_CREATE_BOTS,
  M0011_RENAME_DEFAULT_BOT,
  M0012_CONVERSATION_ENGINES,
  M0013_EXPAND_CONVERSATION_ENGINES,
  M0014_ARCHIVE_CONVERSATIONS,
  M0015_CREATE_PDF_FILES,
  M0016_ENSURE_CONVERSATIONS_ARCHIVED_AT
]
