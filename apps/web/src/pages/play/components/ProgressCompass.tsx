// <ProgressCompass> 进度罗盘（design-system §6.6）。
// 只有真实数据才显示：总点位、已完成、当前；缺数据就整块不渲染。

interface Props {
  total: number
  done: number
  current?: number
  mode?: 'full' | 'compact'
}

export function ProgressCompass({ total, done, current = done, mode = 'full' }: Props) {
  if (total <= 0) return null
  const size = mode === 'compact' ? 34 : 52
  const r = size / 2 - 3
  const c = 2 * Math.PI * r
  const progress = Math.min(1, Math.max(0, done / total))
  const label = done >= total ? '完' : String(Math.min(total, done + 1))

  return (
    <div
      className="play-compass"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-label={`已完成 ${done} 处，共 ${total} 处`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {/* 刻度环：每处一个刻度，一眼看出总数 */}
        <circle className="play-compass__ring" cx={size / 2} cy={size / 2} r={r} />
        {Array.from({ length: total }, (_, i) => {
          const a = (i / total) * Math.PI * 2 - Math.PI / 2
          const inner = r - 3
          const outer = r + 1.5
          const cx = size / 2
          const cy = size / 2
          return (
            <line
              key={i}
              className={i < done ? 'play-compass__tick play-compass__tick--done' : 'play-compass__tick'}
              x1={cx + Math.cos(a) * inner}
              y1={cy + Math.sin(a) * inner}
              x2={cx + Math.cos(a) * outer}
              y2={cy + Math.sin(a) * outer}
            />
          )
        })}
        {/* 红线沿圆周的进度弧，指针用 --ease-measure 就位 */}
        <circle
          className="play-compass__arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeDasharray={`${c * progress} ${c}`}
        />
      </svg>
      <span className="play-compass__num" data-current={current === done ? undefined : current}>
        {label}
      </span>
      <span className="play-compass__total">/{total}</span>
    </div>
  )
}
