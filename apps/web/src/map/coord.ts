// WGS-84 ⇄ GCJ-02。业务数据（点位、路线）一律 GCJ-02；OSM 瓦片是 WGS-84，只在上图那一刻换算。
const A = 6378245.0
const EE = 0.00669342162296594323

function tLat(x: number, y: number) {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  r += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3
  r += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3
  r += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3
  return r
}
function tLng(x: number, y: number) {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  r += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3
  r += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3
  r += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3
  return r
}

function offset(lng: number, lat: number): [number, number] {
  let dLat = tLat(lng - 105, lat - 35)
  let dLng = tLng(lng - 105, lat - 35)
  const rad = (lat / 180) * Math.PI
  let magic = Math.sin(rad)
  magic = 1 - EE * magic * magic
  const sq = Math.sqrt(magic)
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sq)) * Math.PI)
  dLng = (dLng * 180) / ((A / sq) * Math.cos(rad) * Math.PI)
  return [dLng, dLat]
}

export function wgsToGcj(lng: number, lat: number): [number, number] {
  const [dx, dy] = offset(lng, lat)
  return [lng + dx, lat + dy]
}

/** 单次反算误差约 1–2m，对街区尺度足够 */
export function gcjToWgs(lng: number, lat: number): [number, number] {
  const [dx, dy] = offset(lng, lat)
  return [lng - dx, lat - dy]
}
