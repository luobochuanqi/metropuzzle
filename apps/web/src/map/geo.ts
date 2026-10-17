// 纸面坐标系统：经纬度统一走 Web Mercator（map-unfold-sequence §3.3）。
// 线性 lat/lng 会让红线与底图街道网错开 1-2px，在 3km 尺度上肉眼可见。

const D2R = Math.PI / 180
const EARTH_R = 6378137

/** 纸的短边基准：所有世界坐标以「纸高 1.1」为尺度 */
export const PAPER_H = 1.1

/**
 * 手机竖屏（375×812）下若强行用 1.6×1.1 的横纸，纸只占屏高不到三成。
 * 因此纸张比例跟随容器，只限制在 0.55-2.0 之间，纸形仍像一张摊开的地图。
 */
export function paperAspect(hostAspect: number): number {
  return Math.min(1.5, Math.max(0.55, hostAspect))
}

export interface Bbox {
  west: number
  south: number
  east: number
  north: number
}

export interface Projection {
  bbox: Bbox
  paperW: number
  paperH: number
  /** u 从左到右 0..1，v 从上到下 0..1 */
  toUnit(lng: number, lat: number): [number, number]
  /** 纸面局部坐标（原点在纸中心，x 右、y 上） */
  toPlane(lng: number, lat: number): [number, number]
  /** 整张纸宽对应的真实米数，用于比例尺 */
  widthMeters: number
}

export function mercatorY(lat: number): number {
  const s = Math.sin(lat * D2R)
  return 0.5 * Math.log((1 + s) / (1 - s))
}

/** 按 bbox 留 24% 余量后对齐纸张比例：只扩展多余的那个方向，保证不拉伸 */
export function makeProjection(raw: Bbox, hostAspect: number): Projection {
  const aspect = paperAspect(hostAspect)
  const x0 = raw.west * D2R
  const x1 = raw.east * D2R
  const y0 = mercatorY(raw.south)
  const y1 = mercatorY(raw.north)
  let w = Math.max(1e-6, (x1 - x0) * 1.24)
  let h = Math.max(1e-6, (y1 - y0) * 1.24)
  if (w / h < aspect) w = h * aspect
  else h = w / aspect
  const wx = (x0 + x1) / 2 - w / 2
  const wy = (y0 + y1) / 2 - h / 2

  const toUnit = (lng: number, lat: number): [number, number] => [
    (lng * D2R - wx) / w,
    1 - (mercatorY(lat) - wy) / h,
  ]

  return {
    bbox: {
      west: wx / D2R,
      east: (wx + w) / D2R,
      south: raw.south,
      north: raw.north,
    },
    paperW: PAPER_H * aspect,
    paperH: PAPER_H,
    toUnit,
    toPlane(lng, lat) {
      const [u, v] = toUnit(lng, lat)
      return [(u - 0.5) * PAPER_H * aspect, (0.5 - v) * PAPER_H]
    },
    widthMeters: w * EARTH_R * Math.cos(((raw.south + raw.north) / 2) * D2R),
  }
}

export function boundsOf(coords: [number, number][]): Bbox {
  let west = 180
  let east = -180
  let south = 90
  let north = -90
  for (const [lng, lat] of coords) {
    if (lng < west) west = lng
    if (lng > east) east = lng
    if (lat < south) south = lat
    if (lat > north) north = lat
  }
  // 单点或极小范围时给一个可用的最小视野（约 600m）
  if (east - west < 0.006) {
    west -= 0.003
    east += 0.003
  }
  if (north - south < 0.004) {
    south -= 0.002
    north += 0.002
  }
  return { west, south, east, north }
}

export function haversineMeters(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const dLat = (bLat - aLat) * D2R
  const dLng = (bLng - aLng) * D2R
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * D2R) * Math.cos(bLat * D2R) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** 供比例尺使用的整数刻度：在候选值里取最接近目标比例的那个 */
export function niceScaleMeters(widthMeters: number, targetRatio: number): number {
  const target = widthMeters * targetRatio
  const candidates = [50, 100, 200, 300, 500, 800, 1000, 2000, 3000, 5000]
  let best = candidates[0]
  for (const c of candidates) if (Math.abs(c - target) < Math.abs(best - target)) best = c
  return best
}
