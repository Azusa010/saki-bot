import { ArrowLeft, Save } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Button } from './ui/button'
import { ErrorLogPanel } from './ErrorLogPanel'
import { ExternalAgentSettings } from './ExternalAgentSettings'
import { AppearanceTab } from './settings/AppearanceTab'
import { DataTabs } from './settings/DataTabs'
import { ModelTabs } from './settings/ModelTabs'
import { ProfileTab } from './settings/ProfileTab'
import { SidecarTab } from './settings/SidecarTab'
import { CLEAR_SECRET_ACTIONS, NAV_ITEMS } from './settings/types'
import { useSettingsForm, type UseSettingsFormResult } from './settings/use-settings-form'

function SettingsContent({
  form,
  onSaved
}: {
  form: UseSettingsFormResult
  onSaved: () => void
}): React.JSX.Element {
  const { activeTab, modelView, profileView, loadError } = form
  if (activeTab === 'appearance') {
    return (
      <AppearanceTab
        themePreference={form.themePreference}
        themeSaving={form.themeSaving}
        onThemeChange={form.handleThemeChange}
      />
    )
  }
  if (activeTab === 'logs') return <ErrorLogPanel />
  if (activeTab === 'engines') return <ExternalAgentSettings onSaved={onSaved} />
  if (loadError !== null) {
    return (
      <div className="flex h-full items-center justify-center text-[12px] text-destructive">
        读取设置失败：{loadError}
      </div>
    )
  }
  if (modelView === null || profileView === null) {
    return (
      <div className="flex h-full items-center justify-center text-[12px] text-muted-foreground">
        读取设置中…
      </div>
    )
  }
  if (activeTab === 'profile') {
    return (
      <ProfileTab
        values={form.values}
        onChange={form.onChange}
        workspaceView={form.workspaceView}
        workspaceError={form.workspaceError}
        onChooseWorkspace={form.handleChooseWorkspace}
      />
    )
  }
  if (activeTab === 'model' || activeTab === 'typesafe') {
    return (
      <ModelTabs
        tab={activeTab}
        values={form.values}
        onChange={form.onChange}
        modelView={modelView}
      />
    )
  }
  if (activeTab === 'sidecar') {
    return <SidecarTab values={form.values} onChange={form.onChange} modelView={modelView} />
  }
  return (
    <DataTabs tab={activeTab} values={form.values} onChange={form.onChange} modelView={modelView} />
  )
}

/**
 * 设置页：一级页面，左侧 260 固定导航，右侧单列宽 700 表单与底部保存栏。
 */
export function SettingsPage({
  onSaved,
  onBack
}: {
  onSaved: () => void
  onBack: () => void
}): React.JSX.Element {
  const form = useSettingsForm(onSaved)
  const { activeTab, selectTab, modelView, saving, message, failure } = form
  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab)

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-background">
      <div className="flex h-full w-full overflow-hidden">
        <aside className="flex w-[260px] shrink-0 select-none flex-col border-r border-border/50 bg-surface-low px-3 pb-3 pt-2">
          <div className="flex h-11 items-center gap-1.5 px-1">
            <button
              type="button"
              onClick={onBack}
              title="返回对话"
              aria-label="返回对话"
              className="grid size-8 place-items-center rounded-full m3-state text-muted-foreground hover:bg-surface-high hover:text-foreground"
            >
              <ArrowLeft size={16} />
            </button>
            <span className="text-[13.5px] font-semibold">设置</span>
          </div>

          <nav className="mt-1 flex flex-1 flex-col gap-4 overflow-y-auto">
            {(['助手', '数据', '连接'] as const).map((group) => (
              <div key={group} className="flex flex-col gap-[1px]">
                <span className="px-2 pb-1 font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground">
                  :: {group}
                </span>
                {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon
                  const isActive = activeTab === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={cn(
                        'flex h-9 w-full items-center gap-2.5 rounded-full m3-state px-3.5 text-left text-[13px]',
                        isActive
                          ? 'm3-pill-active bg-tonal font-medium text-tonal-foreground'
                          : 'text-foreground/80 hover:bg-surface-high/70 hover:text-foreground'
                      )}
                    >
                      <Icon
                        size={15}
                        className={isActive ? 'text-tonal-foreground' : 'text-muted-foreground'}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>

          <div className="mt-auto flex items-center justify-between border-t border-border px-2 pt-2 font-mono text-[10px] text-muted-foreground">
            <span>◈ 1.0.4 · 本地运行</span>
            <span>私有</span>
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col bg-background">
          <header className="flex h-14 shrink-0 items-center border-b border-border px-8">
            <div className="min-w-0">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-gold">
                :: SETTINGS / {activeTab.toUpperCase()}
              </div>
              <h2 className="m-0 truncate text-[14.5px] font-semibold tracking-[-0.01em]">
                {currentNav?.label ?? '设置'}
              </h2>
              <p className="m-0 mt-[1px] truncate text-[11.5px] text-muted-foreground">
                {currentNav?.description ?? ''}
              </p>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto px-8 py-5 text-[13px]">
            <div className="mx-auto w-full max-w-[700px]">
              <SettingsContent form={form} onSaved={onSaved} />
            </div>
          </div>

          <footer
            className={cn(
              'flex shrink-0 items-center gap-2 border-t border-border px-8 py-3',
              activeTab === 'engines' && 'hidden'
            )}
          >
            <div className="mr-auto min-w-0 text-[11.5px]">
              {failure !== null ? (
                <span className="text-destructive">{failure}</span>
              ) : message !== null ? (
                <span className="text-muted-foreground">{message}</span>
              ) : activeTab === 'appearance' ? (
                <span className="text-muted-foreground">外观修改即时生效，无需保存。</span>
              ) : null}
            </div>
            {modelView !== null &&
              CLEAR_SECRET_ACTIONS.filter((a) => a.tab === activeTab && a.isSet(modelView)).map(
                (action) => (
                  <Button
                    key={action.label}
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={saving}
                    onClick={() => form.clearSecret(action.patch)}
                  >
                    {action.label}
                  </Button>
                )
              )}
            {activeTab !== 'appearance' && (
              <Button type="button" size="sm" disabled={saving} onClick={form.handleSave}>
                <Save size={13} />
                {saving ? '保存中…' : '保存设置'}
              </Button>
            )}
          </footer>
        </main>
      </div>
    </section>
  )
}
