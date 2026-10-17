// <ExplorationMap>：全产品唯一承载「路线」的组件（design-system §6.1）。
// mode 决定相机与材质预设；展开演出是 mode='unfold' 的一次性时间轴。
//
// 硬约束（map-unfold-sequence §5.1 / §7.3）：
// - 单一 rAF 时间轴驱动一切；循环内零 new、零 setState
// - 循环里只做三件事：写 renderer uniform、写名称牌的 --px/--py、写 data-appeared
// - three 与 CSS3D 两个实现同接口，选择在 mount 前一次决定，选定后不切换
//
// 结构上分成「几何」（随 adventure 变）与「状态」（随 session 变）两条线：
// 渲染器只在几何变化时重建。这样 S5 展开结束切到 S6 导航态时地图**不重新挂载**，
// 兑现「你签下的地图一直在」（screens S5）；队友改进度也不会重画底图。
//
// three 按需 import（§3.2 第 3 条）：货架/契约屏不下载它，整个地图 chunk 懒加载。
// 跳过演出（§2.10）：任意带 data-mp-skip 的元素、Esc、双指下滑。

import { useEffect, useMemo, useRef, useState } from 'react'
import { paintInkLayer } from './basemap'
import { loadBaseGeo } from './basegeo'
import { boundsOf, makeProjection, niceScaleMeters } from './geo'
import { SKIP_TOTAL, UNFOLD_TOTAL, appearSchedule, sampleSkip, sampleStatic, sampleUnfold, state } from './timeline'
import type { MapData, MapPoint, MapRenderer } from './types'
import type { Adventure, Session } from '../api/types'
import type { CSSProperties } from 'react'
import './map.css'

export type MapMode = 'unfold' | 'navigating' | 'unfolded'

export interface ExplorationMapProps {
  adventure: Adventure
  mode: MapMode
  session?: Session
  /** 演出已看过；true 时不播 S5，直接终态 */
  played?: boolean
  /** 演出结束（或直接进入终态）时回调 */
  onSettled?: (skipped: boolean) => void
  onPointSelect?: (nodeId: string) => void
  /** 导航态的红线进度（0..1，已走里程占比）；终局态忽略它，永远画满 */
  progress?: number
  /** 强制走降级实现，用于验证 §6 路径 */
  force2d?: boolean
  className?: string
  style?: CSSProperties
}

/** 路线顺序：从开局节点沿解锁边遍历，得到真实动线（不是 nodes 数组顺序） */
function routeOrder(adventure: Adventure): string[] {
  const order: string[] = []
  const seen = new Set<string>()
  let cur = adventure.unlocks.find((u) => !u.from)?.to ?? adventure.nodes[0]?.id
  while (cur && !seen.has(cur)) {
    seen.add(cur)
    order.push(cur)
    cur = adventure.unlocks.find((u) => u.from === cur)?.to ?? ''
  }
  for (const n of adventure.nodes) if (!seen.has(n.id)) order.push(n.id)
  return order
}

/** segments 首尾相接就合并成一条折线 —— 红线绝不画两点直线（§4.4） */
function buildPath(adventure: Adventure, order: string[]): [number, number][] {
  const byId = new Map(adventure.nodes.map((n) => [n.id, n]))
  const byOrder: [number, number][] = []
  for (const id of order) {
    const p = byId.get(id)?.poi
    if (p) byOrder.push([p.lng, p.lat])
  }
  const out: [number, number][] = []
  for (const s of adventure.segments) {
    if (s.polyline && s.polyline.length >= 2) {
      for (const pt of s.polyline) {
        const last = out[out.length - 1]
        if (!last || last[0] !== pt[0] || last[1] !== pt[1]) out.push([pt[0], pt[1]])
      }
    } else {
      for (const id of [s.from, s.to]) {
        const p = byId.get(id)?.poi
        if (p) out.push([p.lng, p.lat])
      }
    }
  }
  return out.length >= 2 ? out : byOrder
}

interface Geometry {
  order: string[]
  byId: Map<Adventure['nodes'][number]['id'], Adventure['nodes'][number]>
  coords: [number, number][]
  path: [number, number][]
  appearTimes: number[]
}

function geometryOf(adventure: Adventure): Geometry {
  const order = routeOrder(adventure)
  const coords: [number, number][] = []
  for (const id of order) {
    const p = adventure.nodes.find((n) => n.id === id)?.poi
    if (p) coords.push([p.lng, p.lat])
  }
  return {
    order,
    byId: new Map(adventure.nodes.map((n) => [n.id, n])),
    coords,
    path: buildPath(adventure, order).filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat)),
    appearTimes: appearSchedule(order.length),
  }
}

/**
 * 点位的显示状态只依赖 session + mode，与几何无关。
 * 编号用的是**整条路线上的位置**而不是可见列表的下标：S6 里未开启的点根本不出现，
 * 但「第 5 处」必须还是第 5 处，否则玩家数不清自己走到哪了。
 */
function pointsOf(geom: Geometry, session: Session | undefined, mode: MapMode): MapPoint[] {
  const solved = new Set(session?.solved_nodes ?? [])
  const unlocked = new Set(session?.unlocked_nodes ?? [])
  const currentId = geom.order.find((id) => solved.has(id) === false && (unlocked.has(id) || mode === 'unfold'))

  const points: MapPoint[] = []
  geom.order.forEach((id, routeIndex) => {
    const node = geom.byId.get(id)
    if (!node?.poi) return
    if (node.kind === 'final' && mode !== 'unfolded') return
    const visible = mode === 'unfold' || mode === 'unfolded' || solved.has(id) || unlocked.has(id)
    if (!visible) return
    points.push({
      id,
      index: routeIndex,
      lng: node.poi.lng,
      lat: node.poi.lat,
      // 已解节点服务端才给 poi.name；未解时退回短标签，长 title（「第六笔：坐够一杯茶的时间」）
      // 印在地图牌上会挤成一团，而地图牌的作用只是让人认出「我在第几处」
      name: node.poi.name ?? (solved.has(id) ? node.title : `第 ${routeIndex + 1} 处`),
      area: node.poi.region,
      state: solved.has(id) ? 'done' : id === currentId ? 'current' : 'locked',
      // 名称延迟规则（§镜 5）：演出中前两处直接给真名，其余打码 + 「未开启」。
      // 只让前两处显示真名会把两张全尺寸牌挤在一条线的起点上；改为按 3 取模分组，
      // 每 3 处里露 2 处（1/2、4/5、7/8…），信息规则不变，而密集路线上排得开。
      revealed:
        (routeIndex % 3 !== 2 && routeIndex < 8) || solved.has(id) || unlocked.has(id),
    })
  })
  return points
}

/** 宿主容器的宽高比，决定纸张比例（geo.paperAspect 会夹到 0.55-1.5） */
function aspectOf(el: HTMLElement): number {
  return Math.max(0.4, el.clientWidth / Math.max(1, el.clientHeight))
}

const SKIP_SELECTOR = '[data-mp-skip]'
const IDLE_STOP_MS = 3000
const LABEL_SLOTS = 16

export function ExplorationMap({
  adventure,
  mode,
  session,
  played,
  progress,
  onSettled,
  onPointSelect,
  force2d,
  className,
  style,
}: ExplorationMapProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const labelRefs = useRef<(HTMLDivElement | null)[]>([])
  const hitRefs = useRef<(HTMLButtonElement | null)[]>([])
  const settledRef = useRef(false)
  const [mode2d, setMode2d] = useState(false)
  const [ready, setReady] = useState(false)

  const geom = useMemo(() => geometryOf(adventure), [adventure])
  const points = useMemo(() => pointsOf(geom, session, mode), [geom, session, mode])
  // 「共 N 处」只数 checkpoint：final 是隐藏终点，S9 才现身；终局态它已揭晓，就该算进去
  const total = useMemo(() => {
    const checkpoints = geom.order.filter((id) => geom.byId.get(id)?.kind !== 'final').length
    return mode === 'unfolded' ? checkpoints + 1 : checkpoints || geom.order.length
  }, [geom, mode])
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  // 演出与否在整个组件生命周期内固定：mode 会在演出结束后翻成导航态，但演出不重来
  const playsRef = useRef(mode === 'unfold' && !played && !reduced)
  const modeRef = useRef(mode)
  modeRef.current = mode
  const progressRef = useRef(progress ?? 0)
  progressRef.current = progress ?? (mode === 'unfolded' ? 1 : 0)
  const countRef = useRef(points.length)
  countRef.current = points.length
  const settleRef = useRef(onSettled)
  settleRef.current = onSettled
  const selectRef = useRef(onPointSelect)
  selectRef.current = onPointSelect
  const pointsRef = useRef(points)
  pointsRef.current = points

  const rendererRef = useRef<MapRenderer | null>(null)
  const needFrameRef = useRef(false)

  useEffect(() => {
    const root = rootRef.current
    const host = hostRef.current
    if (!root || !host || pointsRef.current.length === 0) return
    let disposed = false
    let raf = 0
    let renderer: MapRenderer | null = null
    const plays = playsRef.current

    const bbox = boundsOf(geom.coords)
    const proj = makeProjection(bbox, aspectOf(host))
    const scaleMeters = niceScaleMeters(proj.widthMeters, 0.26)
    const data: MapData = { points: pointsRef.current, total, path: geom.path, appearTimes: geom.appearTimes }
    const inkHeight = 2048
    const pos = { x: 0, y: 0 }
    let t0 = 0
    let pausedAt = 0
    let pausedTotal = 0
    let skipAt = 0
    let skipping = false
    let skipFrom = { ...state }
    let frames = 0
    let qualityChecked = false
    let lastInput = 0
    let needFrame = true

    // 名称牌的占位框，用来做避让；每帧复用，不在循环里 new（§7.3 第 6 条）
    const boxes = labelRefs.current.map(() => ({ x0: 0, y0: 0, x1: 0, y1: 0 }))
    const placed = labelRefs.current.map(() => false)

    const overlaps = (a: { x0: number; y0: number; x1: number; y1: number }, pad: number) => {
      for (let k = 0; k < boxes.length; k++) {
        if (!placed[k]) continue
        const b = boxes[k]
        if (a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad) return true
      }
      return false
    }

    const paintLabels = (appeared: number, all: boolean) => {
      const list = pointsRef.current
      const w = host.clientWidth
      const h = host.clientHeight
      // 先把本轮已放下的牌子清空，否则上一帧的占位会把自己挡住
      for (let k = 0; k < placed.length; k++) placed[k] = false
      for (let i = 0; i < list.length; i++) {
        const el = labelRefs.current[i]
        const hit = hitRefs.current[i]
        // 导航态按 screens S6 的规则来：已通过 = 暗红小点、当前 = 白环 + 脉冲、未开启 = 不出现。
        // 名称牌只在「演出态全部铺开」与「终局态全部揭示」时满配；导航态只给当前点位留一张牌，
        // 否则六个 131px 宽的牌子挤在 375px 的地图上必然互相压住。
        // allLabels = 终局态（全部揭示）；演出态 = 已浮现的全部；导航态 = 只给当前点位
        const shown =
          modeRef.current === 'unfolded'
            ? true
            : modeRef.current === 'navigating'
              ? list[i]?.state === 'current'
              : all || i < appeared
        if (el) {
          const v = shown ? '1' : '0'
          if (el.dataset.appeared !== v) el.dataset.appeared = v
        }
        if (!renderer?.project(i, pos)) continue
        if (hit) {
          hit.style.setProperty('--hit-x', `${pos.x.toFixed(1)}px`)
          hit.style.setProperty('--hit-y', `${pos.y.toFixed(1)}px`)
        }
        if (!el || !shown) continue

        // 贴边时把名称牌翻到另一侧，否则 42vw 宽的牌子会被视口裁掉
        const edgeX = pos.x < 130 ? 'left' : pos.x > w - 130 ? 'right' : 'center'
        if (el.dataset.edge !== edgeX) el.dataset.edge = edgeX

        // 选一个不被已放置牌遮挡的候选位：正上方 → 上方再抬 → 左下 → 右下 → 下方
        // 点位密集时（陆家嘴 7 处）不避让就会糊成一团，读不出自己在哪一处
        const bw = el.offsetWidth || 132
        const bh = el.offsetHeight || 62
        const anchorX = edgeX === 'left' ? pos.x : edgeX === 'right' ? pos.x - bw : pos.x - bw / 2
        const cands: [number, number][] = [
          [anchorX, pos.y - 12 - bh],
          [anchorX, pos.y - 34 - bh],
          [anchorX - bw - 10, pos.y - bh / 2],
          [anchorX + bw + 10, pos.y - bh / 2],
          [anchorX, pos.y + 14],
        ]
        const clampX = (v: number) => Math.min(w - bw - 4, Math.max(4, v))
        const clampY = (v: number) => Math.min(h - bh - 4, Math.max(4, v))
        let chosen: [number, number] | null = null
        for (const c of cands) {
          const x = clampX(c[0])
          const y = clampY(c[1])
          if (!overlaps({ x0: x, y0: y, x1: x + bw, y1: y + bh }, 6)) {
            chosen = [x, y]
            break
          }
        }
        if (!chosen) {
          // 候选位全被占：逐格向下错开一整个牌高，保证不叠在一起（密集路线的最后一根稻草）
          const x = clampX(cands[0][0])
          for (let step = 0; step < 6; step++) {
            const y = clampY(cands[0][1] + step * (bh + 6))
            if (!overlaps({ x0: x, y0: y, x1: x + bw, y1: y + bh }, 6)) {
              chosen = [x, y]
              break
            }
          }
          // 错开六格仍放不下：这一帧先不出牌，下一帧点位动了自己会找到位置
          if (!chosen) continue
        }
        placed[i] = true
        boxes[i] = { x0: chosen[0], y0: chosen[1], x1: chosen[0] + bw, y1: chosen[1] + bh }
        // 直接写最终的左上角，不再用 translate(-50%,-100%) 的锚点定位
        el.dataset.appeared = '1'
        el.style.setProperty('--px', `${chosen[0].toFixed(1)}px`)
        el.style.setProperty('--py', `${chosen[1].toFixed(1)}px`)
      }
    }

    const apply = (t: number) => {
      if (!renderer) return
      renderer.setUnfold(state.unfold)
      renderer.setInk(state.ink)
      renderer.setCameraPhase(state.camPhase)
      renderer.setThread(state.thread)
      renderer.setSeal(state.seal)
      renderer.setDim(state.dim)
      renderer.setAppeared(state.appeared)
      renderer.frame(t)
    }

    const loop = () => {
      raf = requestAnimationFrame(loop)
      if (!renderer || document.hidden) return
      const now = performance.now()
      const t = (now - t0 - pausedTotal) / 1000

      // §7.5：导航态静止 3s 后停掉主循环，有交互再恢复
      if (!plays && !needFrame && now - lastInput > IDLE_STOP_MS && now - t0 > IDLE_STOP_MS) return
      needFrame = false
      needFrameRef.current = false

      // 演出一旦开始就播到结束；结束后切导航态由同一循环继续驱动
      const unfolding = plays && modeRef.current === 'unfold'
      if (skipping) {
        const k = Math.min(1, (now - skipAt) / (SKIP_TOTAL * 1000))
        sampleSkip(skipFrom, k, countRef.current, state)
        if (k >= 1 && !settledRef.current) {
          skipping = false
          settledRef.current = true
          settleRef.current?.(true)
        }
      } else if (unfolding) {
        sampleUnfold(Math.min(t, UNFOLD_TOTAL), countRef.current, state)
        if (t >= UNFOLD_TOTAL && !settledRef.current) {
          settledRef.current = true
          settleRef.current?.(false)
        }
      } else {
        // 演出结束或本来就是导航态：全部点位在位，红线画到已走的位置；终点印只在终局点燃
        const final = modeRef.current === 'unfolded'
        sampleStatic(countRef.current, final, state)
        if (!final) state.thread = progressRef.current
      }

      apply(t)
      // 名称牌每 2 帧更新一次：30Hz 跟随肉眼无差，DOM 写入减半（§5.3）
      frames++
      if (frames === 1 || frames % 2 === 0) paintLabels(state.appeared, !unfolding)

      // 前 1.2s 采样：均值 < 40fps 就单向降档，不来回切、不弹提示（§5.2）
      if (!qualityChecked && now - t0 > 1200) {
        qualityChecked = true
        const avg = frames / ((now - t0) / 1000)
        if (avg < 40) {
          renderer.setQuality('low')
          console.warn(`[map] 自动降档：前 1.2s 平均 ${avg.toFixed(1)} fps`)
        }
      }
    }

    /** 同一实现内的重试路径：主方案不可用时换第二个实现，失败返回 false */
    const mount = async (): Promise<boolean> => {
      let impl: MapRenderer | null = null
      // 真实底图与 3D chunk 并行加载；底图超时就用程序化制图，不拖住演出
      const baseGeo = loadBaseGeo(proj.bbox)
      if (!force2d) {
        try {
          // 显式降级条件之一：3D chunk 1.2s 内没到就走 §6（§5.4）
          const [mod] = await Promise.race([
            Promise.all([import('./webgl')]),
            new Promise<never>((_, rej) => window.setTimeout(() => rej(new Error('three chunk timeout')), 1200)),
          ])
          if (mod.WebglRenderer.isSupported()) impl = new mod.WebglRenderer(bbox, aspectOf(host))
          else console.warn('[map] WebGL2 不可用，走 2D 方案')
        } catch (e) {
          // 降级不弹窗、不写「设备不支持」：叙事完整度一致，用户无从分辨（§5.4）
          console.warn('[map] 主渲染方案不可用，走 2D 方案', e)
        }
      }
      if (!impl) {
        const { Css3dRenderer } = await import('./css3d')
        impl = new Css3dRenderer(proj, proj.widthMeters, scaleMeters)
      }
      if (disposed) {
        impl.dispose()
        return false
      }
      await baseGeo
      await impl.mount(host, data, proj)
      if (disposed) {
        impl.dispose()
        return false
      }
      if (impl.kind === 'webgl') {
        try {
          // 底图绘制失败也是 §5.4 的显式降级触发条件之一
          impl.setInkTexture?.(paintInkLayer(proj, proj.widthMeters, scaleMeters, inkHeight).canvas)
        } catch (e) {
          console.warn('[map] 底图绘制失败，走 2D 方案', e)
          impl.dispose()
          return false
        }
      }
      renderer = impl
      rendererRef.current = impl
      renderer.setMode(mode)
      renderer.setAppeared(plays ? 0 : countRef.current)
      setMode2d(impl.kind === 'css3d')
      setReady(true)
      needFrame = true
      needFrameRef.current = true
      return true
    }

    const setup = async () => {
      const ok = await mount()
      if (disposed) return
      if (!ok) {
        const { Css3dRenderer } = await import('./css3d')
        const impl = new Css3dRenderer(proj, proj.widthMeters, scaleMeters)
        await impl.mount(host, data, proj)
        if (disposed) {
          impl.dispose()
          return
        }
        renderer = impl
        rendererRef.current = impl
        renderer.setMode(mode)
        renderer.setAppeared(plays ? 0 : countRef.current)
        setMode2d(true)
        setReady(true)
        needFrame = true
      }
      if (!plays && !settledRef.current) {
        sampleStatic(countRef.current, mode !== 'navigating', state)
        settledRef.current = true
        settleRef.current?.(false)
      }
    }

    const onVisibility = () => {
      if (document.hidden) pausedAt = performance.now()
      else if (pausedAt) {
        // 切回来继续，不追赶：否则用户会看见演出已跳到结尾（§5.1）
        pausedTotal += performance.now() - pausedAt
        pausedAt = 0
        needFrame = true
      }
    }
    const requestSkip = () => {
      if (skipping || !plays) return
      skipFrom = { ...state }
      skipAt = performance.now()
      skipping = true
      needFrame = true
    }
    const onPointer = (e: PointerEvent) => {
      lastInput = performance.now()
      needFrame = true
      const target = e.target
      if (target instanceof Element && target.closest(SKIP_SELECTOR)) requestSkip()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestSkip()
    }
    let touchStartY = 0
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) touchStartY = e.touches[0].clientY
    }
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && e.touches[0].clientY - touchStartY > 40) requestSkip()
    }

    root.addEventListener('pointerdown', onPointer)
    root.addEventListener('touchstart', onTouchStart, { passive: true })
    root.addEventListener('touchmove', onTouchMove, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('keydown', onKey)
    t0 = performance.now()
    raf = requestAnimationFrame(loop)
    void setup()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      root.removeEventListener('pointerdown', onPointer)
      root.removeEventListener('touchstart', onTouchStart)
      root.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('keydown', onKey)
      renderer?.dispose()
      rendererRef.current = null
    }
    // geometry 决定渲染器生命周期；session / mode 由下面两个轻量 effect 推过去
  }, [geom, force2d])

  // mode 翻转（S5 → S6）只改渲染参数，不重建渲染器；不播演出的地图直接给终态
  useEffect(() => {
    const r = rendererRef.current
    if (!r) return
    r.setMode(mode)
    setPoints(pointsRef.current)
  }, [mode])

  /** 把当前点位状态推给渲染器（不重建几何与纹理） */
  const setPoints = (list: MapPoint[]) => {
    const r = rendererRef.current
    if (!r) return
    r.setPoints(list)
    if (modeRef.current !== 'unfolded') r.setThread(modeRef.current === 'navigating' ? progressRef.current : 1)
    if (!playsRef.current) {
      sampleStatic(list.length, modeRef.current === 'unfolded', state)
      if (modeRef.current === 'navigating') state.thread = progressRef.current
      r.setUnfold(state.unfold)
      r.setInk(state.ink)
      r.setCameraPhase(state.camPhase)
      r.setThread(state.thread)
      r.setSeal(state.seal)
      r.setDim(state.dim)
      r.setAppeared(list.length)
    }
  }

  // session / progress 变化只推点位状态，不重建渲染器
  useEffect(() => {
    setPoints(points)
  }, [points, progress])

  // 容器形状变化（S5 满屏 ↔ S6 上半屏、横竖屏切换）：纸张比例要跟着改，
  // 否则点位按旧比例定位会整体偏移。改完立刻重画红线纹理（线宽依赖像素尺度）。
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const ro = new ResizeObserver(() => {
      rendererRef.current?.setHostAspect?.(aspectOf(host))
      needFrameRef.current = true
    })
    ro.observe(host)
    return () => ro.disconnect()
  }, [])

  return (
    <div
      ref={rootRef}
      className={`mp-map mp-map--${mode} ${className ?? ''}`}
      style={style}
      data-ready={ready ? '1' : '0'}
      data-renderer={mode2d ? 'css3d' : 'webgl'}
    >
      <div className="mp-map__stage" ref={hostRef} />
      {/* 中文绝不进 WebGL：名称牌是 DOM，逐帧只写 --px/--py（§4.3） */}
      <div className="mp-map__labels" aria-hidden="true">
        {points.slice(0, LABEL_SLOTS).map((p, i) => (
          <div
            key={p.id}
            ref={(el) => {
              labelRefs.current[i] = el
            }}
            className="mp-map-label"
            data-appeared="0"
            data-masked={!p.revealed && p.index >= 2 ? '1' : '0'}
            data-state={p.state}
            style={{ zIndex: p.index }}
          >
            <div className="mp-map-label__inner">
              <span className="mp-map-label__no">
                第 {p.index + 1} 处 / 共 {total} 处
              </span>
              <span className="mp-map-label__name">{p.revealed ? p.name : '未开启'}</span>
              {p.revealed ? <span className="mp-map-label__meta">{p.area ?? ''}</span> : null}
            </div>
          </div>
        ))}
      </div>
      {/* 命中测试走 DOM，不用 Raycaster：点击区天然 ≥44px，读屏也能读到（§4.5） */}
      <div className="mp-map__labels">
        {points.map((p, i) => (
          <button
            key={p.id}
            ref={(el) => {
              hitRefs.current[i] = el
            }}
            className="mp-map__hit"
            aria-label={`第 ${p.index + 1} 处 ${p.revealed ? p.name : '未开启'}`}
            onClick={() => selectRef.current?.(p.id)}
          />
        ))}
      </div>
      {/* 视觉层之下的语义清单：读屏与 SEO 读到完整点位与进度（design-system §6.1） */}
      <ul className="mp-sr">
        <li>共 {total} 处点位，当前显示 {points.length} 处</li>
        {points.map((p) => (
          <li key={p.id} aria-current={p.state === 'current' ? 'step' : undefined}>
            第 {p.index + 1} 处：{p.name}
            {p.area ? `，${p.area}` : ''}，{p.state === 'done' ? '已通过' : p.state === 'current' ? '当前' : '未开启'}
          </li>
        ))}
      </ul>
    </div>
  )
}
