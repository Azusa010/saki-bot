import { useCallback } from 'react'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import type {
  AgentProfileView,
  BotView,
  ListConversationsResult,
  WorkspaceView
} from '../../../shared/ipc-contract'
import { queryKeys } from './query-keys'

export type ConversationCatalogData = Extract<ListConversationsResult, { ok: true }> | null

export function useConversationCatalog(): UseQueryResult<ConversationCatalogData> {
  return useQuery<ConversationCatalogData>({
    queryKey: queryKeys.conversations,
    queryFn: async () => {
      const result = await window.personalAgent.listConversations()
      return result.ok ? result : null
    }
  })
}

export function useBotsQuery(): UseQueryResult<BotView[]> {
  return useQuery<BotView[]>({
    queryKey: queryKeys.bots,
    queryFn: async () => {
      const result = await window.personalAgent.listBots()
      return result.ok ? result.bots : []
    }
  })
}

export function useAgentProfileQuery(): UseQueryResult<AgentProfileView | null> {
  return useQuery<AgentProfileView | null>({
    queryKey: queryKeys.agentProfile,
    queryFn: async () => {
      const result = await window.personalAgent.getAgentProfile()
      return result.ok ? result.profile : null
    }
  })
}

export function useWorkspaceQuery(): UseQueryResult<WorkspaceView | null> {
  return useQuery<WorkspaceView | null>({
    queryKey: queryKeys.workspace,
    queryFn: async () => {
      try {
        return await window.personalAgent.getWorkspace()
      } catch (err) {
        console.error('[renderer] 读工作区失败', err)
        return null
      }
    }
  })
}

export function useKnowledgeCountQuery(): UseQueryResult<number | null> {
  return useQuery<number | null>({
    queryKey: queryKeys.knowledgeCount,
    queryFn: async () => {
      try {
        const result = await window.personalAgent.knowledgeList()
        return result.ok ? result.documents.length : null
      } catch (err) {
        console.error('[renderer] 读索引数量失败', err)
        return null
      }
    }
  })
}

export interface AppQueryInvalidator {
  invalidateConversations: () => Promise<void>
  invalidateBots: () => Promise<void>
  invalidateAgentProfile: () => Promise<void>
  invalidateWorkspace: () => Promise<void>
  invalidateKnowledgeCount: () => Promise<void>
}

export function useAppQueryInvalidator(): AppQueryInvalidator {
  const queryClient = useQueryClient()

  const invalidateConversations = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.conversations }),
    [queryClient]
  )
  const invalidateBots = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.bots }),
    [queryClient]
  )
  const invalidateAgentProfile = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.agentProfile }),
    [queryClient]
  )
  const invalidateWorkspace = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.workspace }),
    [queryClient]
  )
  const invalidateKnowledgeCount = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.knowledgeCount }),
    [queryClient]
  )

  return {
    invalidateConversations,
    invalidateBots,
    invalidateAgentProfile,
    invalidateWorkspace,
    invalidateKnowledgeCount
  }
}

export interface AppShellQueriesResult {
  conversationCatalog: ConversationCatalogData | undefined
  bots: BotView[]
  agentProfile: AgentProfileView | null | undefined
  workspace: WorkspaceView | null
  indexedCount: number | null
  invalidator: AppQueryInvalidator
}

export function useAppShellQueries(): AppShellQueriesResult {
  const { data: conversationCatalog } = useConversationCatalog()
  const { data: bots = [] } = useBotsQuery()
  const { data: agentProfile } = useAgentProfileQuery()
  const { data: workspace = null } = useWorkspaceQuery()
  const { data: indexedCount = null } = useKnowledgeCountQuery()
  const invalidator = useAppQueryInvalidator()

  return {
    conversationCatalog,
    bots,
    agentProfile,
    workspace,
    indexedCount,
    invalidator
  }
}
