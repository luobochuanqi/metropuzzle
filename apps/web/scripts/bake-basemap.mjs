// 构建期烘焙底图矢量：从 OpenStreetMap（Overpass）拉取水系/路网/绿地，转换到 GCJ-02，
// 抽稀量化后写入 public/basemap/<area>.json。运行时零外部依赖，地图展开离线可演示。
// 用法：node scripts/bake-basemap.mjs   数据 © OpenStreetMap contributors（ODbL）
import { mkdir, writeFile } from 'node:fs/promises'

const ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

// 范围按 WGS-84 书写，覆盖地点库全部片区并留出余量
const AREAS = {
  shanghai: { south: 31.185, west: 121.425, north: 31.268, east: 121.535 },
  suzhou: { south: 31.285, west: 120.575, north: 31.345, east: 120.665 },
}

const MAJOR = { motorway: true, trunk: true, primary: true, secondary: true, motorway_link: true, trunk_link: true, primary_link: true }
const MINOR = { tertiary: true, residential: true, unclassified: true, living_street: true, pedestrian: true, secondary_link: true, tertiary_link: true }
const HIGHWAYS = [...Object.keys(MAJOR), ...Object.keys(MINOR)].join('|')

async function overpass(q) {
  let last
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'metropuzzle-basemap/0.1' },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(180_000),
      })
      if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
      return await res.json()
    } catch (e) {
      last = e
      console.warn('overpass failed, trying next:', e.message)
    }
  }
  throw last
}

// WGS-84 → GCJ-02（国测局加密偏移的公开近似算法，误差 < 1m）
const A = 6378245.0
const EE = 0.00669342162296594323
function tLat(x, y) {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  r += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3
  r += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3
  r += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3
  return r
}
function tLng(x, y) {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  r += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3
  r += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3
  r += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3
  return r
}
function toGcj(lng, lat) {
  let dLat = tLat(lng - 105, lat - 35)
  let dLng = tLng(lng - 105, lat - 35)
  const rad = (lat / 180) * Math.PI
  let magic = Math.sin(rad)
  magic = 1 - EE * magic * magic
  const s = Math.sqrt(magic)
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * s)) * Math.PI)
  dLng = (dLng * 180) / ((A / s) * Math.cos(rad) * Math.PI)
  return [lng + dLng, lat + dLat]
}

// Douglas–Peucker 抽稀（以度为单位的近似平面距离；城市尺度足够）
function simplify(pts, tol) {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let idx = -1
    let max = tol
    const [ax, ay] = pts[a]
    const [bx, by] = pts[b]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy) || 1e-12
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len
      if (d > max) {
        max = d
        idx = i
      }
    }
    if (idx >= 0) {
      keep[idx] = 1
      stack.push([a, idx], [idx, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}

// 量化为 1e-5 度（≈1m）整数并做差分，JSON 体积约为原始浮点的 1/4
function encode(pts) {
  const out = []
  let px = 0
  let py = 0
  for (const [x, y] of pts) {
    const qx = Math.round(x * 1e5)
    const qy = Math.round(y * 1e5)
    out.push(qx - px, qy - py)
    px = qx
    py = qy
  }
  return out
}

function line(geom, tol) {
  const pts = simplify(
    geom.map((g) => toGcj(g.lon, g.lat)),
    tol,
  )
  return pts.length >= 2 ? encode(pts) : null
}

async function bake(name, b) {
  const bbox = `${b.south},${b.west},${b.north},${b.east}`
  const q = `[out:json][timeout:170];
(
  way["highway"~"^(${HIGHWAYS})$"](${bbox});
  way["waterway"~"^(river|canal)$"](${bbox});
  way["natural"="water"](${bbox});
  relation["natural"="water"](${bbox});
  way["leisure"="park"](${bbox});
);
out geom qt;`
  console.log(`[${name}] querying overpass…`)
  const data = await overpass(q)
  const out = { attribution: '© OpenStreetMap contributors', crs: 'GCJ-02', q: 1e5, major: [], minor: [], rivers: [], water: [], parks: [] }
  const tolRoad = 0.00004 // ≈4m
  const tolArea = 0.00008
  for (const el of data.elements) {
    const t = el.tags ?? {}
    if (el.type === 'way' && el.geometry) {
      if (MAJOR[t.highway]) push(out.major, line(el.geometry, tolRoad))
      else if (MINOR[t.highway]) push(out.minor, line(el.geometry, tolRoad))
      else if (t.waterway === 'river' || t.waterway === 'canal') push(out.rivers, line(el.geometry, tolArea))
      else if (t.natural === 'water') push(out.water, line(el.geometry, tolArea))
      else if (t.leisure === 'park') push(out.parks, line(el.geometry, tolArea))
    } else if (el.type === 'relation' && el.members) {
      // 江面多边形的外环由多段 way 组成：逐段描边即可还原岸线，不必拼环
      for (const m of el.members) if (m.role === 'outer' && m.geometry) push(out.water, line(m.geometry, tolArea))
    }
  }
  const gcjSW = toGcj(b.west, b.south)
  const gcjNE = toGcj(b.east, b.north)
  out.bbox = { west: gcjSW[0], south: gcjSW[1], east: gcjNE[0], north: gcjNE[1] }
  await mkdir(new URL('../public/basemap/', import.meta.url), { recursive: true })
  const body = JSON.stringify(out)
  await writeFile(new URL(`../public/basemap/${name}.json`, import.meta.url), body)
  console.log(`[${name}] major ${out.major.length} minor ${out.minor.length} rivers ${out.rivers.length} water ${out.water.length} parks ${out.parks.length} → ${(body.length / 1024).toFixed(0)} KB`)
}

function push(arr, v) {
  if (v) arr.push(v)
}

for (const [name, b] of Object.entries(AREAS)) await bake(name, b)
