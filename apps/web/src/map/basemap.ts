// 牛皮纸制图（map-unfold-sequence §4.2 的运行时版本）。
//
// 底图优先使用构建期烘焙的 OSM 真实矢量（basegeo.ts：江岸线、路网、绿地，已转 GCJ-02），
// 由本文件用手绘笔触重新描绘；片区不在烘焙范围或加载失败时，退回确定性种子的程序化制图，
// 保证同一活动的底图每次一模一样。
//
// 分成两层：纸底（groundColorAt，在 shader 里解析计算，不占纹理）与墨迹（paintInkLayer，
// 一张透明底纹理）。分开的原因见 §镜 3：着墨要单独控制透明度，不能连纸一起淡入。

import { type BaseGeo, cachedBaseGeo, decodeLine } from './basegeo'
import type { Bbox, Projection } from './geo'

/** 坐标哈希 → 稳定种子：同一 bbox 永远画出同一张图 */
function seedOf(bbox: Bbox): number {
  const s = `${bbox.west.toFixed(3)},${bbox.south.toFixed(3)},${bbox.east.toFixed(3)},${bbox.north.toFixed(3)}`
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 上海市域内水系的手写概化折线（黄浦江 / 苏州河 / 淀浦河）。
// 精度只到「读得出走向」：这是底图的装饰墨迹，不是导航数据。
const SHANGHAI_WATER: [number, number][][] = [
  [
    [121.462, 30.986], [121.489, 31.028], [121.503, 31.062], [121.5, 31.103],
    [121.488, 31.147], [121.479, 31.181], [121.489, 31.213], [121.493, 31.238],
    [121.504, 31.256], [121.522, 31.272], [121.55, 31.297], [121.58, 31.343],
  ],
  [
    [121.4, 31.219], [121.427, 31.228], [121.443, 31.238], [121.458, 31.2425],
    [121.472, 31.245], [121.484, 31.2465], [121.4915, 31.2462],
  ],
  [
    [121.48, 31.12], [121.466, 31.145], [121.452, 31.176], [121.436, 31.208],
    [121.418, 31.24], [121.401, 31.276], [121.386, 31.31],
  ],
]

const INK = '#3E352A'
const WATER = '#5B7480'
const PARK = '#6E7A4F'
// 主干道空心线的"留白"色：取纸境 --paper，让道路像是在纸上镂出来的
const PAPER = '#E7D6B6'

interface Pen {
  ctx: CanvasRenderingContext2D
  w: number
  h: number
  proj: Projection
}

function penX(p: Pen, lng: number): number {
  return p.proj.toUnit(lng, 0)[0] * p.w
}
function penY(p: Pen, lat: number): number {
  return p.proj.toUnit(0, lat)[1] * p.h
}

/** 手写折线 → 二次样条：直尺画出的路不会是完美折线 */
function strokeThrough(p: Pen, coords: [number, number][]) {
  if (coords.length < 2) return
  const ctx = p.ctx
  ctx.beginPath()
  ctx.moveTo(penX(p, coords[0][0]), penY(p, coords[0][1]))
  for (let i = 0; i < coords.length - 1; i++) {
    const ax = penX(p, coords[i][0])
    const ay = penY(p, coords[i][1])
    const bx = penX(p, coords[i + 1][0])
    const by = penY(p, coords[i + 1][1])
    ctx.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2)
  }
  const last = coords[coords.length - 1]
  ctx.lineTo(penX(p, last[0]), penY(p, last[1]))
}

function paintWater(p: Pen, rng: () => number, scale: number) {
  const ctx = p.ctx
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const shanghai =
    p.proj.bbox.west > 120.7 && p.proj.bbox.east < 122.2 && p.proj.bbox.south > 30.5 && p.proj.bbox.north < 32.0

  const river = (line: [number, number][], thick: number) => {
    strokeThrough(p, line)
    ctx.strokeStyle = WATER
    ctx.globalAlpha = 0.34
    ctx.lineWidth = thick * scale
    ctx.stroke()
    ctx.globalAlpha = 0.18
    ctx.lineWidth = thick * scale * 0.38
    ctx.stroke()
  }

  if (shanghai) {
    river(SHANGHAI_WATER[0], 14)
    river(SHANGHAI_WATER[1], 6)
    river(SHANGHAI_WATER[2], 5)
  } else {
    // 非上海：确定性生成一条主干河 + 两条支流，保持「有河的城市」的制图观感
    for (let k = 0; k < 3; k++) {
      const y0 = 0.62 - k * 0.26
      const amp = 0.09 - k * 0.02
      const pts: [number, number][] = []
      for (let i = 0; i <= 6; i++) {
        const t = i / 6
        pts.push([p.w * (0.06 + 0.92 * t), p.h * (y0 + Math.sin(t * 4.1 + rng() * 3) * amp * 0.4 + (rng() - 0.5) * amp)])
      }
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1]
        const [bx, by] = pts[i]
        ctx.quadraticCurveTo((ax + bx) / 2, ay, bx, by)
      }
      ctx.strokeStyle = WATER
      ctx.globalAlpha = 0.3 - k * 0.06
      ctx.lineWidth = (10 - k * 3) * scale
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** 街区网格：两组近似正交的路网，再用一条斜向干道破掉规整感 */
function paintStreets(p: Pen, rng: () => number, scale: number) {
  const ctx = p.ctx
  const bearing = (-15 + rng() * 8) * (Math.PI / 180)
  const spacing = 82 * scale
  const reach = Math.hypot(p.w, p.h) / 2

  ctx.save()
  ctx.translate(p.w / 2, p.h / 2)
  ctx.rotate(bearing)
  ctx.strokeStyle = INK
  ctx.lineCap = 'round'
  ctx.setLineDash([])

  const family = (major: boolean, axis: number) => {
    ctx.save()
    ctx.rotate((axis * Math.PI) / 2)
    ctx.globalAlpha = major ? 0.3 : 0.17
    ctx.lineWidth = (major ? 1.8 : 0.9) * scale
    const step = spacing * (major ? 4.6 : 1)
    for (let x = -reach; x <= reach; x += step) {
      const j = (rng() - 0.5) * spacing * 0.24
      const k = (rng() - 0.5) * 2 * scale
      ctx.beginPath()
      ctx.moveTo(x + j, -reach)
      ctx.lineTo(x + j + k, 0)
      ctx.lineTo(x + j + k, reach)
      ctx.stroke()
    }
    ctx.restore()
  }
  family(true, 0)
  family(false, 0)
  family(true, 1)
  family(false, 1)

  // 建成区密度：给部分网格单元上一道更淡的墨，读起来是「有房子的地方」
  ctx.globalAlpha = 0.07
  ctx.fillStyle = INK
  for (let i = 0; i < 260; i++) {
    const x = (rng() - 0.5) * reach * 1.6
    const y = (rng() - 0.5) * reach * 1.6
    const bw = spacing * (0.35 + rng() * 0.45)
    const bh = spacing * (0.35 + rng() * 0.45)
    ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh)
  }
  ctx.restore()

  ctx.save()
  ctx.globalAlpha = 0.24
  ctx.strokeStyle = INK
  ctx.lineWidth = 2.2 * scale
  ctx.beginPath()
  ctx.moveTo(-60 * scale, p.h * 0.78)
  ctx.quadraticCurveTo(p.w * 0.46, p.h * 0.52, p.w + 40 * scale, p.h * 0.24)
  ctx.stroke()
  ctx.restore()
}

/** 真实矢量：绿地淡染 → 水面填色与岸线 → 次干道细墨 → 主干道空心双线（老地图的道路画法） */
function paintReal(p: Pen, g: BaseGeo, scale: number) {
  const ctx = p.ctx
  const buf: [number, number][] = []
  const trace = (enc: number[]) => {
    decodeLine(enc, g.q, buf)
    if (buf.length < 2) return false
    ctx.beginPath()
    ctx.moveTo(penX(p, buf[0][0]), penY(p, buf[0][1]))
    for (let i = 1; i < buf.length; i++) ctx.lineTo(penX(p, buf[i][0]), penY(p, buf[i][1]))
    return true
  }
  const closed = () => buf.length > 3 && buf[0][0] === buf[buf.length - 1][0] && buf[0][1] === buf[buf.length - 1][1]

  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  ctx.fillStyle = PARK
  ctx.globalAlpha = 0.2
  for (const enc of g.parks) if (trace(enc) && closed()) ctx.fill()

  ctx.fillStyle = WATER
  ctx.strokeStyle = WATER
  for (const enc of g.water) {
    if (!trace(enc)) continue
    if (closed()) {
      ctx.globalAlpha = 0.4
      ctx.fill()
    }
    ctx.globalAlpha = 0.62
    ctx.lineWidth = 1.6 * scale
    ctx.stroke()
  }
  ctx.globalAlpha = 0.42
  ctx.lineWidth = 5 * scale
  for (const enc of g.rivers) if (trace(enc)) ctx.stroke()

  ctx.strokeStyle = INK
  ctx.globalAlpha = 0.3
  ctx.lineWidth = 1.0 * scale
  for (const enc of g.minor) if (trace(enc)) ctx.stroke()

  for (const enc of g.major) {
    if (!trace(enc)) continue
    ctx.strokeStyle = INK
    ctx.globalAlpha = 0.5
    ctx.lineWidth = 3.4 * scale
    ctx.stroke()
    ctx.strokeStyle = PAPER
    ctx.globalAlpha = 0.9
    ctx.lineWidth = 1.7 * scale
    ctx.stroke()
  }

  // ODbL 署名：纸面右下角一行小字，随纸一起被透视
  ctx.globalAlpha = 0.55
  ctx.fillStyle = INK
  ctx.font = `${Math.round(18 * scale)}px "JetBrains Mono", monospace`
  ctx.textAlign = 'right'
  ctx.fillText(g.attribution, p.w - 70 * scale, p.h - 52 * scale)
  ctx.restore()
}

/** 等高晕染：几组同心颤动曲线，纯装饰，让纸面有地形密度 */
function paintContours(p: Pen, rng: () => number, scale: number) {
  const ctx = p.ctx
  ctx.save()
  ctx.strokeStyle = '#8A6E4A'
  ctx.lineWidth = scale
  ctx.globalAlpha = 0.12
  for (let c = 0; c < 3; c++) {
    const ox = rng() * p.w
    const oy = rng() * p.h
    for (let r = 1; r <= 5; r++) {
      ctx.beginPath()
      const base = (16 + r * 24) * scale
      const steps = 44
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2
        const wob = 1 + Math.sin(t * 3 + c) * 0.14 + Math.sin(t * 7 + r) * 0.06
        const x = ox + Math.cos(t) * base * wob * 1.7
        const y = oy + Math.sin(t) * base * wob
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** 手绘外框：双线，每条边独立抖动取样，像一张装裱好的旧图 */
function paintFrame(p: Pen, rng: () => number, scale: number) {
  const ctx = p.ctx
  ctx.save()
  ctx.strokeStyle = '#6B5A44'
  ctx.lineJoin = 'round'
  const inset = p.w * 0.016
  const side = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(10, Math.round(len / 36))
    const nx = -(y1 - y0) / len
    const ny = (x1 - x0) / len
    ctx.beginPath()
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const o = (rng() - 0.5) * scale
      const x = x0 + (x1 - x0) * t + nx * o
      const y = y0 + (y1 - y0) * t + ny * o
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.globalAlpha = 0.5
    ctx.lineWidth = 1.7 * scale
    ctx.stroke()
  }
  for (const d of [0, 7 * scale]) {
    side(inset + d, inset + d, p.w - inset - d, inset + d)
    side(p.w - inset - d, inset + d, p.w - inset - d, p.h - inset - d)
    side(p.w - inset - d, p.h - inset - d, inset + d, p.h - inset - d)
    side(inset + d, p.h - inset - d, inset + d, inset + d)
  }
  ctx.restore()
}

/** 指北针 + 比例尺：制图件的一部分，随纸一起被透视 */
function paintInstruments(p: Pen, scale: number, widthMeters: number, scaleMeters: number) {
  const ctx = p.ctx
  ctx.save()
  const cx = p.w - 100 * scale
  const cy = 104 * scale
  const r = 46 * scale
  ctx.globalAlpha = 0.5
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.4 * scale
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalAlpha = 0.3
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2)
  ctx.stroke()
  // 北向箭头：实心半 + 空心半，是传统罗盘画法
  ctx.fillStyle = INK
  ctx.globalAlpha = 0.62
  ctx.beginPath()
  ctx.moveTo(cx, cy - r * 0.86)
  ctx.lineTo(cx + r * 0.2, cy + r * 0.1)
  ctx.lineTo(cx, cy - r * 0.1)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 0.36
  ctx.beginPath()
  ctx.moveTo(cx, cy + r * 0.86)
  ctx.lineTo(cx - r * 0.2, cy - r * 0.1)
  ctx.lineTo(cx, cy + r * 0.1)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 0.55
  ctx.fillStyle = INK
  ctx.font = `${Math.round(17 * scale)}px "Noto Serif SC","Songti SC",serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('北', cx, cy - r - 14 * scale)

  const bx = 76 * scale
  const by = p.h - 76 * scale
  const barPx = (scaleMeters / widthMeters) * p.w
  ctx.globalAlpha = 0.5
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.4 * scale
  ctx.beginPath()
  ctx.moveTo(bx, by)
  ctx.lineTo(bx + barPx, by)
  ctx.stroke()
  for (let i = 0; i <= 4; i++) {
    const x = bx + (barPx * i) / 4
    const hh = (i % 2 === 0 ? 9 : 5) * scale
    ctx.beginPath()
    ctx.moveTo(x, by - hh)
    ctx.lineTo(x, by + hh)
    ctx.stroke()
  }
  ctx.globalAlpha = 0.6
  ctx.fillStyle = INK
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.font = `${Math.round(15 * scale)}px "Noto Serif SC","Songti SC",serif`
  ctx.fillText(scaleMeters >= 1000 ? `${scaleMeters / 1000} 公里` : `${scaleMeters} 米`, bx, by - 12 * scale)
  ctx.restore()
}

export interface InkLayer {
  canvas: HTMLCanvasElement
  seed: number
}

/**
 * 墨迹层。按设计规格，2048 在 3×DPR 手机上的可辨识度与 4096 无差别，
 * 但纹理解码时间与显存占用降到 1/4（map-unfold-sequence §4.2）。
 */
export function paintInkLayer(proj: Projection, widthMeters: number, scaleMeters: number, size = 2048): InkLayer {
  const w = Math.max(1024, Math.min(2048, Math.round(size)))
  const h = Math.round(w / (proj.paperW / proj.paperH))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D context unavailable')
  const seed = seedOf(proj.bbox)
  const rng = mulberry32(seed)
  const pen: Pen = { ctx, w, h, proj }
  const scale = w / 2048

  const real = cachedBaseGeo(proj.bbox)
  if (real) {
    paintContours(pen, rng, scale * 0.6)
    paintReal(pen, real, scale)
  } else {
    paintContours(pen, rng, scale)
    paintStreets(pen, rng, scale)
    paintWater(pen, rng, scale)
  }
  paintFrame(pen, rng, scale)
  paintInstruments(pen, scale, widthMeters, scaleMeters)
  return { canvas, seed }
}

/** 供无 WebGL 的降级路径直接当 CSS background 用 */
export function inkDataURL(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png')
}
