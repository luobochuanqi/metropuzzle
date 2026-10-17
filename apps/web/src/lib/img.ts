// 携程图床支持 URL 内裁剪与转码（_C_w_h + .webp），但只接受白名单尺寸，任意尺寸会 400。
// 这里列的是 2026-10 实测可用的尺寸；按宽高比吸附到最近一档，最终裁切交给 object-fit: cover。
const CTRIP = /^https?:\/\/dimg\d*\.c-ctrip\.com\/images\//

const SIZES: [number, number][] = [
  [100, 100], [160, 160], [200, 200], [250, 250], [300, 300], [400, 400], [500, 500], [640, 640], [800, 800], [1080, 1080],
  [200, 150], [400, 300], [640, 480], [800, 600],
  [300, 200], [480, 320], [750, 500],
  [500, 280], [640, 360], [750, 420], [1000, 560], [1280, 720],
  [300, 400], [360, 480], [480, 640], [600, 800], [750, 1000],
  [400, 600], [750, 1334], [1080, 1920],
]

function snap(w: number, h: number): [number, number] {
  const r = w / h
  const byRatio = (s: [number, number]) => Math.abs(Math.log(s[0] / s[1] / r))
  const best = Math.min(...SIZES.map(byRatio))
  const family = SIZES.filter((s) => byRatio(s) - best < 1e-6).sort((a, b) => a[0] - b[0])
  return family.find((s) => s[0] >= w && s[1] >= h) ?? family[family.length - 1]
}

/** 按 CSS 像素尺寸取图；dpr 取 2 封顶，再高肉眼无差而流量翻倍 */
export function imgUrl(url: string | undefined, w: number, h: number): string | undefined {
  if (!url) return undefined
  if (!CTRIP.test(url)) return url
  const dpr = Math.min(2, typeof window === 'undefined' ? 2 : Math.ceil(window.devicePixelRatio || 1))
  const [sw, sh] = snap(Math.round(w * dpr), Math.round(h * dpr))
  const clean = url.replace(/\?.*$/, '').replace(/_(C|R|W)_\d+_\d+(?=\.\w+$)/, '')
  return clean.replace(/\.(jpe?g|png|webp)$/i, `_C_${sw}_${sh}.webp`)
}
