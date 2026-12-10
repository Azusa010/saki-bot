import { cn } from '@renderer/lib/utils'
import { Label } from '../ui/label'
import { THEME_OPTIONS, type AppearanceTabProps } from './types'

export function AppearanceTab({
  themePreference,
  themeSaving,
  onThemeChange
}: AppearanceTabProps): React.JSX.Element {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label>界面主题</Label>
        <div className="grid grid-cols-3 gap-2">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon
            const isActive = themePreference === option.value
            return (
              <button
                key={option.value}
                type="button"
                disabled={themeSaving}
                aria-pressed={isActive}
                onClick={() => void onThemeChange(option.value)}
                className={cn(
                  'flex cursor-pointer flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  isActive ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted'
                )}
              >
                <Icon
                  size={16}
                  className={isActive ? 'text-foreground' : 'text-muted-foreground'}
                />
                <span className="text-[13px] font-medium text-foreground">{option.label}</span>
                <span className="text-[11px] text-muted-foreground">{option.hint}</span>
              </button>
            )
          })}
        </div>
        <p className="m-0 text-[11px] leading-relaxed text-muted-foreground">
          深色主题会同时切换窗口底色与系统窗控钮配色。选择「跟随系统」后，操作系统切换明暗时界面立即跟随，无需重启。
        </p>
      </div>
    </div>
  )
}
