// 从 Protomaps 每日全球构建裁出城市矢量切片（OSM 数据，ODbL），输出到 public/map/<city>.pmtiles。
// 依赖 go-pmtiles CLI：go install github.com/protomaps/go-pmtiles@latest
// 用法：node scripts/bake-tiles.mjs [YYYYMMDD]   国内网络需设置 HTTPS_PROXY
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// 范围覆盖地点库全部片区并留出步行余量；z15 足够街区级展示，更高级别由 MapLibre 超采样
const AREAS = {
  shanghai: '121.41,31.18,121.54,31.28',
  suzhou: '120.59,31.30,120.65,31.335',
}

const day = process.argv[2] ?? new Date(Date.now() - 86400e3).toISOString().slice(0, 10).replaceAll('-', '')
const src = `https://build.protomaps.com/${day}.pmtiles`
for (const [name, bbox] of Object.entries(AREAS)) {
  const out = fileURLToPath(new URL(`../public/map/${name}.pmtiles`, import.meta.url))
  console.log(`extract ${name} ← ${src}`)
  execFileSync('go-pmtiles', ['extract', src, out, `--bbox=${bbox}`, '--maxzoom=15'], { stdio: 'inherit' })
}
