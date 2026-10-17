// 签约后的地图展开：把本活动区域的真实地图截下来做牛皮纸化，贴到 three.js 纸面上展开，
// 结束后淡入同视角、可交互的 CityMap。WebGL / three 不可用或截图失败时走 CSS 纸张展开。

import type { Map as MlMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Adventure, Session } from '../api/types'
import { CityMap } from './CityMap'
import type { MapLine, MapMarker } from './CityMap'
import { gcjToWgs } from './coord'
import { PLAY_PADDING, routeLines, routeMarkers } from './route'
import './unfold.css'

type Phase = 'capture' | 'paper' | 'css' | 'handoff'

/** 弱网下瓦片迟迟不齐：超时就不等截图，直接 CSS 展开 */
const CAPTURE_TIMEOUT_MS = 6000
const HANDOFF_MS = 900

/** 截图牛皮纸化：去饱和 → 映射到墨色与纸色之间 → 纸纹噪声、折痕、暗角 → 红线与站点印章 */
function paperize(map: MlMap, markers: MapMarker[], lines: MapLine[]): HTMLCanvasElement {
  const src = map.getCanvas()
  const w = src.width
  const h = src.height
  const k = w / Math.max(1, map.getContainer().clientWidth)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas 不可用')
  ctx.drawImage(src, 0, 0)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  // 没开 preserveDrawingBuffer 或上下文丢失时读到的是全透明
  if (d[((h >> 1) * w + (w >> 1)) * 4 + 3] === 0) throw new Error('地图截图为空')
  let seed = 7
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    const t = Math.min(1, Math.max(0, ((r * 0.3 + g * 0.59 + b * 0.11) / 255 - 0.5) / 0.5))
    seed = (seed * 16807) % 2147483647
    const n = (seed / 2147483647 - 0.5) * 16
    // 水面单独压成旧地图的灰青，否则去饱和后和道路糊在一起
    const water = b > r + 24 ? 1 : 0
    d[i] = 62 + (236 - 62) * t - water * 46 + n
    d[i + 1] = 48 + (220 - 48) * t - water * 28 + n
    d[i + 2] = 34 + (188 - 34) * t - water * 14 + n * 0.8
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)

  // 折痕与纸面着色器的折线对齐：竖向四等分、横向对半
  for (const [x0, y0, x1, y1] of [
    [w / 4, 0, w / 4, h],
    [w / 2, 0, w / 2, h],
    [(w * 3) / 4, 0, (w * 3) / 4, h],
    [0, h / 2, w, h / 2],
  ]) {
    const vertical = x0 === x1
    ctx.lineWidth = 1.4 * k
    ctx.strokeStyle = 'rgb(80 52 25 / .22)'
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
    ctx.strokeStyle = 'rgb(255 250 236 / .3)'
    ctx.beginPath()
    ctx.moveTo(x0 + (vertical ? 1.6 * k : 0), y0 + (vertical ? 0 : 1.6 * k))
    ctx.lineTo(x1 + (vertical ? 1.6 * k : 0), y1 + (vertical ? 0 : 1.6 * k))
    ctx.stroke()
  }
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) / 2)
  vg.addColorStop(0, 'rgb(92 60 28 / 0)')
  vg.addColorStop(1, 'rgb(92 60 28 / .42)')
  ctx.fillStyle = vg
  ctx.fillRect(0, 0, w, h)

  const px = ([lng, lat]: [number, number]) => {
    const p = map.project(gcjToWgs(lng, lat))
    return [p.x * k, p.y * k] as const
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [width, color] of [
    [7, 'rgb(243 231 206 / .75)'],
    [3.4, '#A02C22'],
  ] as const) {
    ctx.lineWidth = width * k
    ctx.strokeStyle = color
    for (const l of lines) {
      ctx.beginPath()
      l.coords.forEach((pt, i) => (i === 0 ? ctx.moveTo(...px(pt)) : ctx.lineTo(...px(pt))))
      ctx.stroke()
    }
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${12 * k}px "Noto Serif SC","Songti SC",serif`
  for (const m of markers) {
    const [x, y] = px([m.lng, m.lat])
    ctx.beginPath()
    ctx.arc(x, y, 11 * k, 0, Math.PI * 2)
    ctx.fillStyle = '#A02C22'
    ctx.fill()
    ctx.lineWidth = 1.6 * k
    ctx.strokeStyle = 'rgb(243 231 206 / .9)'
    ctx.stroke()
    ctx.fillStyle = '#F3E7CE'
    ctx.fillText(String(m.index ?? ''), x, y + 0.5 * k)
  }
  return c
}

export function Unfold({ adventure, session, onDone }: { adventure: Adventure; session: Session; onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>('capture')
  const [paper, setPaper] = useState<HTMLCanvasElement>()
  const [paperUrl, setPaperUrl] = useState<string>()
  const [seal, setSeal] = useState<{ x: number; y: number }>()
  const stage = useRef<HTMLDivElement>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  // 与游玩地图首屏完全相同的标记、路线与留白：交接后进入 /play 视角不跳
  const markers = useMemo(() => routeMarkers(adventure, { session, reveals: {} }), [adventure, session])
  const lines = useMemo(() => routeLines(adventure, new Set(session.solved_nodes)), [adventure, session])

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (phaseRef.current !== 'capture') return
      console.warn('地图截图超时，走 CSS 展开')
      setPhase('css')
    }, CAPTURE_TIMEOUT_MS)
    return () => window.clearTimeout(t)
  }, [])

  const onReady = (map: MlMap) => {
    const last = markers[markers.length - 1]
    if (last) {
      const p = map.project(gcjToWgs(last.lng, last.lat))
      setSeal({ x: p.x, y: p.y })
    }
    map.once('idle', () => {
      if (phaseRef.current !== 'capture') return
      try {
        setPaper(paperize(map, markers, lines))
      } catch (e) {
        console.warn('地图截图失败，走 CSS 展开', e)
        setPhase('css')
      }
    })
  }

  useEffect(() => {
    const host = stage.current
    if (!paper || !host) return
    let alive = true
    let dispose = () => {}
    const toCss = (why: string, e: unknown) => {
      console.warn(why, e)
      if (!alive) return
      setPaperUrl(paper.toDataURL('image/jpeg', 0.86))
      setPhase('css')
    }
    import('./paper').then(
      ({ runPaper }) => {
        if (!alive) return
        try {
          const r = runPaper(host, paper)
          dispose = r.dispose
          setPhase('paper')
          void r.done.then(() => alive && setPhase('handoff'))
        } catch (e) {
          toCss('WebGL 不可用，走 CSS 展开', e)
        }
      },
      (e: unknown) => toCss('three 加载失败，走 CSS 展开', e),
    )
    return () => {
      alive = false
      dispose()
    }
  }, [paper])

  useEffect(() => {
    if (phase !== 'handoff') return
    const t = window.setTimeout(() => doneRef.current(), HANDOFF_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  return (
    <div className="uf" data-phase={phase}>
      <div className="uf-map">
        <CityMap
          city={adventure.city}
          markers={markers}
          lines={lines}
          padding={PLAY_PADDING}
          preserve
          fitKey={session.id}
          onReady={onReady}
        />
      </div>
      <div className="uf-stage" ref={stage}>
        {phase === 'css' ? (
          <div
            className="uf-css"
            style={paperUrl ? { background: `url(${paperUrl}) center/cover` } : undefined}
            onAnimationEnd={(e) => e.target === e.currentTarget && setPhase('handoff')}
          />
        ) : null}
        {seal && (phase === 'paper' || phase === 'css') ? (
          <span className="uf-seal" style={{ left: seal.x, top: seal.y }} data-css={phase === 'css' || undefined}>
            终
          </span>
        ) : null}
      </div>
      <div className="uf-caption">
        <span>{phase === 'capture' ? '正在铺开你的探险地图…' : phase === 'handoff' ? '地图已就位，出发！' : adventure.title}</span>
        <button type="button" className="uf-skip" onClick={() => doneRef.current()}>
          跳过
        </button>
      </div>
    </div>
  )
}
