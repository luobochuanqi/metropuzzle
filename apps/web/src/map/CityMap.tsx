import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps'
import { addProtocol, Map as MlMap, Marker, setWorkerUrl, type ErrorEvent, type LngLatBoundsLike, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Protocol } from 'pmtiles'
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { gcjToWgs } from './coord'
import './citymap.css'

// 构建期从 Protomaps 每日全球构建中裁出的城市切片（OSM 数据，ODbL），与站点同源提供，演示不依赖境外服务
const TILES: Record<string, string> = { 上海: '/map/shanghai.pmtiles', 苏州: '/map/suzhou.pmtiles' }

let protocolReady = false
function ensureProtocol() {
  if (protocolReady) return
  // 依赖预构建会打断 maplibre 用 import.meta.url 定位 worker 的方式，改由 Vite 单独打包 worker
  setWorkerUrl(workerUrl)
  addProtocol('pmtiles', new Protocol().tile)
  protocolReady = true
}

// 在 Protomaps light 上调色：更白的陆地、更亮的水面，与 App 的灰白卡片体系一致
const FLAVOR: Flavor = {
  ...namedFlavor('light'),
  background: '#F2F4F7',
  earth: '#F4F5F7',
  water: '#BFDBFE',
  park_a: '#DDF1DF',
  park_b: '#D4EDD7',
  wood_a: '#DDF1DF',
  wood_b: '#D4EDD7',
  buildings: '#E6E9EF',
  pedestrian: '#EEF0F4',
  major: '#FFFFFF',
  highway: '#FFE7B8',
  highway_casing_early: '#F3D08A',
  highway_casing_late: '#F3D08A',
  railway: '#C7CCD6',
  city_label: '#4B5563',
  subplace_label: '#6B7280',
  roads_label_major: '#6B7280',
  roads_label_minor: '#8A93A3',
}

function styleFor(city: string): StyleSpecification {
  const url = TILES[city] ?? TILES['上海']
  return {
    version: 8,
    glyphs: `${location.origin}/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${location.origin}/map/sprites/light`,
    sources: {
      protomaps: { type: 'vector', url: `pmtiles://${location.origin}${url}`, attribution: '© OpenStreetMap' },
    },
    // 只显示中文名：上游表达式会给中文名附一行英文，在手机屏上太挤
    layers: layers('protomaps', FLAVOR, { lang: 'zh' })
      .filter((l) => l.id !== 'roads_shields' && l.id !== 'roads_oneway')
      .map((l) =>
        l.type === 'symbol' && l.layout?.['text-field']
          ? { ...l, layout: { ...l.layout, 'text-field': ['coalesce', ['get', 'name:zh-Hans'], ['get', 'name:zh'], ['get', 'name']] } }
          : l,
      ) as StyleSpecification['layers'],
  }
}

export interface MapMarker {
  id: string
  /** GCJ-02 */
  lng: number
  lat: number
  /** 自定义标记内容；缺省为带序号的圆点 */
  render?: () => ReactNode
  label?: string
  /** 无可见名称时，仍为可交互地点提供读屏与键盘入口。 */
  ariaLabel?: string
  index?: number | string
  state?: 'done' | 'current' | 'locked' | 'poi'
  onClick?: () => void
}

export interface MapLine {
  id: string
  /** GCJ-02 [lng, lat][] */
  coords: [number, number][]
  color?: string
  width?: number
  dashed?: boolean
}

interface Props {
  city: string
  markers?: MapMarker[]
  lines?: MapLine[]
  /** 视野：缺省按标记与路线自动框选 */
  center?: [number, number]
  zoom?: number
  /** 框选内边距（像素），给浮层留空间 */
  padding?: { top: number; bottom: number; left: number; right: number }
  interactive?: boolean
  /** 需要 canvas 截图（纸面贴图、海报）时开启 */
  preserve?: boolean
  /** 给定时只在它变化时重新框选：标记随进度/定位刷新时不打断用户自己拖动的视野 */
  fitKey?: string | number
  className?: string
  style?: CSSProperties
  onReady?: (map: MlMap) => void
}

export function CityMap({ city, markers = [], lines = [], center, zoom, padding, interactive = true, preserve, fitKey, className = '', style, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MlMap | null>(null)
  const ready = useRef(false)
  const syncLines = useRef<() => void>(() => {})
  const markerRefs = useRef<{ m: Marker; root: Root }[]>([])
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  useEffect(() => {
    ensureProtocol()
    const map = new MlMap({
      container: host.current!,
      style: styleFor(city),
      center: center ? gcjToWgs(...center) : [121.4905, 31.2397],
      zoom: zoom ?? 14,
      interactive,
      attributionControl: { compact: true },
      canvasContextAttributes: { preserveDrawingBuffer: !!preserve, antialias: true },
      fadeDuration: 0,
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.touchZoomRotate.disableRotation()
    map.on('error', (e: ErrorEvent) => console.warn('地图加载异常', e.error?.message ?? e))
    map.on('load', () => {
      ready.current = true
      syncLines.current()
      onReadyRef.current?.(map)
    })
    mapRef.current = map
    return () => {
      markerRefs.current.forEach(({ root }) => queueMicrotask(() => root.unmount()))
      markerRefs.current = []
      ready.current = false
      map.remove()
      mapRef.current = null
    }
    // 城市切换才重建地图；其它入参走增量同步
  }, [city, interactive, preserve])

  // 路线：每条线一个 source + 白色描边 + 主色线
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const sync = () => {
      const style = map.getStyle()
      for (const l of style.layers) if (l.id.startsWith('mp-line-')) map.removeLayer(l.id)
      for (const id of Object.keys(style.sources)) if (id.startsWith('mp-line-')) map.removeSource(id)
      for (const line of lines) {
        const sid = `mp-line-${line.id}`
        map.addSource(sid, {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line.coords.map(([x, y]) => gcjToWgs(x, y)) } },
        })
        const w = line.width ?? 5
        map.addLayer({ id: `${sid}-casing`, type: 'line', source: sid, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': w + 3, 'line-opacity': line.dashed ? 0 : 0.95 } })
        map.addLayer({
          id: `${sid}-main`,
          type: 'line',
          source: sid,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': line.color ?? '#1677FF', 'line-width': w, ...(line.dashed ? { 'line-dasharray': [1.2, 1.6] } : {}) },
        })
      }
    }
    syncLines.current = sync
    if (ready.current) sync()
  }, [lines])

  // 标记：React 渲染进 DOM marker，保证自定义样式与点击
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markerRefs.current.forEach(({ m, root }) => {
      m.remove()
      queueMicrotask(() => root.unmount())
    })
    markerRefs.current = markers.map((mk) => {
      const el = document.createElement('div')
      el.className = 'cm-marker'
      if (mk.onClick) {
        el.style.cursor = 'pointer'
        el.setAttribute('role', 'button')
        el.setAttribute('aria-label', mk.ariaLabel ?? mk.label ?? '查看地点')
        el.tabIndex = 0
        el.addEventListener('click', (e) => {
          e.stopPropagation()
          mk.onClick?.()
        })
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            mk.onClick?.()
          }
        })
      }
      const root = createRoot(el)
      root.render(mk.render ? mk.render() : <Pin mk={mk} />)
      const m = new Marker({ element: el, anchor: mk.render ? 'center' : 'bottom' }).setLngLat(gcjToWgs(mk.lng, mk.lat)).addTo(map)
      return { m, root }
    })
  }, [markers])

  // 视野：显式中心优先，否则框住全部要素
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (center) {
      map.jumpTo({ center: gcjToWgs(...center), zoom: zoom ?? map.getZoom() })
      return
    }
    const pts = [...markers.map((m) => [m.lng, m.lat] as [number, number]), ...lines.flatMap((l) => l.coords)]
    if (pts.length === 0) return
    const w = pts.map(([x, y]) => gcjToWgs(x, y))
    const xs = w.map((p) => p[0])
    const ys = w.map((p) => p[1])
    const b: LngLatBoundsLike = [
      [Math.min(...xs), Math.min(...ys)],
      [Math.max(...xs), Math.max(...ys)],
    ]
    map.fitBounds(b, { padding: padding ?? 48, maxZoom: 16.5, duration: 0 })
  }, [center?.[0], center?.[1], zoom, fitKey ?? markers, fitKey ?? lines, padding?.top, padding?.bottom])

  return <div ref={host} className={`cm ${className}`} style={style} />
}

function Pin({ mk }: { mk: MapMarker }) {
  return (
    <div className={`cm-pin cm-pin--${mk.state ?? 'current'}`}>
      <span className="cm-pin__dot">
        <b>{mk.index ?? ''}</b>
      </span>
      {mk.label ? <span className="cm-pin__label">{mk.label}</span> : null}
    </div>
  )
}
