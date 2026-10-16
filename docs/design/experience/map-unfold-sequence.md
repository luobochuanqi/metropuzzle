# 地图展开序列：电影分镜级技术规格

> 上游：`design/experience/design-philosophy.md` §2（五拍中的第②拍「契约」）、§4（动效动机）
> 依赖：`design/experience/design-system.md` §1、§3、§4（色值 / 材质 / 曲线与时长 token）
> 本文件的验收标准：工程师照此可实现，无需再问任何几何、时间、性能预算问题。

---

## 0. 这一幕在讲什么

**一句话**：用户签下契约（`<ClaimSeal>` 盖章）之后，一张牛皮纸地图从一条折痕里被吹开、压平，其上依次浮现实地点位与名称，全部就位后，一条红线从起点逐个串起所有点位，最后在终点位置烧出一枚火漆印，然后整张纸「被收好」交给用户开始探索。

**它在叙事上解决的问题**（这决定了每一个技术决策）：

| 问题 | 这一幕的回答 |
| --- | --- |
| AI 已经知道全部路线了，为什么用户还觉得神秘？ | 因为路线是**被展开**的，用户亲眼看到它长出来，但**点位名称按难度延迟出现**（见 §4.3），前面的点位先告知，后面的仍旧模糊 |
| 用户等了 10-20 秒的生成，凭什么不烦？ | 生成与展开是两幕连贯的演出（§2 的 `drafting` 阶段把 Agent 的工作可视化），用户等待时一直在看东西在动，且动的都是他要的东西 |
| 探险的仪式感从哪来？ | 从「一张纸被摊开」这个真实的物理动作。不是淡入，不是缩放的卡片 |

**总时长**：**6.4 秒**（含入场 0.6s）。这是有依据的选择：PRD §6.1 要求路线生成 ≤15 s，生成结束后用户已经被吊足胃口，此时 6.4 s 的演出不会被嫌长（远低于生成耗时）；同时 6.4 s 足够容纳 9 个可辨识的节拍而不显拖沓。可跳过，跳过时压到 0.9 s（§2.10）。

---

## 1. 时间轴总表

以「盖章完成」为 `t = 0`。所有时间是**计划时长**，实际以动画时钟为准（不是 `setTimeout` 串联，见 §5.1）。

| # | t | 时长 | 画面 | 音频（可选，Demo 用） | 可跳过 |
| --- | --- | --- | --- | --- | --- |
| 0 | 0.00 | 0.60 s | **引子**：印章压下的余震传遍全屏，纸面从现有界面「吸气」变暗 12%，四周浮起四角折痕 | 低频闷响（衬垫） | ✓ |
| 1 | 0.60 | 0.90 s | **开箱**：一个沿对角线的折痕裂口出现，纸从裂口向两侧「被风撑开」，三维中卷曲的纸逐步变平 | 纸张摩擦（短） | ✓ |
| 2 | 1.50 | 0.70 s | **压平**：纸张平面完成，边缘出现轻微回弹（过冲 ≤3%），相机从 35° 俯角降到 18° 俯角，阴影投到桌面 | 轻「啪」 | ✓ |
| 3 | 2.20 | 0.55 s | **着墨**：比例尺、指北针、辖区轮廓、街道网从极淡（alpha .06）渐显至 alpha .38，像墨渗进纸里 | 无 | ✓ |
| 4 | 2.75 | 0.30 s | **首点浮出**：起点位置墨滴落下（一个 6px 墨点在 120 ms 内扩散到 22px），同时该点位的**名称牌**从纸下"抽"出 | 一声清脆的点 | ✗（起点必显） |
| 5 | 3.05 | 1.35 s | **点位依次浮现**：其余点位每 0.16 s 一个，沿真实动线顺序（不是随机），每个落点伴随一圈极弱墨晕（半径 22→34px，alpha .18→0） | 每点一声，音高按序号递升 | ✓ |
| 6 | 4.40 | 1.20 s | **红线绘制**：从起点开始，沿路网折线逐段绘制，红线上叠加一层「墨未干」的高光扫过；到每个已浮现点位时，该点位的火漆点被红线「点亮」放大 8% 后回落 | 一条连续的低频滑音（0.9 s） | ✓ |
| 7 | 5.60 | 0.50 s | **收束**：红线到达终点，终点位置烧出一枚小火漆印，网点微微下沉 1.5px（纸被压出痕迹），整张纸有 2px 的呼吸位移 | 盖章闷响 | ✓ |
| 8 | 6.10 | 0.30 s | **交棒**：相机拉升 8%，顶部浮出契约标题与 `第 1 处 / 共 6 处`，底部吸附行动条升起（`--dur-3`） | 无 | ✗ |

**总长 6.40 s。**

### 1.1 节拍之间的「必须可插入点」

以下三个时刻是**安全可打断点**，被跳过或用户点击时必须从这里收束，不允许在节拍中途硬切：

- `t = 2.20`（纸已展开，尚未着墨）→ 跳到节拍 5 结束态
- `t = 4.40`（点位全部浮现，红线未画）→ 红线改为一次性绘出（`--dur-5` 压缩为 200ms）
- `t = 5.60`（红线已画完）→ 直接收束

### 1.2 与前序「生成可视化」的衔接

盖章之后的**生成过程本身是演出的第一幕**（`design-philosophy.md` §2 第②拍的「看 Agent 干活」）。生成期间画面上不是转圈，而是：

| 生成阶段 | 界面表现（纸境） | 时长量级 |
| --- | --- | --- |
| 拆解意图 | 契约条款逐条被红笔勾画，右侧出现「主题：历史人文 / 时长：半日 / 交通：步行」的核对标记 | 0.8-2 s |
| 检索地点库 | 纸面右下角浮出一叠薄薄的档案卡（每张一个候选点位），快速翻动，大部分被划掉 | 1-4 s |
| 串联动线 | 被保留的档案卡在桌面上被拖动、试排，出现、撤回、再排（**允许看到「反复」**，这是真实感的关键，不要做成一条顺滑的动画） | 2-6 s |
| 谜题生成 | 已排好的点位卡边缘出现手写批注（`--font-hand`） | 2-5 s |
| 校验 | 一把角尺扫过整条动线，检查里程与折返 | 0.5-1.5 s |

**为什么展示「反复」**：调研里最有力的证据是 PolisSH2 的策划历时约三个月、9 人团队反复讨论修改，且「百分之七八十的工作都在剧情逻辑部分」（`p2` §1.1）。我们要压缩的是时间，不是过程的真实感。用户看到 AI 在试排与撤回，才会相信这真的是一份为他的条件定制的契约，而不是一次模板替换。**这是本产品对「AI 生成」这件事最重要的表达。**

---

## 2. 分镜脚本（逐镜）

### 镜 0 · 引子（0.00-0.60 s）

```
构图：整屏，视角正对纸面（相机 pitch 35°，fov 32°）
纸：过曝态 → 正常
```

- 印章按下的瞬间，一枚 `radial-gradient` 的浅涟漪从印章中心以 `--ease-press` 扩散到全屏（半径 0→140%），持续时间 0.5 s，叠在现有 DOM 上（CSS 层，`Z.toast` 之下）。
- 纸面整体 `filter: brightness(0.88)`，0.6 s 内回到 1.0。
- 画布四角浮出 2px 的折痕线（`--paper-edge`，alpha 0→.6），提示「这是一张纸」。
- **动机**：反馈。确认盖章这个动作真的发生了。

### 镜 1 · 开箱（0.60-1.50 s）

```
几何：单面 PlaneGeometry(1.6, 1.1, 96, 96)，沿对角线折痕卷起
相机：pitch 35° → 26°，dolly 1.0 → 1.06
```

- 纸张初始状态是一张**对角卷曲的曲面**（顶点位移由 `curl` 函数控制：沿折痕法线的距离 `d`，位移 `y = 0.28 * smoothstep(0,0.5,d) * sin(d*π)`，幅度随 `uProgress` 从 1 衰减到 0）。
- 折痕位置固定在纸面 `uv = (0.5, 0.5)` 对角线上，模拟「对折后展开」。
- 同时纸张向两侧撑开：`mesh.scale.x` 从 0.86 → 1.0（`--ease-paper`），让「被风吹开」有横向占比。
- 顶点位移**必须在顶点着色器里做**，不能在 JS 里逐帧改 `geometry.attributes.position`（96×96 = 9216 个顶点，逐帧 CPU 写入会在中低端机上直接掉帧）。
- **动机**：叙事。「一张纸被摊开」。

### 镜 2 · 压平（1.50-2.20 s）

- 顶点位移衰减到 0，平面完全展平，带一次 `--ease-press` 的过冲（最大 3% 的 z 方向鼓包再回落），模拟纸张回弹。
- 相机 pitch 26° → 18°，dolly 1.06 → 1.0（`--ease-paper`，`--dur-4`）。
- **伪阴影**：纸张下方渲染一个 `PlaneGeometry` 的软阴影面（`radial-gradient` 贴图，`shadow-2` 色），随平展程度从 α.30 增至 α.42，略微偏离纸面中心 4px，暗示光源在左上。
- **动机**：状态迁移。从未就绪到就绪。

### 镜 3 · 着墨（2.20-2.75 s）

- 底图内容（比例尺 / 指北针 / 辖区轮廓 / 街道网 / 河流）以 `uInk` 从 0 → 1 淡入，映射到 alpha `.06 → .38`。
- 着墨不是均匀淡入：用**沿对角线方向的行进波**（`uInk` 乘以一个沿 `uv.x+uv.y` 的 smoothstep 窗口），让墨像从左上角渗到右下角。这比整体淡入便宜且好看得多。
- 街道网是**预烘焙的 Canvas 纹理**（见 §4.2），不是矢量实时绘制。
- **动机**：叙事。「图纸被墨浸出来」。

### 镜 4 · 首点浮出（2.75-3.05 s）

```
一个点位 = 墨点（Shader 圆）+ 名称牌（DOM）+ 定位环（Shader 圆环）
```

- **墨滴**：在起点的经纬度映射位置，一个半径 6px 的点在 120 ms 内扩到 22px。用 shader 里的一个 `uDropProgress` 参数控制单个点的 `smoothstep(edge)` 边缘（边缘宽度 4px，模拟墨在纸纤维上的洇开，**不是硬边圆**）。
- **名称牌**：一个 DOM 元素（`<PointCard>` 的紧凑态），从纸面下方 `translateY(12px) scale(.94)` 到 `0 / 1`，`--ease-ink`，`--dur-3`。**名称牌必须是 DOM，不是 3D 里的文字**：原因见 §4.5（中文 WebGL 文字渲染成本与清晰度都不可接受）。
- **动机**：层级。把注意力引到第一个也是唯一一个确定的信息上。

### 镜 5 · 点位依次浮现（3.05-4.40 s）

- 剩余点位每 **0.16 s** 一个（`--ease-ink` 每个的入场 `--dur-2`），**按红线顺序**而不是空间顺序。顺序本身就是信息。
- 每个点位出现时投一圈墨晕：半径 22 → 34px、alpha .18 → 0，`--dur-4`。墨晕做在同一个 shader pass 里（环形函数），用 `uHaloOrigin` 与 `uHaloTime` 驱动，避免每个点一个 Geometry。
- **0.16 s 的间隔是有上下限的**：若点位数 ≥ 8，间隔压缩到 `min(0.16, 1.35/(n-1))` 秒，总时长封顶 1.35 s，避免长路线把这一幕拖到 2 秒以上。
- **名称延迟规则**（隐藏/揭示纪律，`design-philosophy.md` §3.1）：
  - 第 1 处：镜 4 立即显示名称与区域。
  - 第 2 处：显示名称，区域隐去，显示「约 800 m 外」。
  - 第 3 处及以后：只显示墨点与序号，名称为**模糊块**（`filter: blur(6px)`），并在牌上写「未开启」。
- **动机**：叙事。路是一段一段显现的，不是一次性给的。

### 镜 6 · 红线绘制（4.40-5.60 s）

- 红线是**沿真实路网折线**绘制，不是两点直线（技术方案见 §4.4）。
- 绘制进度 `uProgress` 从 0 → 1，**线性**（`design-system.md` §4.2：红线代表真实里程，必须匀速）。
- 红线顶端有一个 1.6px 的「笔尖」亮点（alpha .55），绘制结束后 200 ms 内淡出。
- 红线绘制到某个点位时触发该点的「点亮」：火漆点半径 ×1.08 再回落（`--ease-press`，160 ms）。
- 已绘制的红线会留下一条极弱的湿润高光（沿法线 1px 的白色 alpha .12），在绘制完成后 600 ms 内淡出。
- **动机**：叙事。「这条路即将发生」，且速度表达里程。

### 镜 7 · 收束（5.60-6.10 s）

- 红线抵达终点，终点位置烧出一枚 26px 的火漆印（材质规格见 `design-system.md` §3.4），出现方式是「从中心向外扩 + alpha 从 .5 到 1」（`--ease-press`，320 ms）。
- 该位置的纸面轻微下沉：在 shader 里对 `uSealPos` 附近 40px 范围内加一个负向 z 偏移（最多 1.5px），模拟纸被压出痕迹。
- 全纸有一次 2px 的呼吸位移（`--ease-measure`，一趟），然后静止。
- **动机**：反馈 + 状态迁移。路线完成了，且是被"盖"上的。

### 镜 8 · 交棒（6.10-6.40 s）

- 相机 dolly 1.0 → 0.94（拉远 8%），让纸在画面里留出上下留白给 DOM 层。
- 顶部契约标题（`<h1>`，`--fs-title`，宋体 900）与进度（`第 1 处 / 共 6 处`，mono）淡入（`--ease-ink`，`--dur-3`）。
- 底部行动条自下升起（`translateY(100%) → 0`，`--ease-paper`，`--dur-3`），主按钮为「前往第 1 处」。
- 首屏的焦点环落在主按钮（键盘用户直接可操作）。
- **动机**：层级。把用户从「看」交接到「做」。

### 2.10 跳过行为

- 任何时刻点击「跳过演出」（右上角，`--fs-label`，`Z.mapOverlay` 之上）或按下 `Esc` / 双指下滑：
  - 相机直接到镜 8 终态（`--dur-4` 内插值到终值，不做硬切）
  - 纸张几何直接到平面态
  - 红线一次性绘出（200 ms 线性）
  - 所有点位名称按 §镜5 的延迟规则**立刻**决定显示或模糊（不改变信息规则，只改变节奏）
  - 总补偿时长 **0.9 s**
- 跳过是**记住**的：档案页有「下次跳过地图展开」开关。

---

## 3. 3D 实现方案论证

### 3.1 选型比较

| 方案 | 纸张形变 | 红线绘制 | 中文文字 | 移动端体积 | 结论 |
| --- | --- | --- | --- | --- | --- |
| **Three.js + 自定义 shader** | 顶点着色器自由控制 | shader 沿路径参数绘制 | 需 DOM 叠加 | 见 §3.2 | ✅ **采用** |
| CSS 3D transform | 只能做平面旋转/透视，无法做卷曲 | SVG `stroke-dashoffset` 可以 | 原生完美 | 0 | ✅ **作为降级方案**（§6） |
| Canvas 2D | 需 CPU 逐帧算，96×96 网格在低端机必掉帧 | 可以 | 可以（但排版能力弱） | 0 | ❌ 拒绝（性能与 §6 的 CSS 方案覆盖同一场景） |
| Pixi.js | 无 3D 网格形变 | 可以 | 好 | ~120 KB gz | ❌ 拒绝（为一个效果引入一整套运行时） |
| Babylon.js | 支持 | 支持 | 需额外字体系统 | 显著大于 three | ❌ 拒绝（比 three 重且我们只用其中 5% 的能力） |

**结论**：主方案 Three.js，降级方案纯 CSS 3D + SVG（**不引入 Canvas 2D 中间态**，那是多余的第三套代码）。

### 3.2 包体积（实测，非估算）

2026-10-17 从 npm 取 `three@0.186.1` 实测：

| 文件 | 原始 | gzip -9 |
| --- | --- | --- |
| `build/three.module.js` | 662,772 B | **130,745 B** |
| `build/three.core.js` | 1,458,113 B | **286,358 B** |
| `three.webgpu.js`（**不使用**） | 2,284,850 B | 未压缩测（引入即为灾难） |

事实说明：`three.module.js` 会 `import` 自 `three.core.js`（实测文件内 2 处 `from './three.core.js'`），所以**未 tree-shake 的裸引入 = 两者之和，原始 2.09 MB / gzip 约 417 KB**。这个数字不能上线。

因此硬要求：

1. **必须走 tree-shaking 构建**（Vite 生产构建）。本场景用到的能力清单（封顶）：
   - `WebGLRenderer`、`Scene`、`PerspectiveCamera`、`OrthographicCamera`
   - `PlaneGeometry`（纸张，1 个）
   - `ShaderMaterial`（纸张材质、点位与红线层，2-3 个）
   - `TextureLoader` / `CanvasTexture`（底图烘焙、纸纹）
   - 数学模块 `Vector2/3`、`Quaternion`、`Matrix4`
   - **不用**：`WebGPURenderer`、`three.webgpu`、任何 `Loader`（GLTF/FBX/OBJ）、任何后处理（`EffectComposer`/`UnrealBloomPass`）、任何控制器（`OrbitControls` 我们自己写 60 行）、`Sprite`、`TextGeometry`、`Raycaster`（命中测试走 DOM 层，见 §4.5）
2. **tree-shaken 目标**：`≤ 180 KB gzip`（引入 three 全部核心 + 我们的场景代码 + R3F 可选）。验收方式：生产构建产物中单独统计 chunk 体积，写入 CI 门禁。若超出，第一刀砍 `@react-three/fiber`（改用命令式 `WebGLRenderer`，本场景只有一个画布、无嵌套场景树，R3F 的收益很小）。
3. **懒加载**：地图 chunk `dynamic import()`，只在 `mode !== 'preview'` 或用户进入契约后加载。社区货架的预览态用**静态 WebP 底图**，不加载 three。
4. **不引入** `@react-three/drei`（体积远超收益：我们的场景没有任何光源、材质、辅助物需求，全部走自定义 shader + 平铺光照）。

### 3.3 场景图

```
Scene
├─ paperGroup                    // 纸张：唯一承载形变的网格
│   └─ paperMesh                 // PlaneGeometry(1.6, 1.1, 96, 96) + ShaderMaterial(uPaper)
│       ├─ 底图纹理（Canvas 烘焙：街道网/河流/轮廓/比例尺）
│       ├─ 纸纤维纹理（128×128 feTurbulence，tile 12×8）
│       └─ uniforms: uTime uUnfold uInk uThreadProgress uDropProgress
│                    uHaloOrigin uHaloTime uSealPos uPoints[N]
├─ shadowPlane                   // 伪阴影（不用阴影贴图）
├─ markerGroup                   // 点位与红线：独立 pass，与纸张分开
│   └─ markersMesh               // 全屏 quad + ShaderMaterial(uMarkers)
│       └─ 在一张 1024×1024 的 rt 上按经纬度绘制所有墨点与红线
└─ 相机：PerspectiveCamera(fov 32, near .1, far 8)
```

**关键决策：点位与红线画在独立的「标记层」而不是纸张网格上。** 理由：

- 红线的线宽必须**屏幕空间恒定**（1.6px 视觉粗细，不随相机拉远变细）。如果画在纸张 mesh 上，线宽会跟着透视缩小，溜到手机上就看不见了。
- 标记层用 `OrthographicCamera` + 全屏 quad，红线在纹理空间里绘制，靠 `uProgress` 截断。这样线宽、抗锯齿、端帽都是完全可控的。

**纹理空间与经纬度的映射**：点位经纬度 → Web Mercator 归一化 → `uv ∈ [0,1]²`。**必须用 Mercator，不能用线性 lat/lng**：上海范围内线性映射造成的形变虽小（纬度 31°，cos ≈ 0.857），但会让红线与底图街道网的相对位置错开 1-2px，在 3 km 尺度上肉眼可见。

### 3.4 顶点形变（镜 1-2）的 shader 关键段

```glsl
// vertex
uniform float uUnfold;   // 1 = 完全折叠态, 0 = 平面
uniform vec2  uFoldDir;  // 折痕法线方向，取对角线 (0.707, 0.707)
varying vec2  vUv;

void main() {
  vUv = uv;
  vec3 p = position;

  // 到折痕的对角距离（0 在折痕上，越大越远离折痕）
  float d = abs(dot(uv - 0.5, uFoldDir)) * 2.0;

  // 卷曲：位移在折痕附近为 0，向外按 sin 起伏，幅度受 uUnfold 控制
  float curl = smoothstep(0.0, 0.55, d) * sin(d * 3.14159) * 0.28 * uUnfold;
  p.z += curl;

  // 展平时的过冲回弹（uUnfold 的剩余量做二次人声）
  p.z += 0.03 * uUnfold * (1.0 - uUnfold) * 4.0;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
```

`uUnfold` 由 JS 侧用动画时钟驱动 `1 → 0`，曲线为 `--ease-paper`（`design-system.md` §4.1）。**曲线把时间映射为参数，shader 只负责参数到几何。** 这样换曲线不用改 shader。

### 3.5 相机轨道

不做自由的 `OrbitControls`（户外单手场景下误触严重，且用户不需要环视）。相机只有一条**预定义轨道**，由单一标量 `uCamPhase ∈ [0,1]` 驱动：

| uCamPhase | pitch | dolly | 说明 |
| --- | --- | --- | --- |
| 0.00 | 35° | 1.00 | 镜 0 结束 |
| 0.18 | 26° | 1.06 | 镜 1 |
| 0.35 | 18° | 1.00 | 镜 2 结束 |
| 0.70 | 18° | 0.98 | 镜 5 结束（微推近，看点位） |
| 1.00 | 18° | 0.94 | 镜 8 |

- 曲线：`--ease-paper`。由 `uCamPhase` 插值计算 `camera.position` 与 `lookAt`，不使用 tween 库。
- 用户可以用**单指拖动做 ±12° 的水平微旋转**（有阻尼，`--ease-paper`，松手回中 40%）。仅此一项交互，不允许缩放与俯仰（防止用户把地图转进死角）。

### 3.6 光照

**不用任何光源。** 全部用：
- 纸张着色：`uPaper` 里用一个固定的左上方向光项（`dot(normal, lightDir)` 的简单 Lambert，`lightDir = normalize(vec3(-0.4, 0.7, 0.6))`）+ 纸纹纹理。
- 点的墨滴：纯 emissive（无光照），因为墨是吸光的，不是反光的。
- 阴影：伪阴影平面（§镜 2），不用 `ShadowMap`（`shadowMap` 开启会显著增加移动端开销，且我们的场景只有两个平面，深度图毫无收益）。

### 3.7 后处理

只做一件：**色差与胶片颗粒的极弱叠加**，用来让纸张接缝处不显"数码感"。

- 不用 `EffectComposer`（体积与一个额外渲染目标）。做法是在 `uPaper` 的 fragment 末尾直接加：
  - 极弱的蓝噪（`hash(gl_FragCoord.xy + uTime)` 乘 0.008）
  - 屏幕边缘 2% 的暗角
- **不开启** bloom / DOF / 任何需要多处采样的效果（在 Adreno 6xx 上这些是明确的帧率杀手）。

---

## 4. 四个核心效果的技术方案

### 4.1 墨滴浮现

不用粒子系统（`Points` + `BufferGeometry` 的成本和视觉质量都不划来）。做法是**在标记层 shader 里用解析圆**：

```glsl
// fragment（标记层，1024×1024 rt 空间）
// uPoints: vec3[N] = (x, y, appearTime)
float dropMask(vec2 p, vec2 c, float r, float appear) {
  float t = clamp((uTime - appear) / 0.12, 0.0, 1.0);
  float r2 = mix(r * 0.27, r, easeOutCubic(t));       // 6px -> 22px
  float d  = distance(p, c);
  return 1.0 - smoothstep(r2 - 2.0, r2, d);           // 2px 软边 = 墨洇
}
```

- 单个 `for` 循环遍历点位数（最多 12，常量循环展开即可，移动端 GPU 对这种小循环毫无压力）。
- **墨晕**同函数，只是反向（半径扩大、alpha 衰减）。
- 效果验收：边缘必须是**软边**（2px）。硬边圆看起来是"贴纸"，不是"墨"。

### 4.2 底图纹理烘焙

街道网/河流/辖区轮廓**不在运行时算**，而是：

1. 构建期用一份轻量 GeoJSON（上海市中心区主干路网 + 黄浦江/苏州河 + 行政区界，简化到 `simplify(0.0008)`）在 Node 里用 `canvas` 绘制成 **2048×2048 的 WebP**（单张目标 ≤ 260 KB，质量 78）。
2. 运行时 `createImageBitmap` 解码，作为 `CanvasTexture`。
3. 纸纤维纹理单独一张 **128×128 tileable PNG**（目标 ≤ 8 KB）。

**为什么是 2048 而不是 4096**：在 3× DPR 的手机上，纸张在屏幕上最多占 ~1200 CSS px 宽，即 ~3600 物理像素；但底图只需要承载街道网的**可辨识度**，不需要像素级锐利（纸张本身有纹理与透视）。2048 在实际观感上与 4096 无差别，但纹理解码时间与显存占用降到 1/4。这是明确的取舍，写进注释。

**降级**：若 WebP 解码失败（旧 WebView），回退到 1024 的 JPEG（≤ 120 KB）。

### 4.3 点位名称的浮现（DOM 同步）

**中文不能画在 WebGL 里。** 理由：

- `TextGeometry`/SDF 字体方案对 CJK 需要在图集里预生成数千字形，体积与内存都不可接受。
- Canvas 绘制文字再贴图，在 3D 透视下会模糊，且在 3× DPR 上需要极大画布。
- 更重要的：文字必须可选中、可读屏、可被浏览器缩放（无障碍基线）。

**方案：DOM 覆盖层 + 逐帧位置投影。**

```ts
// 每帧（或每 2 帧，见 §5.3）把点位经纬度投影到屏幕坐标，写到 CSS 变量
const v = mercatorToVec3(point.lng, point.lat);
v.project(camera);
el.style.setProperty("--px", `${(v.x * 0.5 + 0.5) * w}px`);
el.style.setProperty("--py", `${(-v.y * 0.5 + 0.5) * h}px`);
```

```css
.map-label {
  position: absolute;
  transform: translate3d(var(--px), var(--py), 0) translate(-50%, -100%);
  will-change: transform;   /* 只在这一个属性上 */
}
```

约束：

- 名称牌的 DOM 数量 = 点位数（≤ 12），极少，无性能问题。
- **不用 `useState` 存位置**（`skill://design-taste-frontend` §3.B）：直接写 CSS 变量，绕开 React 渲染。
- 名称牌的入场动画由 CSS class 触发（由时间轴在对应时刻添加 `data-appeared`），与 WebGL 的点位浮现**用同一个时间轴**驱动，避免两套节奏对不上。
- 名称牌的 z 序按 `v.z` 排序（近的在前），每帧更新 `style.zIndex`（≤ 12 个元素，可接受）。

### 4.4 红线绘制

红线**不是**在两点间画直线，而是沿**真实路网**折线。取路径的方式：

- 路线数据由 Agent 层输出，含每个点位的经纬度与**段间 polyline**（`mcp-integration` 与 Agent 文档定义的数据契约；本层只消费）。
- 若 Agent 未提供 polyline，前端降级为**沿底图路网的最短路径**（在构建期预计算的邻接表上跑一次 A*，图规模 ~3000 节点，单次 < 8 ms，可在 Worker 里做）。这是兜底，不是主路径。
- 绘制方式：把整条 polyline 采样为等距点表（间隔 2px 屏幕空间），在标记层 shader 里按 `uProgress` 截断：

```glsl
// 每个采样点携带一个沿弧长的归一化参数 s（作为顶点属性）
// fragment
float threaded = step(vS, uProgress);          // 该段是否已绘制
float w = 1.6 / uTexelScale;                   // 屏幕空间恒定 1.6px 转纹理空间
float line = 1.0 - smoothstep(w * 0.5, w, distToPolyline(vUv));
float alpha = line * threaded * uThreadAlpha;
```

- **端帽**：绘制前沿用一个半径为 `w*0.5` 的圆帽；因为截断处落在采样点之间，用 `smoothstep` 在 `uProgress` 附近 0.004 的窗口内软化，避免出现锯齿状的"半段"。
- **起点与已过点位**的圆点也在同一 shader 里画（半径按 `uProgress` 判定是否点亮）。
- 用 `--linear` 推进（§2 镜 6）：`uProgress = clamp((t - 4.40) / 1.20, 0, 1)`。

### 4.5 命中测试

**不使用 `Raycaster`。** 点位名称牌已经是 DOM 元素，点击直接绑在 DOM 上（`onClick` → `onPointSelect`）。3D 层 `pointer-events: none`。这省掉整个射线求交子系统，也天然让点位的点击区域符合 a11y 的最小尺寸要求（≥ 44px）。

---

## 5. 运行时架构

### 5.1 单一时间轴，不做 setTimeout 串联

```ts
type Beat = {
  id: string;
  start: number;      // 秒
  dur: number;
  ease?: [number, number, number, number];   // 取 design-system §4.1 的四条
  apply: (k: number) => void;                 // k = 已缓动的 0..1
};
```

- 一个 `requestAnimationFrame` 主循环，用 `performance.now()` 得出 `t`，对每个 beat 计算 `k` 并调用 `apply`。
- **所有**视觉（shader uniform、相机、CSS 变量、DOM class）都由这同一循环驱动。**禁止**用 `setTimeout`/`setInterval` 编排演出（设备卡顿时会漂移，且无法暂停/跳过/恢复）。
- 循环内不触碰 React state（`skill://design-taste-frontend` §5.D）：uniform 写对象属性、DOM 写 `style.setProperty`。
- 循环严格可清理：组件卸载 / 页面隐藏（`visibilitychange`）时 `cancelAnimationFrame`；`apply` 闭包持有的一切在 `dispose()` 里释放（`renderer.dispose()`、`geometry.dispose()`、`material.dispose()`、`texture.dispose()`）。
- 页面失焦时暂停并记 `t`，回来时**继续**（不追赶），避免用户切回来看见演出已跳到结尾。

### 5.2 帧率与自适应

- 目标 60 fps，可接受下限 30 fps。
- 启动后前 1.2 s 采样帧率：若均值 < 40 fps → **自动降档**（`design-philosophy.md` §4.1）：
  1. `renderer.setPixelRatio(min(dpr, 1.5))` → `1.0`
  2. 关闭纸张的软过冲与墨晕（减少 shader 分支）
  3. 相机运动时长不变但位移减半
  4. 标记层分辨率 1024 → 768
- 降档是**单向**的（不来回切，避免画面抖动），且不弹提示（静默，只在档案页的「演出质量」里显示当前档位）。

### 5.3 每帧成本预算

| 项 | 预算 | 说明 |
| --- | --- | --- |
| draw call | ≤ 6 | 纸张 + 阴影 + 标记层 + 2 个 DOM 层由浏览器合成 |
| 三角形 | 18,432（96×96×2）+ 4 | 仅纸张网格 |
| shader 复杂度 | 每片元 ≤ 40 ALU | 标记层的点位循环是主要成本（≤ 12 次迭代） |
| DOM 写入/帧 | ≤ 12 次 `setProperty` | 点位名称牌；**每 2 帧更新一次**（30 Hz 足够，标签跟随肉眼无差） |
| 纹理显存 | ≤ 24 MB | 2048² 底图 (16 MB RGBA) + 1024² 标记 rt (4 MB) + 纸纹 |
| 主线程/帧 | ≤ 4 ms | 只有 uniform 写入与少量数学 |

### 5.4 资源加载顺序

```
进入契约页
 ├─ 显示生成可视化（纯 DOM/CSS，无 3D 依赖）           ← 立即可交互
 ├─ 并行：dynamic import(three) + 底图 WebP + 纸纹 PNG
 ├─ 生成接口返回（≤15s 预算）
 └─ 若 3D 与底图均已就绪 → 演出；否则 → 等到就绪再演出（最多等 1.2s，超时即走 §6 降级）
```

- 显式降级触发条件（三者任一）：`WebGL2` 不可用 / 底图加载失败 / 3D chunk 加载超时 1.2 s。
- 降级**不弹窗**，不写"您的设备不支持"，直接走 §6（叙事完整度一致，用户无从分辨）。

---

## 6. 降级方案：纯 CSS 3D + SVG 的 2D 备选

**原则：叙事完整度 100%，材质精度打折，信息零损失。**

### 6.1 结构

```
.map-fallback
├─ .paper            CSS 3D：perspective + rotateX(18deg) 的纸面
│   ├─ 底图          静态 WebP（同一张 2048 烘焙图的 1024 版本）
│   ├─ 纸纹          同一个 128×128 PNG，background-repeat
│   └─ 阴影          一个 blur 的伪元素
├─ .labels           点位名称（绝对定位，与主方案同一套 DOM 结构与 class）
└─ <svg class="threads">  红线
      <path d="M…" stroke-dasharray stroke-dashoffset />   ← 逐段绘制的替代
```

### 6.2 降级后的关键差异

| 项 | 主方案 | 降级方案 | 动机 |
| --- | --- | --- | --- |
| 纸张展开 | 顶点卷曲形变 | `rotateX` 从 32° → 18° + `scaleX .86 → 1` + 一个 `clip-path polygon` 从折痕裂开 | 保留「被摊开」的动作，去掉卷曲 |
| 红线 | shader 弧长截断 | `stroke-dasharray: L; stroke-dashoffset: L*(1-p)`，**线性推进**，同主方案 | 完全等价 |
| 墨滴浮现 | 解析圆 + 软边 | SVG `<circle>` 的 `r` 与 `opacity` 过渡（CSS transition，2px 模糊用 `filter: blur(.4px)`） | 近似 |
| 相机 | 真 3D 轨道 | `perspective` 变化 + `translate` 微移 | 近似 |
| 拖动微旋转 | ±12° 轨道 | **不做**（CSS 3D 旋转会暴露扁平感） | 有意省略 |
| 降档 | 自动 | 本身即最低档 | 不适用 |

### 6.3 什么绝对不能丢

1. **节拍顺序与总时长不变**（6.4 s / 跳过 0.9 s）。
2. **红线线性推进且沿真实路网**（SVG path 用的就是同一份 polyline）。
3. **点位名称的延迟显示规则不变**（第 3 处起仍为模糊 + 「未开启」）。
4. **DOM 无障碍结构完全一致**（其实主方案与降级方案共用同一份 DOM，只是纸面与红线层的实现不同）。

### 6.4 代码组织

一个组件 `<ExplorationMap>`，内部一个 `MapRenderer` 接口，两个实现：

```ts
interface MapRenderer {
  mount(el: HTMLElement, data: MapData): Promise<void>;
  play(timeline: Beat[]): void;
  setProgress(p: number): void;
  dispose(): void;
}
// ThreeRenderer  /  Css3dRenderer
```

选择逻辑在 `mount` 前决定（§5.4 的三条触发条件），选定后不切换。**降级方案不是"兜底代码"，它是第二个正式实现**，同样需要过 §2 的分镜验收。

---

## 7. 移动端性能预算（明确到机型）

### 7.1 机型下限与目标

| 档位 | 代表机型 | 目标 | 策略 |
| --- | --- | --- | --- |
| **下限**（必须能跑） | iPhone SE 2 (A13) / 骁龙 665 级 Android / Chrome 90+ | 30 fps，演出无卡顿，降级方案兜底 | 自动降档；标记层 768；DPR 1 |
| **主力**（必须流畅） | iPhone 13 / 骁龙 778G | 55-60 fps | 标准配置，DPR ≤ 2 |
| **高端** | iPhone 15 Pro / 骁龙 8 Gen 3 | 60 fps | DPR ≤ 3，可开启全部细节 |

**明确不支持**：WebGL 不可用的设备（走 §6）、DPR 强制 4 且内存 < 2GB 的设备（走 §6）。不写机型白名单（维护不了），用运行时帧率自适应（§5.2）。

### 7.2 包体积预算（按 chunk 拆）

| chunk | 内容 | 目标（gzip） | 是否首屏 |
| --- | --- | --- | --- |
| `app` | 应用框架 + DOM 层 + 组件 | ≤ 120 KB | 是 |
| `fonts` | 展示字 900 子集（preload） | ≤ 60 KB | 是 |
| `fonts-rest` | 正文 400/500 + 手写 + mono 子集 | ≤ 90 KB | 首屏后 |
| `map` | three（tree-shaken）+ 渲染器 + 时间轴 | **≤ 180 KB** | 懒加载 |
| `map-assets` | 底图 WebP 2048 + 纸纹 PNG | **≤ 270 KB** | 懒加载 |
| `community` | 货架与榜单（含示意图） | ≤ 40 KB | 首页 |

**首屏（社区货架）总计 ≤ 220 KB gzip**，满足 PRD §6.1 的「首屏 ≤ 2 秒」。

### 7.3 关键性能约束（违反即视为 P0）

1. 纸纹与噪点**不得**放在滚动容器上做 `filter`（`skill://design-taste-frontend` §6.E）。
2. 标记层 DOM 每帧写入 ≤ 12 次，且只写 `--px`/`--py`（`transform` 与 `opacity`，硬件加速）。**禁止**在动画中改 `top/left/width/height`。
3. `will-change: transform` 只加在 `.map-label` 与纸张 canvas 容器上，且演出一结束就移除（长期挂着会常驻合成层、吃显存）。
4. 不使用 `window.addEventListener('scroll')`。地图页的滚动相关效果（若有）走 `IntersectionObserver` 或 Motion 的 `useScroll()`。
5. Canvas 元素必须是**单个**，尺寸等于视口（不超采样到整屏 × DPR 再加余量）。iOS 上超过 `4096×4096` 的 canvas 会走不同的贴图路径，性能突变。
6. 演出期间禁止 GC 抖动：所有 `Vector3`/`Matrix4` 在模块作用域预分配并复用，循环内 `new` 一律禁止。

### 7.4 内存

- 演出结束后保留：底图纹理、标记层 rt（复用，不释放）。
- 演出结束后释放：临时 FBO、粒子相关（本方案没有）、相机动画闭包。
- 峰值 RSS 目标 ≤ 180 MB（含 WebView 本身约 80 MB）。超出说明纹理分辨率或 DPR 配置跑飞了。

### 7.5 电量

演出是一次性的 6.4 s，不涉及长时渲染。唯一的持续渲染场景是**点位探索页的地图**（`mode: 'navigating'`），那里：

- 静止 3 s 后停掉主循环（只在相机/点位变化时渲染，即「按需渲染」）。
- 屏幕常亮由用户设备设置决定，应用不做 `wakeLock`（户外耗电是用户痛点）。

---

## 8. 验收清单

工程侧：
- [ ] 单一 `requestAnimationFrame` 时间轴，无 `setTimeout` 编排。
- [ ] 卸载/隐藏时 `cancelAnimationFrame` + 全部 `dispose()`。
- [ ] 帧循环内零 `new`、零 React `setState`。
- [ ] `three` chunk 单独计量，生产构建 gzip ≤ 180 KB，CI 门禁。
- [ ] 纸纹/噪点不在滚动容器上；`will-change` 演出后移除。
- [ ] 自动降档三条策略可实测触发（可用 Chrome DevTools 的 CPU throttling 验证）。
- [ ] 三条降级触发条件（无 WebGL2 / 底图失败 / chunk 超时 1.2s）各自走通，且**不弹窗**。

体验侧（对着 §1/§2 逐镜验收）：
- [ ] 总时长 6.4 s ± 0.15 s；跳过 0.9 s ± 0.1 s。
- [ ] 三个安全打断点行为正确（在节拍中途点击不会硬切）。
- [ ] 红线**线性**推进（用录屏逐帧核对速度是否恒定）。
- [ ] 第 3 处起的点位名称确实是模糊 + 「未开启」。
- [ ] 墨滴边缘是 2px 软边，非硬边圆。
- [ ] 火漆印出现在终点且纸面有下沉痕迹。
- [ ] 生成阶段能看到「试排 → 撤回 → 再排」的反复过程，不是一条顺滑动画。
- [ ] `prefers-reduced-motion: reduce` 下直接到终态，信息一条不少。
- [ ] 读屏可读出完整点位清单与进度（WebGL 层 `aria-hidden`）。

---

## 9. 与跨模块的接口

| 依赖 | 契约 | 谁提供 |
| --- | --- | --- |
| 路线数据 | `{ points: [{ id, name, area, lng, lat, state, taskMode }], segments: [{ fromId, toId, polyline: [lng,lat][] }], totalDistanceKm, estimatedMinutes }` | Agent 层的路线生成输出（见 `design/agent/`） |
| 底图 | 构建期产物：`map-base-2048.webp`（≤260 KB）+ `paper-fiber-128.png`（≤8 KB）+ 简化 GeoJSON 源 | 前端构建脚本（本规格定义产物） |
| 存取 | 演出是否已跳过 / 演出质量档位 / 「下次跳过」开关 | 本地存储（PRD §5.1.4：MVP 无账号体系，数据本地） |
| 埋点 | `map_unfold_start` / `map_unfold_skip` / `map_unfold_complete` / `map_unfold_ms` / `map_render_quality` | 前端埋点层 |
