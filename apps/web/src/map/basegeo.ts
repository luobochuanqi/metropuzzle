// 真实底图矢量（构建期由 scripts/bake-basemap.mjs 从 OSM 烘焙，坐标已是 GCJ-02）。
// 运行时按活动范围选文件、懒加载并缓存；加载失败或超时就让 basemap 退回程序化制图。

import type { Bbox } from './geo'

export interface BaseGeo {
  attribution: string
  bbox: Bbox
  q: number
  major: number[][]
  minor: number[][]
  rivers: number[][]
  water: number[][]
  parks: number[][]
}

const AREAS: { name: string; bbox: Bbox }[] = [
  { name: 'shanghai', bbox: { west: 121.429, south: 31.183, east: 121.54, north: 31.266 } },
  { name: 'suzhou', bbox: { west: 120.579, south: 31.283, east: 120.669, north: 31.343 } },
]

const cache = new Map<string, BaseGeo>()
const pending = new Map<string, Promise<BaseGeo | null>>()

function areaFor(b: Bbox): string | undefined {
  const cx = (b.west + b.east) / 2
  const cy = (b.south + b.north) / 2
  return AREAS.find((a) => cx >= a.bbox.west && cx <= a.bbox.east && cy >= a.bbox.south && cy <= a.bbox.north)?.name
}

/** 预加载活动所在片区的底图；最多等 timeoutMs，超时不阻塞演出 */
export function loadBaseGeo(b: Bbox, timeoutMs = 1500): Promise<BaseGeo | null> {
  const name = areaFor(b)
  if (!name) return Promise.resolve(null)
  const hit = cache.get(name)
  if (hit) return Promise.resolve(hit)
  let p = pending.get(name)
  if (!p) {
    p = fetch(`/basemap/${name}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<BaseGeo>) : null))
      .then((g) => {
        if (g) cache.set(name, g)
        return g
      })
      .catch((e) => {
        console.warn('[map] 底图矢量加载失败，使用程序化制图', e)
        pending.delete(name)
        return null
      })
    pending.set(name, p)
  }
  return Promise.race([p, new Promise<null>((r) => window.setTimeout(() => r(null), timeoutMs))])
}

/** 已加载的底图（同步），供 canvas 绘制 */
export function cachedBaseGeo(b: Bbox): BaseGeo | undefined {
  const name = areaFor(b)
  return name ? cache.get(name) : undefined
}

/** 差分量化编码 → 坐标序列 */
export function decodeLine(enc: number[], q: number, out: [number, number][] = []): [number, number][] {
  out.length = 0
  let x = 0
  let y = 0
  for (let i = 0; i + 1 < enc.length; i += 2) {
    x += enc[i]
    y += enc[i + 1]
    out.push([x / q, y / q])
  }
  return out
}
