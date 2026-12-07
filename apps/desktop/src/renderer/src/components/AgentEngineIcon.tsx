import { Terminal } from 'lucide-react'
import type { AgentEngineId } from '../../../shared/agent-engines'
import sakiIcon from '../../../../resources/icon.png?url'

const iconDirectory = '../assets/agent-engines/'
const icons = import.meta.glob<string>('../assets/agent-engines/*.{svg,png,ico}', {
  eager: true,
  import: 'default',
  query: '?url'
})

export function AgentEngineIcon({ id }: { id: AgentEngineId }): React.JSX.Element {
  const monochrome = icons[`${iconDirectory}${id}.mono.svg`]
  const image =
    id === 'saki'
      ? sakiIcon
      : (icons[`${iconDirectory}${id}.svg`] ??
        icons[`${iconDirectory}${id}.png`] ??
        icons[`${iconDirectory}${id}.ico`])

  if (monochrome) {
    return (
      <span
        aria-hidden="true"
        data-engine-icon={id}
        className="inline-block size-4 shrink-0 bg-current [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]"
        style={{ maskImage: `url("${monochrome}")` }}
      />
    )
  }
  if (image) {
    return (
      <img alt="" src={image} data-engine-icon={id} className="size-4 shrink-0 object-contain" />
    )
  }
  return <Terminal aria-hidden="true" data-engine-icon="fallback" className="size-4 shrink-0" />
}
