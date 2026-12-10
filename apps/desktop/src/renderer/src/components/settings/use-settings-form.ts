import { useCallback, useEffect, useState } from 'react'
import type {
  AgentProfileView,
  ModelSettingsView,
  SetAgentProfileInput,
  SetModelSettingsInput,
  SetModelSettingsResult,
  ThemePreference,
  WorkspaceView
} from '../../../../shared/ipc-contract'
import { PRODUCT_NAME } from '../../../../shared/product-name'
import type { SettingsFieldChange, SettingsFormValues, SettingsTab } from './types'

const INITIAL_VALUES: SettingsFormValues = {
  model: '',
  baseUrl: '',
  apiKey: '',
  apiProtocol: 'responses',
  contextWindow: '128000',
  typesafeModel: '',
  typesafeBaseUrl: '',
  typesafeApiKey: '',
  mineruApiUrl: '',
  mineruApiKey: '',
  bgeM3Path: '',
  bgeRerankerPath: '',
  proposerModel: '',
  reviewerModel: '',
  postgresHost: '',
  postgresPort: '',
  postgresUser: '',
  postgresPassword: '',
  postgresDatabase: '',
  vikingStoreRoot: '',
  tavilyApiKey: '',
  tavilyEndpoint: '',
  sidecarModel: '',
  sidecarBaseUrl: '',
  sidecarApiKey: '',
  sidecarJevModel: '',
  sidecarJevBaseUrl: '',
  sidecarJevApiKey: '',
  name: '',
  persona: '',
  reasoningSummary: false
}

const trimOrNull = (val: string): string | null => (val.trim() === '' ? null : val.trim())
const trimOrUndefined = (val: string): string | undefined =>
  val.trim() === '' ? undefined : val.trim()

const describeApplied = (applied: 'restarted' | 'on-next-restart'): string =>
  applied === 'restarted'
    ? '人设已更新；模型配置已保存且 runtime 已重启生效。'
    : '人设已更新；当前有任务正在运行，模型配置将在任务结束后生效。'

export interface UseSettingsFormResult {
  activeTab: SettingsTab
  selectTab: (tab: SettingsTab) => void
  workspaceView: WorkspaceView | null
  workspaceError: string | null
  modelView: ModelSettingsView | null
  profileView: AgentProfileView | null
  loadError: string | null
  themePreference: ThemePreference
  themeSaving: boolean
  values: SettingsFormValues
  onChange: SettingsFieldChange
  saving: boolean
  message: string | null
  failure: string | null
  handleThemeChange: (preference: ThemePreference) => Promise<void>
  handleChooseWorkspace: () => void
  handleSave: () => void
  clearSecret: (patch: SetModelSettingsInput) => void
}

export function useSettingsForm(onSaved: () => void): UseSettingsFormResult {
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile')
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [modelView, setModelView] = useState<ModelSettingsView | null>(null)
  const [profileView, setProfileView] = useState<AgentProfileView | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // 外观：偏好由主进程持久化，切换立即生效，不参与底部「保存设置」那条提交链。
  const [themePreference, setThemePreference] = useState<ThemePreference>('system')
  const [themeSaving, setThemeSaving] = useState(false)
  const [values, setValues] = useState<SettingsFormValues>(INITIAL_VALUES)

  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const applyLoaded = useCallback(
    (
      modelRes: Awaited<ReturnType<typeof window.personalAgent.getModelSettings>>,
      profileRes: Awaited<ReturnType<typeof window.personalAgent.getAgentProfile>>
    ): void => {
      setValues((prev) => {
        const next = { ...prev }
        if (modelRes.ok) {
          const s = modelRes.settings
          next.model = s.model ?? ''
          next.baseUrl = s.baseUrl ?? ''
          next.apiKey = ''
          next.apiProtocol = s.apiProtocol ?? 'responses'
          next.contextWindow = s.contextWindow ? String(s.contextWindow) : '128000'
          next.typesafeModel = s.typesafeModel ?? ''
          next.typesafeBaseUrl = s.typesafeBaseUrl ?? ''
          next.typesafeApiKey = ''
          next.mineruApiUrl = s.mineruApiUrl ?? ''
          next.mineruApiKey = ''
          next.bgeM3Path = s.bgeM3Path ?? ''
          next.bgeRerankerPath = s.bgeRerankerPath ?? ''
          next.proposerModel = s.proposerModel ?? ''
          next.reviewerModel = s.reviewerModel ?? ''
          next.postgresHost = s.postgresHost ?? ''
          next.postgresPort = s.postgresPort ? String(s.postgresPort) : ''
          next.postgresUser = s.postgresUser ?? ''
          next.postgresPassword = ''
          next.postgresDatabase = s.postgresDatabase ?? ''
          next.vikingStoreRoot = s.vikingStoreRoot ?? ''
          next.tavilyApiKey = ''
          next.tavilyEndpoint = s.tavilyEndpoint ?? ''
          next.sidecarModel = s.sidecarModel ?? ''
          next.sidecarBaseUrl = s.sidecarBaseUrl ?? ''
          next.sidecarApiKey = ''
          next.sidecarJevModel = s.sidecarJevModel ?? ''
          next.sidecarJevBaseUrl = s.sidecarJevBaseUrl ?? ''
          next.sidecarJevApiKey = ''
        }
        if (profileRes.ok) {
          next.name = profileRes.profile.name
          next.persona = profileRes.profile.persona
          next.reasoningSummary = profileRes.profile.reasoningSummary
        }
        return next
      })

      if (modelRes.ok) setModelView(modelRes.settings)
      else setLoadError(`[${modelRes.code}] ${modelRes.message}`)

      if (profileRes.ok) setProfileView(profileRes.profile)
      else setLoadError(`[${profileRes.code}] ${profileRes.message}`)
    },
    []
  )

  const reload = useCallback(async (): Promise<void> => {
    try {
      const [modelRes, profileRes] = await Promise.all([
        window.personalAgent.getModelSettings(),
        window.personalAgent.getAgentProfile()
      ])
      applyLoaded(modelRes, profileRes)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    }
  }, [applyLoaded])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      window.personalAgent.getModelSettings(),
      window.personalAgent.getAgentProfile()
    ])
      .then(([modelRes, profileRes]) => {
        if (!cancelled) applyLoaded(modelRes, profileRes)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [applyLoaded])

  useEffect(() => {
    void window.personalAgent
      .getWorkspace()
      .then(setWorkspaceView)
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    void window.personalAgent
      .getAppearance()
      .then((result) => {
        if (cancelled) return
        if (result.ok) setThemePreference(result.appearance.preference)
        else setFailure(`[${result.code}] ${result.message}`)
      })
      .catch((err) => {
        if (!cancelled)
          setFailure(`读取外观设置失败：${err instanceof Error ? err.message : String(err)}`)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const onChange: SettingsFieldChange = useCallback((key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }))
  }, [])

  const selectTab = useCallback((tab: SettingsTab): void => {
    setActiveTab(tab)
    setFailure(null)
  }, [])

  /** 主题是「点了就生效」的即时开关：失败必须把选中态退回去，否则面板会撒谎。 */
  const handleThemeChange = useCallback(
    async (preference: ThemePreference): Promise<void> => {
      if (preference === themePreference || themeSaving) return
      const previous = themePreference
      setThemePreference(preference)
      setThemeSaving(true)
      setFailure(null)
      setMessage(null)
      try {
        const result = await window.personalAgent.setAppearance({ preference })
        if (!result.ok) {
          setThemePreference(previous)
          setFailure(`[${result.code}] ${result.message}`)
          return
        }
        setThemePreference(result.appearance.preference)
        setMessage('外观已更新，立即生效。')
      } catch (err) {
        setThemePreference(previous)
        setFailure(`外观保存失败：${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setThemeSaving(false)
      }
    },
    [themePreference, themeSaving]
  )

  const handleChooseWorkspace = useCallback((): void => {
    void window.personalAgent.chooseWorkspace().then((r) => {
      if (r.ok) {
        setWorkspaceError(null)
        void window.personalAgent.getWorkspace().then(setWorkspaceView)
      } else {
        setWorkspaceError(r.message)
      }
    })
  }, [])

  const submit = useCallback(
    async (
      modelInput: SetModelSettingsInput,
      profileInput: SetAgentProfileInput
    ): Promise<void> => {
      setSaving(true)
      setFailure(null)
      setMessage(null)

      try {
        // 1. 保存人设（立即可用）
        const profileRes = await window.personalAgent.setAgentProfile(profileInput)
        if (!profileRes.ok) {
          setFailure(`[${profileRes.code}] ${profileRes.message}`)
          setSaving(false)
          return
        }

        // 2. 保存模型配置
        const modelRes: SetModelSettingsResult =
          await window.personalAgent.setModelSettings(modelInput)
        if (!modelRes.ok) {
          setFailure(`[${modelRes.code}] ${modelRes.message}`)
          setSaving(false)
          return
        }

        setMessage(describeApplied(modelRes.applied))
        onSaved()
        await reload()
      } catch (err) {
        setFailure(`保存失败：${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setSaving(false)
      }
    },
    [onSaved, reload]
  )

  const buildProfileInput = useCallback(
    (): SetAgentProfileInput => ({
      name: values.name.trim() || PRODUCT_NAME,
      persona: values.persona.trim(),
      reasoningSummary: values.reasoningSummary
    }),
    [values.name, values.persona, values.reasoningSummary]
  )

  const handleSave = useCallback((): void => {
    const parsedWindow = parseInt(values.contextWindow.trim(), 10)
    const validWindow = Number.isInteger(parsedWindow) && parsedWindow > 0 ? parsedWindow : 128000
    const parsedPgPort = parseInt(values.postgresPort.trim(), 10)
    const validPgPort = Number.isInteger(parsedPgPort) && parsedPgPort > 0 ? parsedPgPort : null

    void submit(
      {
        model: trimOrNull(values.model),
        baseUrl: trimOrNull(values.baseUrl),
        apiKey: trimOrUndefined(values.apiKey),
        apiProtocol: values.apiProtocol,
        contextWindow: validWindow,
        typesafeModel: trimOrNull(values.typesafeModel),
        typesafeBaseUrl: trimOrNull(values.typesafeBaseUrl),
        typesafeApiKey: trimOrUndefined(values.typesafeApiKey),
        mineruApiUrl: trimOrNull(values.mineruApiUrl),
        mineruApiKey: trimOrUndefined(values.mineruApiKey),
        bgeM3Path: trimOrNull(values.bgeM3Path),
        bgeRerankerPath: trimOrNull(values.bgeRerankerPath),
        proposerModel: trimOrNull(values.proposerModel),
        reviewerModel: trimOrNull(values.reviewerModel),
        postgresHost: trimOrNull(values.postgresHost),
        postgresPort: validPgPort,
        postgresUser: trimOrNull(values.postgresUser),
        postgresPassword: trimOrUndefined(values.postgresPassword),
        postgresDatabase: trimOrNull(values.postgresDatabase),
        vikingStoreRoot: trimOrNull(values.vikingStoreRoot),
        tavilyApiKey: trimOrUndefined(values.tavilyApiKey),
        tavilyEndpoint: trimOrNull(values.tavilyEndpoint),
        sidecarModel: trimOrNull(values.sidecarModel),
        sidecarBaseUrl: trimOrNull(values.sidecarBaseUrl),
        sidecarApiKey: trimOrUndefined(values.sidecarApiKey),
        sidecarJevModel: trimOrNull(values.sidecarJevModel),
        sidecarJevBaseUrl: trimOrNull(values.sidecarJevBaseUrl),
        sidecarJevApiKey: trimOrUndefined(values.sidecarJevApiKey)
      },
      buildProfileInput()
    )
  }, [buildProfileInput, submit, values])

  const clearSecret = useCallback(
    (patch: SetModelSettingsInput): void => {
      void submit(patch, buildProfileInput())
    },
    [buildProfileInput, submit]
  )

  return {
    activeTab,
    selectTab,
    workspaceView,
    workspaceError,
    modelView,
    profileView,
    loadError,
    themePreference,
    themeSaving,
    values,
    onChange,
    saving,
    message,
    failure,
    handleThemeChange,
    handleChooseWorkspace,
    handleSave,
    clearSecret
  }
}
