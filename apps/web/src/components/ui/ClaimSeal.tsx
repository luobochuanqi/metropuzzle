import { useId, useMemo } from 'react'
import { project, sampleAlong, toPath, type Pt } from '../../lib/thread'

interface Props {
  /** 从真实路线生成印内纹（design-system §6.8）；没有路线时只有印面 */
  route?: [number, number][]
  size?: number
  label?: string
  /** 生成中：印章缓慢旋转，表示正在压制 */
  drafting?: boolean
  disabled?: boolean
  onClick?: () => void
}

/** 不规则圆：16 点半径微扰，像手工压出来的火漆（design-system §3.4） */
function blobPath(seed: string): string {
  const n = 16
  const pts: Pt[] = []
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 997
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const wobble = 1 + (((h >> i % 13) % 7) - 3) * 0.012
    const r = 46 * wobble
    pts.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r])
  }
  return `${toPath(pts)} Z`
}

export function ClaimSeal({ route, size = 96, label, drafting, disabled, onClick }: Props) {
  const gid = useId().replace(/:/g, '')
  const outline = useMemo(() => blobPath(gid), [gid])
  const inner = useMemo(() => {
    if (!route || route.length < 2) return ''
    const { pts } = project(route, 56, 40, 4)
    return toPath(sampleAlong(pts, 14))
  }, [route])

  return (
    <button
      type="button"
      className={`u-seal${drafting ? ' u-seal--draft' : ''}`}
      onClick={onClick}
      disabled={disabled || drafting}
      aria-label={label ?? '盖上印章'}
    >
      <span className="u-seal__inner" style={{ width: size, height: size, display: 'block' }}>
        <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <radialGradient id={`g${gid}`} cx="38%" cy="30%" r="78%">
              <stop offset="0%" stopColor="#B7362A" />
              <stop offset="52%" stopColor="var(--seal)" />
              <stop offset="100%" stopColor="var(--seal-deep)" />
            </radialGradient>
          </defs>
          <path d={outline} fill={`url(#g${gid})`} />
          <path
            d={outline}
            fill="none"
            stroke="var(--seal-hi)"
            strokeOpacity="0.5"
            strokeWidth="0.6"
            strokeDasharray="30 60"
          />
          <circle cx="50" cy="50" r="38" fill="none" stroke="var(--paper-on-seal)" strokeOpacity="0.5" strokeWidth="0.8" />
          {inner ? (
            <path d={inner} fill="none" stroke="var(--paper-on-seal)" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.85" />
          ) : null}
          <text
            x="50"
            y="78"
            textAnchor="middle"
            fill="var(--paper-on-seal)"
            fontSize="11"
            fontFamily="var(--font-display)"
            fontWeight="900"
            letterSpacing="1"
          >
            都市谜境
          </text>
        </svg>
      </span>
      {label ? (
        <span className="u-seal__label">
          <b>{label}</b>
        </span>
      ) : null}
    </button>
  )
}
