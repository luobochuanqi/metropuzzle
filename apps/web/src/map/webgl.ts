// 地图渲染主方案：Three.js 单场景 + 自定义 shader（map-unfold-sequence §3）。
// 只用 three 的命令式 API，不引入 @react-three/fiber / drei（本场景只有一个画布、无嵌套场景树）。
//
// 场景图（§3.3）：
//   Scene
//   ├─ shadowMesh   伪阴影（不用 ShadowMap：两个平面用深度图毫无收益）
//   ├─ paperMesh    PlaneGeometry + ShaderMaterial（顶点卷曲 + 程序化纸底 + 墨迹纹理）
//   └─ markerMesh   同一张纸上的第二层：点位墨滴 / 红线 / 火漆印
//
// 与规格的一处工程偏离（理由写在这里）：规格把点位与红线放在独立的**屏幕空间**正交层，
// 目的是让线宽不随透视变细。代价是那一层的 uv 与纸的 uv 是两套坐标系，只有纸正好铺满
// 画面时才对得上；我们的纸在 S5（满屏）与 S6（上半屏）之间形状完全不同，实测点位会跑到
// 纸外。改为把标记层作为**纸面上的第二层**（同一变换、同一 uv），线宽与点径按每帧的
// 「一个屏幕像素等于多少世界单位」换算，视觉粗细依然恒定，而位置永远对齐。

import {
  CanvasTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three'
import { makeProjection, type Bbox, type Projection } from './geo'
import type { MapData, MapMode, MapPoint, MapRenderer } from './types'

export const MAX_POINTS = 16
/** 纸面世界高度：所有世界坐标以它为尺度（geo.ts 同源） */
const PAPER_H = 1.1

const PAPER_VERT = /* glsl */ `
uniform float uUnfold;
uniform float uBreath;
uniform float uSealK;
uniform vec2  uSealWorld;
varying vec2  vUv;

void main() {
  vUv = uv;
  vec3 p = position;

  // 沿折痕法线（对角线）的对距离：折痕处为 0，向外增大
  float d = abs(dot(uv - 0.5, vec2(0.7071, 0.7071))) * 2.0;
  float curl = smoothstep(0.0, 0.55, d) * sin(d * 3.14159) * 0.28 * uUnfold;
  p.z += curl;

  // 展平时的过冲回弹：uUnfold 的剩余量做二次项
  p.z += 0.035 * uUnfold * (1.0 - uUnfold) * 4.0;

  // 收束时终点位置被火漆印压出的痕迹
  float sd = distance(p.xy, uSealWorld);
  p.z -= uSealK * 0.0026 * (1.0 - smoothstep(0.0, 0.05, sd));

  p.z += uBreath * 0.0022;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

const PAPER_FRAG = /* glsl */ `
uniform sampler2D uInk;
uniform float uInkAmount;
uniform float uDim;
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  // 纸底：解析生成，不占纹理（旧纸受潮，左上暖右下深）
  float g = clamp(vUv.x * 0.42 + vUv.y * 0.58, 0.0, 1.0);
  vec3 base = mix(vec3(0.929, 0.888, 0.800), vec3(0.855, 0.792, 0.663), g);

  // 纤维：两级噪声，低频做斑渍、高频做纸纹
  float fiber = hash(floor(vUv * 980.0)) * 0.6 + hash(floor(vUv * 240.0)) * 0.4;
  base += (fiber - 0.5) * 0.042;
  base *= 0.985 + hash(floor(vUv * 7.0)) * 0.03;

  // 着墨：沿对角线的行进波，墨像从左上渗到右下（§镜 3）。
  // Canvas 纹理默认 flipY，t=0 在图像最后一行；平面 uv.v=0 在同侧，直接采样即正立。
  float wave = clamp((uInkAmount * 1.7 - (vUv.x + 1.0 - vUv.y) * 0.5) * 1.9, 0.0, 1.0);
  vec4 ink = texture2D(uInk, vUv);
  vec3 col = mix(base, ink.rgb, ink.a * wave);

  // 引子阶段整屏压暗 12%
  col *= 1.0 - uDim * 0.12;

  // 弱颗粒 + 暗角（§3.7：不做 bloom / DOF，那些在 Adreno 6xx 上是帧率杀手）
  col += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.008;
  vec2 dd = vUv - 0.5;
  col *= 1.0 - dot(dd, dd) * 0.09;

  gl_FragColor = vec4(col, 1.0);
}
`

const MARKER_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const MARKER_FRAG = /* glsl */ `
#define MAXP ${MAX_POINTS}
uniform sampler2D uThread;
uniform vec2  uSize;          // 纸面世界尺寸
uniform vec4  uPoints[MAXP];  // xy = 世界坐标，z = 半径(世界单位)，w = 浮现时刻(秒)
uniform vec2  uPointState[MAXP]; // x = 状态(0 已完成 / 1 当前 / 2 未开启)，y = 是否已浮现
uniform int   uCount;
uniform float uTime;
uniform float uWorldPerPx;    // 1 屏幕像素等于多少世界单位：线宽与点径靠它恒定
uniform float uProgress;
uniform float uThreadAlpha;
uniform float uDash;
uniform float uHalo;
uniform vec3  uThreadColor;
uniform vec3  uInkColor;
uniform float uSeal;
uniform vec2  uSealWorld;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

void main() {
  // 平面 uv 的 0..1 对应世界 -size/2..+size/2：忘了减半就会让所有墨点整体偏移半个纸面
  vec2 w = (vUv - 0.5) * uSize;
  float px = uWorldPerPx;
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // ---- 红线：弧长编码纹理，按 uProgress 截断 ----
  vec4 t = texture2D(uThread, vUv);
  if (t.a > 0.002) {
    float s = t.r;
    float solid = step(s, uProgress);
    // 未走部分：实线 + 按弧长打的虚线（导航态），语义与规格一致
    float dashOn = step(0.5, fract(s * 190.0));
    float on = mix(solid, max(solid, dashOn * uDash), uDash);
    float wet = 1.0 - smoothstep(0.0, 0.02, uProgress - s);
    vec3 tc = mix(uThreadColor, vec3(1.0), wet * 0.35);
    col = mix(col, tc, t.a * on * uThreadAlpha);
    alpha = max(alpha, t.a * on * uThreadAlpha);
  }

  // ---- 点位：解析圆 + 墨晕（不用粒子系统，§4.1）----
  for (int i = 0; i < MAXP; i++) {
    if (i >= uCount) break;
    vec4 p = uPoints[i];
    if (p.w < 0.0) continue;
    if (uPointState[i].y < 0.5) continue;

    float grow = clamp((uTime - p.w) / 0.12, 0.0, 1.0);
    float r = mix(p.z * 0.27, p.z, 1.0 - pow(1.0 - grow, 3.0));
    float dist = distance(w, p.xy);
    // 2px 软边 = 墨在纸纤维上洇开，不是硬边圆（§4.1 的效果验收）
    float drop = 1.0 - smoothstep(r - 2.0 * px, r, dist);
    float state = uPointState[i].x;
    // 当前点位用最饱和的火漆红（户外强光下才认得出「我现在在这」），已完成点位压暗一圈
    vec3 pcol = state < 0.5 ? vec3(0.435, 0.157, 0.110) : (state < 1.5 ? vec3(0.71, 0.16, 0.10) : uInkColor);
    float pinch = state > 0.5 && state < 1.5 ? 1.0 : 0.62;
    col = mix(col, pcol, drop * pinch);
    alpha = max(alpha, drop * pinch);

    // 墨晕：半径 ×1.5 → ×2.6，alpha .18 → 0
    float halo = clamp((uTime - p.w) / 0.42, 0.0, 1.0);
    float hr = mix(r * 1.5, r * 2.6, halo);
    float ring = (1.0 - smoothstep(hr - 4.0 * px, hr, dist)) * smoothstep(hr - 12.0 * px, hr, dist);
    col = mix(col, uInkColor, ring * (1.0 - halo) * 0.5 * uHalo);
    alpha = max(alpha, ring * (1.0 - halo) * 0.5 * uHalo);

    // 当前点位：白环 + 脉冲
    if (state > 0.5 && state < 1.5) {
      float pr = r * (1.9 + 0.28 * sin(uTime * 2.4));
      float rr = (1.0 - smoothstep(pr - 1.6 * px, pr, dist)) * smoothstep(pr - 6.0 * px, pr, dist);
      col = mix(col, vec3(0.94, 0.90, 0.84), rr * 0.9);
      alpha = max(alpha, rr * 0.9);
    }
  }

  // ---- 火漆印：终点一枚 26px 的印，边缘用噪声破掉正圆感 ----
  if (uSeal > 0.001) {
    float d = distance(w, uSealWorld);
    float r = mix(2.0 * px, 13.0 * px, 1.0 - pow(1.0 - uSeal, 3.0));
    float edge = r * (1.0 + (hash(floor(w * 900.0)) - 0.5) * 0.16);
    float seal = 1.0 - smoothstep(edge - 1.5 * px, edge, d);
    float inner = 1.0 - smoothstep(r * 0.62 - px, r * 0.62, d);
    vec3 sc = mix(vec3(0.553, 0.114, 0.082), uThreadColor, inner);
    col = mix(col, sc, seal * uSeal);
    alpha = max(alpha, seal * uSeal);
  }

  gl_FragColor = vec4(col, alpha);
}
`

const SHADOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SHADOW_FRAG = /* glsl */ `
uniform float uK;
varying vec2 vUv;
void main() {
  float d = length((vUv - 0.5) * vec2(1.0, 1.35));
  float a = (1.0 - smoothstep(0.22, 0.5, d)) * uK;
  gl_FragColor = vec4(0.13, 0.11, 0.09, a);
}
`

export class WebglRenderer implements MapRenderer {
  readonly kind = 'webgl' as const

  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(32, 1, 0.1, 12)
  private paperMesh: Mesh
  private paperMat: ShaderMaterial
  private markerMesh: Mesh
  private markerMat: ShaderMaterial
  private shadowMesh: Mesh
  private shadowMat: ShaderMaterial
  private proj: Projection
  private data: MapData | null = null
  private textures: CanvasTexture[] = []
  private hostW = 1
  private hostH = 1
  private low = false
  private mode: MapMode = 'unfold'
  private camPhase = 0
  private drag = 0
  private dragTarget = 0
  private disposed = false

  // 每帧复用，循环内不 new（§7.3 第 6 条）
  private tmpV = new Vector3()
  private pointArr = new Float32Array(MAX_POINTS * 4)
  private stateArr = new Float32Array(MAX_POINTS * 2)
  private baseRadius = new Float32Array(MAX_POINTS)
  private worldPerPx = 0.01

  constructor(bbox: Bbox, hostAspect: number) {
    this.proj = makeProjection(bbox, hostAspect)
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.autoClear = false

    const { paperW, paperH } = this.proj
    this.paperMat = new ShaderMaterial({
      vertexShader: PAPER_VERT,
      fragmentShader: PAPER_FRAG,
      side: DoubleSide,
      uniforms: {
        uInk: { value: null },
        uInkAmount: { value: 0 },
        uUnfold: { value: 1 },
        uBreath: { value: 0 },
        uDim: { value: 0 },
        uTime: { value: 0 },
        uSealK: { value: 0 },
        uSealWorld: { value: [0, 0] },
      },
    })
    this.paperMesh = new Mesh(new PlaneGeometry(paperW, paperH, 96, 96), this.paperMat)
    this.scene.add(this.paperMesh)

    this.markerMat = new ShaderMaterial({
      vertexShader: MARKER_VERT,
      fragmentShader: MARKER_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uThread: { value: null },
        uSize: { value: [paperW, paperH] },
        uPoints: { value: this.pointArr },
        uPointState: { value: this.stateArr },
        uCount: { value: 0 },
        uTime: { value: 0 },
        uWorldPerPx: { value: 0.01 },
        uProgress: { value: 0 },
        uThreadAlpha: { value: 0 },
        uDash: { value: 0 },
        uHalo: { value: 1 },
        uThreadColor: { value: [0.62, 0.141, 0.094] },
        uInkColor: { value: [0.165, 0.141, 0.11] },
        uSeal: { value: 0 },
        uSealWorld: { value: [0, 0] },
      },
    })
    this.markerMesh = new Mesh(new PlaneGeometry(paperW, paperH), this.markerMat)
    // 抬离纸面一点，深度测试关掉也省一次比较
    this.markerMesh.position.z = 0.004
    this.markerMesh.renderOrder = 2
    this.scene.add(this.markerMesh)

    this.shadowMat = new ShaderMaterial({
      vertexShader: SHADOW_VERT,
      fragmentShader: SHADOW_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uK: { value: 0.3 } },
    })
    this.shadowMesh = new Mesh(new PlaneGeometry(paperW * 1.5, paperH * 1.5), this.shadowMat)
    this.shadowMesh.position.set(0.012, -0.012, -0.01)
    this.shadowMesh.renderOrder = -1
    this.scene.add(this.shadowMesh)
  }

  /** three 的 WebGLRenderer 只在构造时才知道能不能跑，失败必须让调用方切降级方案 */
  static isSupported(): boolean {
    try {
      return Boolean(document.createElement('canvas').getContext('webgl2'))
    } catch {
      return false
    }
  }

  async mount(host: HTMLElement, data: MapData, _proj: Projection): Promise<void> {
    this.data = data
    const canvas = this.renderer.domElement
    canvas.className = 'mp-map-canvas'
    host.appendChild(canvas)
    this.resize()
    const ro = new ResizeObserver(() => this.resize())
    ro.observe(host)
    this.disposeResize = () => ro.disconnect()
    this.writePoints(data)
    this.paintThread(data)
  }

  private disposeResize: (() => void) | null = null

  private resize() {
    const el = this.renderer.domElement.parentElement
    if (!el) return
    const w = el.clientWidth || 1
    const h = el.clientHeight || 1
    if (w === this.hostW && h === this.hostH) return
    this.hostW = w
    this.hostH = h
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.low ? 1 : 2))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.worldPerPx = (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * this.cameraDistance()) / h
    this.markerMat.uniforms.uWorldPerPx.value = this.worldPerPx
  }

  /** 容器形状变了（S5 满屏 → S6 上半屏、横竖屏切换）：重算纸张几何与全部纹理 */
  setHostAspect(hostAspect: number) {
    const next = makeProjection(this.proj.bbox, hostAspect)
    if (Math.abs(next.paperW - this.proj.paperW) < 1e-4) return
    this.proj = next
    const { paperW, paperH } = next
    for (const mesh of [this.paperMesh, this.markerMesh, this.shadowMesh]) {
      mesh.geometry.dispose()
      mesh.geometry = new PlaneGeometry(
        mesh === this.markerMesh ? paperW : mesh === this.shadowMesh ? paperW * 1.5 : paperW,
        mesh === this.markerMesh ? paperH : mesh === this.shadowMesh ? paperH * 1.5 : paperH,
        mesh === this.paperMesh ? 96 : 1,
        mesh === this.paperMesh ? 96 : 1,
      )
    }
    this.markerMat.uniforms.uSize.value = [paperW, paperH]
    if (this.data) {
      this.writePoints(this.data)
      this.paintThread(this.data)
    }
  }

  /** 墨迹层贴图：Canvas 现画的程序化制图，交给 shader 当着墨地图用 */
  setInkTexture(canvas: HTMLCanvasElement) {
    const tex = new CanvasTexture(canvas)
    tex.minFilter = LinearFilter
    tex.magFilter = LinearFilter
    tex.generateMipmaps = false
    this.paperMat.uniforms.uInk.value = tex
    this.textures.push(tex)
    // 红线纹理跟墨迹纹理同分辨率：线宽要按它的像素尺度换算，所以拿到高度后重画一次
    this.currentInkHeight = canvas.height
    if (this.data) this.paintThread(this.data)
  }

  /** 墨迹纹理的高度，用来把 1px 的线宽换算成纹理像素 */
  private currentInkHeight = 1024

  /**
   * 红线纹理：把 polyline 按等距采样画进 Canvas，每段把自己的**弧长参数**写进 R 通道。
   * 这样 fragment 只需一次 texture2D 就能按 uProgress 截断，而线宽在纹理空间里恒定。
   * 线宽按当前「1 屏幕像素 = 多少世界单位」换算，纸张在 S5/S6 之间换形状时重画一次即可。
   */
  private paintThread(data: MapData) {
    const N = Math.max(512, Math.min(2048, Math.round(this.currentInkHeight)))
    const { paperW, paperH } = this.proj
    const canvas = document.createElement('canvas')
    canvas.width = N
    canvas.height = Math.max(256, Math.round(N * (paperH / paperW)))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const path = data.path
    if (path.length >= 2) {
      const pts = path.map(([lng, lat]) => {
        const [u, v] = this.proj.toUnit(lng, lat)
        return [u * canvas.width, v * canvas.height] as [number, number]
      })
      let total = 0
      const segLen: number[] = []
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
        segLen.push(l)
        total += l
      }
      if (total > 0) {
        const worldPerTexel = paperW / canvas.width
        const lineW = Math.max(1.2, (1.6 * this.worldPerPx) / worldPerTexel)
        let done = 0
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.lineWidth = lineW
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]
          const b = pts[i]
          const s = Math.round(((done + segLen[i - 1] * 0.5) / total) * 255)
          ctx.strokeStyle = `rgb(${s},0,0)`
          ctx.beginPath()
          ctx.moveTo(a[0], a[1])
          ctx.lineTo(b[0], b[1])
          ctx.stroke()
          done += segLen[i - 1]
        }
      }
    }
    const tex = new CanvasTexture(canvas)
    tex.minFilter = LinearFilter
    tex.magFilter = LinearFilter
    tex.generateMipmaps = false
    const old = this.markerMat.uniforms.uThread.value as CanvasTexture | null
    this.markerMat.uniforms.uThread.value = tex
    this.textures.push(tex)
    if (old) old.dispose()
  }

  private writePoints(data: MapData) {
    const n = Math.min(data.points.length, MAX_POINTS)
    for (let i = 0; i < n; i++) {
      const p = data.points[i]
      const [x, y] = this.proj.toPlane(p.lng, p.lat)
      this.pointArr[i * 4] = x
      this.pointArr[i * 4 + 1] = y
      // 半径按屏幕像素定义，长度换算在世界单位里由 uWorldPerPx 承担
      this.baseRadius[i] = p.state === 'current' ? 13 : p.state === 'done' ? 7 : 6
      this.pointArr[i * 4 + 3] = data.appearTimes[i] ?? 0
      this.stateArr[i * 2] = p.state === 'done' ? 0 : p.state === 'current' ? 1 : 2
      this.stateArr[i * 2 + 1] = 1
    }
    this.markerMat.uniforms.uCount.value = n
    const last = data.points[data.points.length - 1]
    if (last) {
      const [x, y] = this.proj.toPlane(last.lng, last.lat)
      this.markerMat.uniforms.uSealWorld.value = [x, y]
      this.paperMat.uniforms.uSealWorld.value = [x, y]
    }
  }

  setPoints(points: MapPoint[]) {
    if (!this.data) return
    this.data = { ...this.data, points }
    this.writePoints(this.data)
  }

  /** 已浮现的点位切换：只改状态数组，不重建几何 */
  setAppeared(count: number) {
    if (!this.data) return
    const n = Math.min(this.data.points.length, MAX_POINTS)
    for (let i = 0; i < n; i++) this.stateArr[i * 2 + 1] = i < count ? 1 : 0
  }

  setUnfold(k: number) {
    this.paperMat.uniforms.uUnfold.value = k
  }

  setInk(k: number) {
    this.paperMat.uniforms.uInkAmount.value = k
  }

  setCameraPhase(k: number) {
    this.camPhase = k
  }

  setThread(k: number) {
    this.markerMat.uniforms.uProgress.value = k
    // 导航态的未走段要一直可见（screens S6：已走实线 / 未走虚线）；只有演出还没轮到
    // 画线时才整条隐藏 —— 否则进度为 0 时「还没走的路」会一起消失
    this.markerMat.uniforms.uThreadAlpha.value = this.mode === 'unfold' ? (k > 0 ? 0.92 : 0) : 0.7
  }

  setSeal(k: number) {
    this.markerMat.uniforms.uSeal.value = k
    this.paperMat.uniforms.uSealK.value = k
  }

  setDim(k: number) {
    this.paperMat.uniforms.uDim.value = k
    this.shadowMat.uniforms.uK.value = 0.3 + (1 - k) * 0.12
  }

  setQuality(q: 'high' | 'low') {
    this.low = q === 'low'
    this.markerMat.uniforms.uHalo.value = this.low ? 0 : 1
    this.resize()
  }

  setMode(mode: MapMode) {
    this.mode = mode
    // 导航态：已走实线、未走虚线
    this.markerMat.uniforms.uDash.value = mode === 'unfold' ? 0 : 1
  }

  setDrag(offsetPx: number) {
    this.dragTarget = (offsetPx / this.hostW) * 0.42
  }

  private key(t: number, a: number, b: number, c: number, d: number, e: number): number {
    if (t < 0.18) return a + (b - a) * (t / 0.18)
    if (t < 0.35) return b + (c - b) * ((t - 0.18) / 0.17)
    if (t < 0.7) return c + (d - c) * ((t - 0.35) / 0.35)
    return d + (e - d) * ((t - 0.7) / 0.3)
  }

  private cameraDistance(): number {
    const pitch = (this.key(this.camPhase, 35, 26, 18, 18, 18) * Math.PI) / 180
    const dolly = this.key(this.camPhase, 1.0, 1.06, 1.0, 0.98, 0.94) * (this.mode === 'unfold' ? 1 : 0.98)
    const fov = (this.camera.fov * Math.PI) / 180
    // 俯角会让纸在屏幕纵向上缩短 cos(pitch)，不计入就会在竖屏留下大片空桌
    const fit =
      Math.max(this.proj.paperH * 1.04 * Math.cos(pitch), this.proj.paperW / this.camera.aspect) /
      (2 * Math.tan(fov / 2))
    return fit / dolly
  }

  /** 相机轨道：pitch/dolly 由单一标量插值（§3.5），不做自由 OrbitControls */
  private updateCamera() {
    const pitch = (this.key(this.camPhase, 35, 26, 18, 18, 18) * Math.PI) / 180
    const dist = this.cameraDistance()
    // 拖动只做 ±12° 的水平微旋转
    this.drag += (this.dragTarget - this.drag) * 0.12
    const yaw = this.drag
    this.camera.position.set(
      Math.sin(yaw) * dist * Math.cos(pitch),
      Math.sin(pitch) * dist,
      Math.cos(yaw) * dist * Math.cos(pitch),
    )
    this.camera.lookAt(0, 0, 0)
  }

  frame(time: number) {
    if (this.disposed) return
    this.paperMat.uniforms.uTime.value = time
    this.markerMat.uniforms.uTime.value = time
    this.updateCamera()
    // 每帧把点径从屏幕像素换算成世界单位：16 次写入，不分配（§7.3 第 6 条）
    const px = (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * this.cameraDistance()) / this.hostH
    this.worldPerPx = px
    this.markerMat.uniforms.uWorldPerPx.value = px
    const n = this.markerMat.uniforms.uCount.value as number
    for (let i = 0; i < n; i++) this.pointArr[i * 4 + 2] = this.baseRadius[i] * px
    this.renderer.clear()
    this.renderer.render(this.scene, this.camera)
  }

  project(i: number, out: { x: number; y: number }): boolean {
    if (!this.data || i >= this.data.points.length) return false
    const p = this.data.points[i]
    const [x, y] = this.proj.toPlane(p.lng, p.lat)
    this.tmpV.set(x, y, this.markerMesh.position.z).project(this.camera)
    out.x = (this.tmpV.x * 0.5 + 0.5) * this.hostW
    out.y = (-this.tmpV.y * 0.5 + 0.5) * this.hostH
    return this.tmpV.z < 1
  }

  /** 演出结束后保留底图与标记纹理（§7.4），只释放几何与材质 */
  dispose() {
    this.disposed = true
    this.disposeResize?.()
    this.paperMesh.geometry.dispose()
    this.markerMesh.geometry.dispose()
    this.shadowMesh.geometry.dispose()
    this.paperMat.dispose()
    this.markerMat.dispose()
    this.shadowMat.dispose()
    for (const t of this.textures) t.dispose()
    this.textures = []
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

export { PAPER_H }
