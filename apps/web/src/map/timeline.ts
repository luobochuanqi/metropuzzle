// 单一时间轴（map-unfold-sequence §5.1）。所有视觉——shader uniform、相机、CSS 变量、
// 名称牌 class——都由这里算出的同一个 t 驱动。禁止 setTimeout 串联：设备卡顿时会漂移，
// 且无法暂停/跳过/恢复。
//
// 本文件不含任何渲染代码，只把「秒」翻译成一组 0..1 的参数，主循环照着写。

export type EaseName = 'paper' | 'ink' | 'press' | 'measure' | 'linear'

// design-system §4.1 的四条曲线，用三次贝塞尔采样（与 CSS 的 cubic-bezier 同定义）
const CURVES: Record<EaseName, [number, number, number, number]> = {
  paper: [0.22, 0.61, 0.36, 1],
  ink: [0.16, 1, 0.3, 1],
  press: [0.34, 1.56, 0.64, 1],
  measure: [0.65, 0.05, 0.36, 1],
  linear: [0, 0, 1, 1],
}

function bezierAt(p1: number, p2: number, t: number): number {
  const u = 1 - t
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t
}

/** 牛顿迭代 6 次足够：这条曲线上误差 < 1e-4，肉眼不可见，且无分配 */
export function easeAt(name: EaseName, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const [x1, y1, x2, y2] = CURVES[name]
  if (name === 'linear') return x
  let t = x
  for (let i = 0; i < 6; i++) {
    const fx = bezierAt(x1, x2, t) - x
    const dx = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2)
    if (Math.abs(dx) < 1e-6) break
    t -= fx / dx
  }
  return bezierAt(y1, y2, Math.min(1, Math.max(0, t)))
}

/** 镜 0–8 的时间表（秒，以盖章完成为 0） */
export const UNFOLD_TOTAL = 6.4
export const SKIP_TOTAL = 0.9

const BEATS = {
  dim: [0, 0.6],
  unfold: [0.6, 0.9],
  flatten: [1.5, 0.7],
  ink: [2.2, 0.55],
  first: [2.75, 0.3],
  rest: [3.05, 1.35],
  thread: [4.4, 1.2],
  seal: [5.6, 0.5],
  handoff: [6.1, 0.3],
} as const

export type BeatId = keyof typeof BEATS

export function beatAt(id: BeatId, t: number): number {
  const [start, dur] = BEATS[id]
  return Math.min(1, Math.max(0, (t - start) / dur))
}

/** 每个点位的浮现时刻；间隔 min(0.16, 1.35/(n-1))，总时长封顶 1.35s（§镜 5） */
export function appearSchedule(n: number): number[] {
  const out: number[] = []
  const gap = n <= 1 ? 0 : Math.min(0.16, 1.35 / (n - 1))
  for (let i = 0; i < n; i++) out.push(BEATS.first[0] + i * gap)
  return out
}

export interface PaperState {
  /** 1 = 完全折叠，0 = 平面 */
  unfold: number
  ink: number
  camPhase: number
  thread: number
  /** 0 = 未烧印，1 = 印已完成 */
  seal: number
  /** 引子阶段的纸面压暗量，0 = 正常 */
  dim: number
  /** 纸被压出痕迹的呼吸位移（世界单位，z 方向之外只做视觉微沉） */
  breath: number
  /** 已浮现的点位数（整数；浮现中的那一个按下一整点处理，省掉一个状态） */
  appeared: number
}

export const END_STATE: PaperState = {
  unfold: 0,
  ink: 1,
  camPhase: 1,
  thread: 1,
  seal: 1,
  dim: 0,
  breath: 0,
  appeared: 0,
}

/** 只读式复用：每帧都写同一个对象，避免 rAF 循环里 new（§7.3 第 6 条） */
export const state: PaperState = { ...END_STATE }

export function sampleUnfold(t: number, n: number, out: PaperState): PaperState {
  const unfold = 1 - easeAt('paper', beatAt('unfold', t))
  const flatten = beatAt('flatten', t)
  out.unfold = unfold * (1 - flatten)
  out.ink = easeAt('ink', beatAt('ink', t))
  // 相机轨道：0 / 0.18 / 0.35 / 0.70 / 1.00 五个关键位（§3.5）
  out.camPhase = Math.min(1, Math.max(0, t / UNFOLD_TOTAL))
  const thread = beatAt('thread', t)
  out.thread = thread <= 0 ? 0 : Math.min(1, thread)
  out.seal = easeAt('press', beatAt('seal', t))
  out.dim = 1 - easeAt('paper', beatAt('dim', t))
  // 收束时整张纸 2px 的呼吸位移，之后静止
  const sealK = beatAt('seal', t)
  out.breath = sealK > 0 && sealK < 1 ? Math.sin(sealK * Math.PI) * 2 : 0
  const appear = appearSchedule(n)
  let appeared = 0
  for (let i = 0; i < n; i++) if (t >= appear[i]) appeared = i + 1
  out.appeared = appeared
  return out
}

/** 跳过：从当前状态在 0.9s 内插值到终态，中途任何时刻按都不会硬切（§1.1 / §2.10） */
export function sampleSkip(from: PaperState, k: number, n: number, out: PaperState): PaperState {
  const e = easeAt('paper', k)
  out.unfold = from.unfold * (1 - e)
  out.ink = from.ink + (1 - from.ink) * e
  out.camPhase = from.camPhase + (1 - from.camPhase) * e
  out.thread = from.thread + (1 - from.thread) * e
  out.seal = from.seal + (1 - from.seal) * e
  out.dim = from.dim * (1 - e)
  out.breath = 0
  // 名称按延迟规则立刻决定显示或模糊（不改变信息规则，只改变节奏）
  out.appeared = n
  return out
}


/** 不播演出时的终态：所有点位已在位；红线是否已画完由调用方给 */
export function sampleStatic(n: number, threadDone: boolean, out: PaperState): PaperState {
  out.unfold = 0
  out.ink = 1
  out.camPhase = 1
  out.thread = threadDone ? 1 : 0
  out.seal = threadDone ? 1 : 0
  out.dim = 0
  out.breath = 0
  out.appeared = n
  return out
}