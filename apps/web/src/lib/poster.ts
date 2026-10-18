// 纪念海报：Canvas 2D 绘制 1080×1920 竖版图。任何一张图加载失败都用渐变顶上，绝不让整张海报失败。

import { encode } from 'uqr'
import type { ShareCard } from '../api/types'
import { imgUrl } from './img'

const W = 1080
const H = 1920
const PAD = 60
const FONT = '"PingFang SC","HarmonyOS Sans SC","Noto Sans SC","Microsoft YaHei",sans-serif'
const NUM = '"DIN Alternate","Barlow","Helvetica Neue",Arial,sans-serif'

/** 跨域图床需 crossOrigin 才能导出画布；失败返回 undefined 由调用方画占位 */
function load(src: string | undefined, w: number, h: number): Promise<HTMLImageElement | undefined> {
  const url = src?.includes('c-ctrip.com') ? imgUrl(src, w / 2, h / 2) : src
  if (!url) return Promise.resolve(undefined)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => {
      console.warn('海报图片加载失败', url)
      resolve(undefined)
    }
    img.src = url
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** object-fit: cover；没有图时画品牌渐变 */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | undefined, x: number, y: number, w: number, h: number, r: number, seed = 0) {
  ctx.save()
  roundRect(ctx, x, y, w, h, r)
  ctx.clip()
  if (img) {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * s
    const dh = img.naturalHeight * s
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  } else {
    const g = ctx.createLinearGradient(x, y, x + w, y + h)
    const hues = [[214, 252], [24, 4], [150, 196], [268, 320]][seed % 4]
    g.addColorStop(0, `hsl(${hues[0]} 85% 62%)`)
    g.addColorStop(1, `hsl(${hues[1]} 80% 56%)`)
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
  }
  ctx.restore()
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t}…`
}

/** 与分享页同一写法：数字字体下比「2时32分」窄一半，五列统计条放得下 */
function duration(sec: number): string {
  const m = Math.round(sec / 60)
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? `${m % 60}m` : ''}`
}

export async function renderPoster(card: ShareCard): Promise<Blob> {
  const { session: s, adventure: a } = card
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('当前浏览器不支持画布')

  const collageSrc = [...card.photos.slice(1), ...card.stops.flatMap((x) => (x.image ? [x.image] : []))].slice(0, 4)
  const [hero, logo, ...collage] = await Promise.all([
    load(card.photos[0] ?? a.cover, W, 860),
    load('/icons/icon.svg', 96, 96),
    ...collageSrc.map((u) => load(u, 230, 230)),
  ])

  ctx.fillStyle = '#F4F6FA'
  ctx.fillRect(0, 0, W, H)

  // 头图
  cover(ctx, hero, 0, 0, W, 860, 0)
  const shade = ctx.createLinearGradient(0, 300, 0, 860)
  shade.addColorStop(0, 'rgb(9 22 48 / 0)')
  shade.addColorStop(1, 'rgb(9 22 48 / .82)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 300, W, 560)
  ctx.fillStyle = 'rgb(0 0 0 / .35)'
  roundRect(ctx, PAD, PAD + 20, 330, 64, 32)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.font = `600 30px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.fillText('城境探秘 · 探险纪念', PAD + 28, PAD + 53)

  ctx.textBaseline = 'alphabetic'
  ctx.font = `800 76px ${FONT}`
  ctx.fillText(fitText(ctx, a.title, W - PAD * 2), PAD, 690)
  const day = new Date(s.finished_at ?? s.started_at)
  ctx.font = `400 34px ${FONT}`
  ctx.fillStyle = 'rgb(255 255 255 / .88)'
  ctx.fillText(
    fitText(ctx, `${a.city} · ${a.region}  |  ${day.getFullYear()}.${day.getMonth() + 1}.${day.getDate()}  |  ${s.team_name}`, W - PAD * 2),
    PAD,
    760,
  )

  // 成绩数据条
  const barY = 820
  ctx.save()
  ctx.shadowColor = 'rgb(17 24 39 / .12)'
  ctx.shadowBlur = 30
  ctx.shadowOffsetY = 8
  ctx.fillStyle = '#fff'
  roundRect(ctx, PAD, barY, W - PAD * 2, 190, 28)
  ctx.fill()
  ctx.restore()
  const stats: [string, string][] = [
    [duration(s.elapsed_sec), '用时'],
    [`${a.distance_km}km`, '里程'],
    [`${card.stops.length || a.node_count}`, '点位'],
    [String(s.score), '得分'],
    [card.rank ? `No.${card.rank}` : '完赛', '名次'],
  ]
  const cw = (W - PAD * 2) / stats.length
  ctx.textAlign = 'center'
  stats.forEach(([v, l], i) => {
    const x = PAD + cw * i + cw / 2
    ctx.fillStyle = i === 3 ? '#FF6A1A' : '#111827'
    // 数据是海报的主角，宁可缩字号也不截成省略号
    let size = 52
    ctx.font = `700 ${size}px ${NUM}`
    while (size > 32 && ctx.measureText(v).width > cw - 16) ctx.font = `700 ${(size -= 2)}px ${NUM}`
    ctx.fillText(v, x, barY + 98)
    ctx.fillStyle = '#8A93A3'
    ctx.font = `400 28px ${FONT}`
    ctx.fillText(l, x, barY + 148)
    if (i > 0) {
      ctx.fillStyle = '#EDEFF3'
      ctx.fillRect(PAD + cw * i, barY + 50, 2, 100)
    }
  })
  ctx.textAlign = 'left'

  // 照片拼贴
  const gy = 1060
  const gap = 20
  const gw = (W - PAD * 2 - gap * 3) / 4
  for (let i = 0; i < 4; i++) cover(ctx, collage[i], PAD + i * (gw + gap), gy, gw, gw, 20, i + 1)

  // 路线轨迹：footprint 等比投影进矩形，经度按纬度余弦压缩
  const box = { x: PAD, y: gy + gw + 50, w: 560, h: 380 }
  ctx.fillStyle = '#fff'
  roundRect(ctx, box.x, box.y, box.w, box.h, 28)
  ctx.fill()
  const pts = card.footprint.length >= 2 ? card.footprint : card.stops.map((x) => [x.lng, x.lat] as [number, number])
  if (pts.length >= 2) {
    const k = Math.cos((pts[0][1] * Math.PI) / 180)
    const xs = pts.map((p) => p[0] * k)
    const ys = pts.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const scale = Math.min((box.w - 100) / Math.max(1e-6, x1 - x0), (box.h - 100) / Math.max(1e-6, y1 - y0))
    const ox = box.x + (box.w - (x1 - x0) * scale) / 2
    const oy = box.y + (box.h + (y1 - y0) * scale) / 2
    const at = (lng: number, lat: number) => [ox + (lng * k - x0) * scale, oy - (lat - y0) * scale] as const
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1677FF'
    ctx.lineWidth = 10
    ctx.beginPath()
    pts.forEach(([lng, lat], i) => (i ? ctx.lineTo(...at(lng, lat)) : ctx.moveTo(...at(lng, lat))))
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    card.stops.forEach((st, i) => {
      const [x, y] = at(st.lng, st.lat)
      ctx.beginPath()
      ctx.arc(x, y, 22, 0, Math.PI * 2)
      ctx.fillStyle = i === card.stops.length - 1 ? '#FF6A1A' : '#12B76A'
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      ctx.fillStyle = '#fff'
      ctx.font = `700 24px ${NUM}`
      ctx.fillText(String(i + 1), x, y + 1)
    })
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  }
  const lx = box.x + box.w + 36
  const lw = W - PAD - lx
  ctx.fillStyle = '#111827'
  ctx.font = `700 34px ${FONT}`
  ctx.fillText('我走过的路', lx, box.y + 46)
  ctx.font = `400 28px ${FONT}`
  card.stops.slice(0, 7).forEach((st, i) => {
    ctx.fillStyle = '#12B76A'
    ctx.font = `700 28px ${NUM}`
    ctx.fillText(String(i + 1), lx, box.y + 100 + i * 42)
    ctx.fillStyle = '#4B5563'
    ctx.font = `400 28px ${FONT}`
    ctx.fillText(fitText(ctx, st.name, lw - 36), lx + 34, box.y + 100 + i * 42)
  })

  // 品牌区
  const by = H - 230
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, by, W, 230)
  if (logo) ctx.drawImage(logo, PAD, by + 62, 96, 96)
  else cover(ctx, undefined, PAD, by + 62, 96, 96, 24)
  ctx.fillStyle = '#111827'
  ctx.font = `800 44px ${FONT}`
  ctx.fillText('城境探秘', PAD + 120, by + 106)
  ctx.fillStyle = '#8A93A3'
  ctx.font = `400 28px ${FONT}`
  ctx.fillText('把城市变成一场解谜 · AI 定制你的探险', PAD + 120, by + 152)

  const qr = encode(`${location.origin}/s/${s.id}`, { border: 1 })
  const qs = 170
  const qx = W - PAD - qs
  const qy = by + 30
  const cell = qs / qr.size
  ctx.fillStyle = '#fff'
  ctx.fillRect(qx, qy, qs, qs)
  ctx.fillStyle = '#111827'
  qr.data.forEach((row, y) => row.forEach((on, x) => on && ctx.fillRect(qx + x * cell, qy + y * cell, Math.ceil(cell), Math.ceil(cell))))
  ctx.fillStyle = '#8A93A3'
  ctx.font = `400 22px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText('扫码看我的路线', qx + qs / 2, qy + qs + 26)

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('海报导出失败'))), 'image/png'))
}
