// 地图展开的纸面：真实地图截图（已做牛皮纸化）作贴图，顶点着色器把整张纸从「对折 + 四折风琴」展开到平铺。
// 展开终态是正对相机、恰好铺满视口的平面，且平铺时着色系数恰为 1：贴图像素与截图一一对应，
// 交给同视角的 CityMap 淡入时不会跳一下。

import { CanvasTexture, DoubleSide, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three'

const VERT = /* glsl */ `
uniform float uFoldX;
uniform float uFoldY;
uniform vec2 uSize;
varying vec2 vUv;
varying float vShade;

// 风琴折：第 k 面沿折线交替翻向，s 为沿纸面的面内坐标（0..panels）
float zig(float s, float panels, float a, float len) {
  float k = floor(min(s, panels - 0.001));
  float t = s - k;
  return (mod(k, 2.0) < 0.5 ? t : 1.0 - t) * sin(a) * len / panels;
}
float face(float s, float panels) {
  return mod(floor(min(s, panels - 0.001)), 2.0) < 0.5 ? 1.0 : -0.35;
}

void main() {
  vUv = uv;
  float ax = uFoldX * 1.45;
  float ay = uFoldY * 1.5;
  float x = (uv.x - 0.5) * uSize.x * cos(ax);
  float y = (uv.y - 0.5) * uSize.y * cos(ay);
  float z = zig(uv.x * 4.0, 4.0, ax, uSize.x) + zig(uv.y * 2.0, 2.0, ay, uSize.y);
  vShade = 1.0 - 0.3 * sin(ax) * face(uv.x * 4.0, 4.0) - 0.24 * sin(ay) * face(uv.y * 2.0, 2.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, z, 1.0);
}
`

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vShade;
void main() {
  vec4 c = texture2D(uMap, vUv);
  gl_FragColor = vec4(c.rgb * vShade, 1.0);
}
`

/** 展开总时长（秒）；之后由调用方做交接淡入 */
export const PAPER_SECONDS = 3.1

/** 第 start 秒起、历时 dur 的 ease-out 进度 */
const span = (t: number, start: number, dur: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, (t - start) / dur)), 3)

/** WebGL 不可用时构造 WebGLRenderer 会抛错，由调用方走 CSS 降级 */
export function runPaper(host: HTMLElement, paper: HTMLCanvasElement): { done: Promise<void>; dispose: () => void } {
  const w = host.clientWidth || 1
  const h = host.clientHeight || 1
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.setSize(w, h)
  renderer.setClearColor(0x000000, 0)
  host.appendChild(renderer.domElement)

  const H = 2
  const W = H * (w / h)
  const fov = 40
  const dist = H / 2 / Math.tan((fov / 2) * (Math.PI / 180))
  const camera = new PerspectiveCamera(fov, w / h, 0.1, 50)

  const tex = new CanvasTexture(paper)
  tex.minFilter = LinearFilter
  tex.generateMipmaps = false
  const mat = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: DoubleSide,
    uniforms: { uMap: { value: tex }, uFoldX: { value: 1 }, uFoldY: { value: 1 }, uSize: { value: [W, H] } },
  })
  // 折线必须落在顶点行上，否则折痕处会被三角形抹圆
  const geo = new PlaneGeometry(W, H, 64, 32)
  const mesh = new Mesh(geo, mat)
  const scene = new Scene()
  scene.add(mesh)

  let raf = 0
  let finish: () => void = () => {}
  const done = new Promise<void>((r) => (finish = r))
  const t0 = performance.now()
  const frame = () => {
    const t = (performance.now() - t0) / 1000
    const drop = span(t, 0, 0.6)
    mat.uniforms.uFoldY.value = 1 - span(t, 0.55, 0.85)
    mat.uniforms.uFoldX.value = 1 - span(t, 1.15, 1.15)
    const settle = span(t, 0.2, 2.6)
    mesh.rotation.x = -0.75 * (1 - settle)
    mesh.rotation.z = 0.14 * (1 - settle)
    mesh.position.y = 0.5 * (1 - drop)
    camera.position.set(0, 0, dist * (1 + 0.9 * (1 - settle)))
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
    if (t >= PAPER_SECONDS) finish()
    else raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    done,
    dispose() {
      cancelAnimationFrame(raf)
      geo.dispose()
      mat.dispose()
      tex.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
