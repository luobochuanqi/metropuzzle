import { useMemo } from 'react'
import { polylineLength, project } from '../../lib/thread'
import { Thread } from './Thread'

interface Props {
  /** 经纬度点列（AdventureCard.outline 或 node.poi） */
  route: [number, number][]
  height?: number
  progress?: number
  animate?: 'none' | 'linear'
  /** 带纸边的框（卡片 hero 用），无边框时用于内嵌 */
  frame?: boolean
  className?: string
}

// 封面就是「这条线长什么样」：都市动线多为南北向细长条，任何放大都会把它裁成认不出的斜杠，
// 因此一律按整条线居中 fit，不做裁剪
/** 封面路线缩略：卡片不展示点位数与答案类型，用牛皮纸路线缩略代替实景照（screens S1 决策 2） */
export function RouteSketch({ route, height = 124, progress, animate, frame, className = '' }: Props) {
  // 固定 viewBox + 等比缩放：任何容器宽度下都不变形
  const w = 320
  const h = height
  const { pts, drawable } = useMemo(() => {
    const raw = project(route, w, h, 10, 'fit').pts
    return { pts: raw, drawable: polylineLength(raw) > 1 }
  }, [route, h])

  const first = pts[0]
  const last = pts[pts.length - 1]

  return (
    <div className={`u-sketch${frame ? ' u-sketch--frame' : ''} ${className}`} style={{ height }} aria-hidden="true">
      {pts.length >= 2 && drawable ? (
        <>
          <Thread pts={pts} size={{ w, h }} mode="progress" progress={progress ?? 1} animate={animate} color="var(--thread-color)" />
          <svg viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            {/* 起点墨点与终点印点：两个端点让折线读起来像一次行走，而不是一条随机的线 */}
            <circle cx={first[0]} cy={first[1]} r={4.5} fill="var(--ink)" />
            <circle
              cx={last[0]}
              cy={last[1]}
              r={4.5}
              fill="var(--thread-color)"
              stroke="var(--surface-raised)"
              strokeWidth="1.5"
            />
          </svg>
        </>
      ) : (
        <div className="u-micro" style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
          没有坐标数据
        </div>
      )}
    </div>
  )
}
