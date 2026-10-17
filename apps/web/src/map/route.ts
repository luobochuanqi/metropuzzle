import type { LngLatBoundsLike, Map as MlMap } from 'maplibre-gl'
import type { Adventure, PlayState, PublicNode } from '../api/types'
import type { MapLine, MapMarker } from './CityMap'
import { gcjToWgs } from './coord'

/** 游玩地图的浮层留白：顶部胶囊、右侧按钮组、底部任务卡。签约展开的交接地图用同一份，两屏视角才对得上 */
export const PLAY_PADDING = { top: 96, bottom: 220, left: 36, right: 72 }

/** 地图上的站点：带坐标的非终局节点，按 nodes 顺序编号（与答题页「第 n 站」同口径） */
export function stopsOf(a: Adventure): PublicNode[] {
  return a.nodes.filter((n) => n.kind !== 'final' && n.poi)
}

/** 沿路折线：每段一条线。传 solved 时已走段实线、待走段虚线；不传为详情页预览（整条实线） */
export function routeLines(a: Adventure, solved?: Set<string>): MapLine[] {
  const byId = new Map(a.nodes.map((n) => [n.id, n.poi]))
  return a.segments.flatMap((s, i) => {
    const ends = [byId.get(s.from), byId.get(s.to)].flatMap((p) => (p ? [[p.lng, p.lat] as [number, number]] : []))
    const coords = s.polyline?.length >= 2 ? s.polyline : ends
    if (coords.length < 2) return []
    const walked = !solved || (solved.has(s.from) && solved.has(s.to))
    return [{ id: `seg${i}`, coords, color: solved && walked ? '#12B76A' : '#1677FF', width: walked ? 5 : 4, dashed: !walked }]
  })
}

/** 站点标记：已解出给真名，当前站给代号，未解锁只给序号——名称只来自服务端已披露的字段 */
export function routeMarkers(a: Adventure, play?: Pick<PlayState, 'session' | 'reveals'>, onPick?: (n: PublicNode) => void): MapMarker[] {
  const solved = new Set(play?.session.solved_nodes ?? [])
  const unlocked = new Set(play?.session.unlocked_nodes ?? [])
  const stops = stopsOf(a)
  const current = play ? stops.find((n) => unlocked.has(n.id) && !solved.has(n.id)) : stops[0]
  const markers: MapMarker[] = stops.map((n, i) => {
    const state = solved.has(n.id) ? 'done' : n === current ? 'current' : 'locked'
    const label =
      state === 'done'
        ? (play?.reveals[n.id]?.poi_name ?? n.poi?.name)
        : state === 'current'
          ? play
            ? (n.poi?.name ?? `第 ${i + 1} 站`)
            : '起点'
          : undefined
    return { id: n.id, lng: n.poi!.lng, lat: n.poi!.lat, index: i + 1, state, label, onClick: onPick ? () => onPick(n) : undefined }
  })
  // 终局地点：路线必然通向它，不画标记会让最后一段线悬空；只标「终」，地名留到揭晓
  const fin = a.nodes.find((n) => n.kind === 'final' && n.poi)
  if (fin) {
    const ready = stops.every((n) => solved.has(n.id))
    markers.push({ id: fin.id, lng: fin.poi!.lng, lat: fin.poi!.lat, index: '终', state: ready ? 'current' : 'locked', label: ready ? '终局' : undefined, onClick: onPick ? () => onPick(fin) : undefined })
  }
  return markers
}

/** 与 CityMap 自动框选同算法：「全览」按钮复用 */
export function fitAll(map: MlMap, markers: MapMarker[], lines: MapLine[], padding = PLAY_PADDING, duration = 600) {
  const pts = [...markers.map((m) => [m.lng, m.lat] as [number, number]), ...lines.flatMap((l) => l.coords)]
  if (pts.length === 0) return
  const w = pts.map(([x, y]) => gcjToWgs(x, y))
  const xs = w.map((p) => p[0])
  const ys = w.map((p) => p[1])
  const b: LngLatBoundsLike = [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ]
  map.fitBounds(b, { padding, maxZoom: 16.5, duration })
}
