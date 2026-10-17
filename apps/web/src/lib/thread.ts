// 红线是唯一的签名元素（design-philosophy §1.2），因此它也只有一个几何实现：
// 经纬度→局部坐标的投影、折线长度、弧长截断，全部在这里，其余组件只消费结果。

export type Pt = [number, number]

export interface Projected {
  /** 局部坐标系中的折线点（0..w, 0..h） */
  pts: Pt[]
  width: number
  height: number
}

/** 一套经纬度→局部坐标的变换：一次定标，可反复套用到任意点列（多条足迹要共用同一张底图） */
export interface Frame {
  apply(lngLat: Pt[]): Pt[]
}

/** 以 ref 的包围盒定标（纬向按经度比例修正，都市尺度下的墨卡托近似）。
 *  cover 用于封面这类「地图局部」，fit 用于必须看全整条线的场合。 */
export function frameOf(ref: Pt[], width: number, height: number, pad = 0, mode: 'fit' | 'cover' = 'fit'): Frame {
  if (ref.length === 0) return { apply: () => [] }
  const xs = ref.map((p) => p[0])
  const ys = ref.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const kx = Math.cos((((minY + maxY) / 2) * Math.PI) / 180) || 1
  const spanX = Math.max((maxX - minX) * kx, 1e-9)
  const spanY = Math.max(maxY - minY, 1e-9)
  const innerW = Math.max(width - pad * 2, 1)
  const innerH = Math.max(height - pad * 2, 1)
  const scale = mode === 'cover' ? Math.max(innerW / spanX, innerH / spanY) : Math.min(innerW / spanX, innerH / spanY)
  const offX = pad + (innerW - spanX * scale) / 2
  const offY = pad + (innerH - spanY * scale) / 2
  return {
    apply: (lngLat) =>
      lngLat.map<Pt>(([lng, lat]) => [
        offX + (lng - minX) * kx * scale,
        // 纬度向上为北，屏幕向下为正
        height - (offY + (lat - minY) * scale),
      ]),
  }
}

/** 单条点列的等价写法：定标与投影一次完成 */
export function project(lngLat: Pt[], width: number, height: number, pad = 0, mode: 'fit' | 'cover' = 'fit'): Projected {
  return { pts: frameOf(lngLat, width, height, pad, mode).apply(lngLat), width, height }
}
export function toPath(pts: Pt[]): string {
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
}

export function polylineLength(pts: Pt[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return len
}

/** 按弧长截断：progress=0.5 时返回恰好走完一半的那条折线 */
export function truncateByArc(pts: Pt[], progress: number): Pt[] {
  if (pts.length < 2) return pts
  const p = Math.max(0, Math.min(1, progress))
  if (p >= 1) return pts
  const total = polylineLength(pts)
  const target = total * p
  const out: Pt[] = [pts[0]]
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (acc + seg >= target) {
      const t = seg === 0 ? 0 : (target - acc) / seg
      out.push([
        pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
        pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
      ])
      break
    }
    acc += seg
    out.push(pts[i])
  }
  return out
}

/** 折线上等距采样 n 个点，用于印章里的路线纹（不要求经过顶点，只要形状对） */
export function sampleAlong(pts: Pt[], n: number): Pt[] {
  if (pts.length < 2 || n < 2) return pts.slice(0, n)
  const total = polylineLength(pts)
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    const target = (total * i) / (n - 1)
    let acc = 0
    let placed = false
    for (let j = 1; j < pts.length; j++) {
      const seg = Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1])
      if (acc + seg >= target) {
        const t = seg === 0 ? 0 : (target - acc) / seg
        out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * t, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * t])
        placed = true
        break
      }
      acc += seg
    }
    if (!placed) out.push(pts[pts.length - 1])
  }
  return out
}
