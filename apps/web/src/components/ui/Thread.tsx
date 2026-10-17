import { useMemo } from 'react'
import { polylineLength, toPath, truncateByArc, type Pt } from '../../lib/thread'

type Mode = 'progress' | 'solid' | 'dashed'

interface Props {
  /** 已在局部坐标系里的折线点（经纬度请先用 lib/thread 的 project 投影） */
  pts: Pt[]
  /** 0..1，按弧长截断。缺省或 NaN 时不画线：进度必须有真实来源（design-system §6.10） */
  progress?: number
  mode?: Mode
  /** 画布尺寸，须与 pts 的投影坐标一致 */
  size: { w: number; h: number }
  strokeWidth?: number
  color?: string
  /** linear：沿弧长匀速画出，像真的在走；其余场合不要用（design-system §4.2） */
  animate?: 'none' | 'linear'
  /** 在每个折点画一个墨点 */
  nodes?: boolean
  className?: string
}

/** 所有「一条带弧长进度的线」的唯一实现：地图路线、进度、时间轴、印章纹都用它 */
export function Thread({
  pts,
  progress,
  mode = 'progress',
  size,
  strokeWidth = 1.6,
  color = 'var(--thread-color)',
  animate = 'none',
  nodes,
  className = '',
}: Props) {
  const usable = pts.length >= 2 && !Number.isNaN(progress as number)
  const full = useMemo(() => (usable ? toPath(pts) : ''), [pts, usable])
  const walked = useMemo(() => {
    if (!usable) return ''
    if (mode === 'solid' || animate === 'linear') return toPath(truncateByArc(pts, progress ?? 1))
    if (mode === 'dashed') return toPath(pts)
    return toPath(truncateByArc(pts, progress ?? 0))
  }, [pts, progress, mode, usable, animate])
  const len = useMemo(() => polylineLength(pts), [pts])
  const p = Math.max(0, Math.min(1, progress ?? 0))

  if (!usable) return null

  return (
    <svg
      className={className}
      viewBox={`0 0 ${size.w} ${size.h}`}
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
    >
      {mode !== 'solid' ? (
        <path
          d={full}
          fill="none"
          stroke={color}
          strokeOpacity="0.3"
          strokeWidth={strokeWidth}
          strokeDasharray="5 5"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      <path
        d={walked}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        style={
          animate === 'linear'
            ? ({
                '--u-len': `${len}`,
                '--u-off': `${len * (1 - p)}`,
                animation: 'u-draw var(--dur-5) linear forwards',
              } as React.CSSProperties)
            : undefined
        }
      />
      {nodes
        ? pts.map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={2.2}
              fill="var(--surface-raised)"
              stroke={color}
              strokeWidth={strokeWidth}
              vectorEffect="non-scaling-stroke"
            />
          ))
        : null}
    </svg>
  )
}
