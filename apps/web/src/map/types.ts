import type { Projection } from './geo'

export type PointState = 'done' | 'current' | 'locked'

export interface MapPoint {
  id: string
  index: number
  lng: number
  lat: number
  name: string
  area?: string
  state: PointState
  /** 展开演出中的名称延迟规则用：false 时名称打码显示「未开启」 */
  revealed: boolean
}

export interface MapData {
  points: MapPoint[]
  /** 路线总处数（含尚未开启的），标签里的「共 N 处」用它 */
  total: number
  /** 已按路线顺序串好的折线 [lng,lat][]，可含多段；红线沿它绘制，绝不画两点直线 */
  path: [number, number][]
  appearTimes: number[]
}

export type MapMode = 'unfold' | 'navigating' | 'unfolded'

/** 无 WebGL / 底图失败 / chunk 超时时的降级实现，与 WebGL 实现同接口 */
export interface MapRenderer {
  readonly kind: 'webgl' | 'css3d'
  mount(host: HTMLElement, data: MapData, proj: Projection): Promise<void>
  /** 每帧一次：重绘并把点位投影到屏幕坐标（不 new、不 setState） */
  frame(time: number): void
  /** 演出中点位浮现的数量；名称的显隐由 DOM 层按同一时间轴决定 */
  setAppeared(count: number): void
  /** 点位状态变化（解锁 / 答对 / 队友改动）时推进，不重建几何 */
  setPoints(points: MapPoint[]): void
  /** S5 展开态 → S6 导航态的材质与红线样式切换 */
  setMode(mode: MapMode): void
  setUnfold(k: number): void
  setInk(k: number): void
  setCameraPhase(k: number): void
  setThread(k: number): void
  setSeal(k: number): void
  setDim(k: number): void
  setQuality(q: 'high' | 'low'): void
  setDrag(offsetPx: number): void
  /** 写回屏幕坐标（px，相对 host），返回是否在视野内 */
  project(i: number, out: { x: number; y: number }): boolean
  setInkTexture?(canvas: HTMLCanvasElement): void
  /** 容器宽高比变化（S5 满屏 ↔ S6 上半屏）：重算纸张几何与纹理 */
  setHostAspect?(hostAspect: number): void
  dispose(): void
}

export interface ProjectedHost {
  width: number
  height: number
}
