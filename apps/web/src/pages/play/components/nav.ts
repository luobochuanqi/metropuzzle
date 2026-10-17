// 高德 marker 跳转：与 App scheme 同参数，Web 端也能唤起（PRD 5.1.3 要求支持第三方地图跳转）
export function amapUrl(lng: number, lat: number, name: string): string {
  const q = new URLSearchParams({
    position: `${lng},${lat}`,
    name,
    coordinate: 'gaode',
    callnative: '1',
  })
  return `https://uri.amap.com/marker?${q.toString()}`
}

const D2R = Math.PI / 180
const EARTH_R = 6378137

/** 只用于「距你多远」的一行字；不参与校验，定位漂移不该拦人 */
export function gpsDistance(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const dLat = (bLat - aLat) * D2R
  const dLng = (bLng - aLng) * D2R
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * D2R) * Math.cos(bLat * D2R) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)))
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 非安全上下文（http 局域网调试）没有 clipboard API，退回旧接口
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}
