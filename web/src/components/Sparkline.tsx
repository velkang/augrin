import { sparkPath } from '../lib/chart'
import type { Tone } from '../lib/format'

const WIDTH = 96
const HEIGHT = 28

export function Sparkline({ values, tone }: { readonly values: readonly number[]; readonly tone: Tone }) {
  const d = sparkPath(values, WIDTH, HEIGHT)
  if (!d) return <span className="spark spark-empty" aria-hidden="true" />
  return (
    <svg className={`spark spark-${tone}`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
