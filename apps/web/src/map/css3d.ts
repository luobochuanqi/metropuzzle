// 降级方案：纯 CSS 3D + SVG（map-unfold-sequence §6）。
//
// 这不是「兜底代码」，是第二个正式实现：节拍顺序、总时长、红线线性推进、
// 名称延迟规则、DOM 无障碍结构全部与主方案一致，只有材质精度打折（§6.3）。
// 触发条件（§5.4）：WebGL2 不可用 / 底图绘制失败 / three chunk 加载超时 1.2s。

import { inkDataURL, paintInkLayer } from './basemap'
import type { Projection } from './geo'
import type { MapData, MapMode, MapPoint, MapRenderer } from './types'

const NS = 'http://www.w3.org/2000/svg'

export class Css3dRenderer implements MapRenderer {
  readonly kind = 'css3d' as const

  private host: HTMLElement | null = null
  private root: HTMLDivElement | null = null
  private paper: HTMLDivElement | null = null
  private threadPath: SVGPathElement | null = null
  private sealCircle: SVGCircleElement | null = null
  private data: MapData | null = null
  private proj: Projection
  private pathLen = 1
  private widthMeters: number
  private scaleMeters: number
  private mode: MapMode = 'unfold'

  constructor(proj: Projection, widthMeters: number, scaleMeters: number) {
    this.proj = proj
    this.widthMeters = widthMeters
    this.scaleMeters = scaleMeters
  }

  async mount(host: HTMLElement, data: MapData, proj: Projection): Promise<void> {
    this.host = host
    this.data = data
    this.proj = proj

    const root = document.createElement('div')
    root.className = 'mp-fallback'
    const paper = document.createElement('div')
    paper.className = 'mp-fallback__paper'
    // 底图只有 1024：降级路径本身就在低端机上跑，再大只是拖慢解码
    const ink = paintInkLayer(proj, this.widthMeters, this.scaleMeters, 1024)
    paper.style.backgroundImage = `url(${inkDataURL(ink.canvas)})`

    const shadow = document.createElement('div')
    shadow.className = 'mp-fallback__shadow'
    paper.appendChild(shadow)

    const svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('class', 'mp-fallback__threads')
    svg.setAttribute('viewBox', '0 0 100 100')
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.setAttribute('aria-hidden', 'true')

    if (data.path.length >= 2) {
      const d = data.path
        .map(([lng, lat], i) => {
          const [u, v] = proj.toUnit(lng, lat)
          return `${i === 0 ? 'M' : 'L'}${(u * 100).toFixed(3)},${(v * 100).toFixed(3)}`
        })
        .join(' ')
      const p = document.createElementNS(NS, 'path')
      p.setAttribute('d', d)
      p.setAttribute('class', 'mp-fallback__thread')
      p.setAttribute('fill', 'none')
      p.setAttribute('vector-effect', 'non-scaling-stroke')
      svg.appendChild(p)
      this.threadPath = p
      // getTotalLength 需要元素在文档里；先挂载再量
      this.pendingMeasure = () => {
        this.pathLen = Math.max(1, p.getTotalLength())
        p.setAttribute('stroke-dasharray', `${this.pathLen}`)
        p.setAttribute('stroke-dashoffset', `${this.pathLen}`)
      }
    }

    const seal = document.createElementNS(NS, 'circle')
    seal.setAttribute('class', 'mp-fallback__seal')
    seal.setAttribute('r', '0')
    seal.setAttribute('opacity', '0')
    if (data.points.length > 0) {
      const last = data.points[data.points.length - 1]
      const [u, v] = proj.toUnit(last.lng, last.lat)
      seal.setAttribute('cx', (u * 100).toFixed(3))
      seal.setAttribute('cy', (v * 100).toFixed(3))
    }
    svg.appendChild(seal)
    this.sealCircle = seal
    paper.appendChild(svg)

    root.appendChild(paper)
    host.appendChild(root)
    this.root = root
    this.paper = paper
    this.pendingMeasure?.()
  }

  private pendingMeasure: (() => void) | null = null

  frame() {
    // CSS 3D 与 SVG 由浏览器合成与过渡，这里没有逐帧工作
  }

  setUnfold(k: number) {
    if (!this.paper) return
    // 32° → 18° + scaleX .86 → 1，保留「被摊开」的动作，去掉卷曲
    this.paper.style.setProperty('--fold-tilt', `${32 - 14 * (1 - k)}deg`)
    this.paper.style.setProperty('--fold-scale', `${0.86 + 0.14 * (1 - k)}`)
    this.paper.style.setProperty('--fold-z', `${k * 40}px`)
    this.paper.style.setProperty('--fold-clip', `${k * 46}%`)
  }

  setInk(k: number) {
    this.paper?.style.setProperty('--ink-amount', `${k}`)
  }

  /** 降级态的点位显隐由 CSS class 控制，渲染器不需要知道 */
  setAppeared() {}

  setPoints(points: MapPoint[]) {
    if (this.data) this.data = { ...this.data, points }
  }

  setMode(mode: MapMode) {
    this.mode = mode
  }

  setCameraPhase() {
    // 降级态不做相机轨道（§6.2 有意省略）
  }

  setThread(k: number) {
    if (!this.threadPath) return
    const p = Math.min(1, Math.max(0, k))
    this.threadPath.setAttribute('stroke-dashoffset', `${this.pathLen * (1 - p)}`)
    this.threadPath.setAttribute('opacity', p > 0 ? '0.9' : '0')
    // 导航态：未走部分画虚线，语义与主方案的 uDash 一致
    this.threadPath.setAttribute('stroke-dasharray', this.mode === 'navigating' ? `${this.pathLen} ${this.pathLen}` : `${this.pathLen}`)
  }

  setSeal(k: number) {
    if (!this.sealCircle) return
    const e = Math.min(1, Math.max(0, k))
    this.sealCircle.setAttribute('r', `${(2.6 * (1 - (1 - e) ** 3)).toFixed(3)}`)
    this.sealCircle.setAttribute('opacity', `${(0.5 + 0.5 * e).toFixed(3)}`)
  }

  setDim(k: number) {
    this.root?.style.setProperty('--dim', `${1 - k}`)
  }

  setQuality() {
    // 降级态本身即最低档（§6.2）
  }

  setDrag() {}

  project(i: number, out: { x: number; y: number }): boolean {
    if (!this.host || !this.data || i >= this.data.points.length) return false
    const p = this.data.points[i]
    const [u, v] = this.proj.toUnit(p.lng, p.lat)
    out.x = u * this.host.clientWidth
    out.y = v * this.host.clientHeight
    return true
  }

  dispose() {
    this.root?.remove()
    this.root = null
    this.paper = null
    this.threadPath = null
    this.sealCircle = null
  }
}
