// 七种任务形态的专属题面区：模式只改变「题面」的渲染，答案格、提示、提交七种共用。

import { Camera, HandPeace, MagnifyingGlass, PushPin, SpeakerHigh } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import type { Media, PublicNode, PublicTask } from '../../../api/types'
import type { Spec } from './AnswerCells'

interface ModeProps {
  task: PublicTask
  node: PublicNode
  spec: Spec
  /** 各模式往提交区塞的值：文本、选项、照片名、声明 */
  value: string
  setValue: (v: string) => void
  /** 照片类模式的真实文件；value 只用于显示「已选」状态 */
  onFile: (file: File) => void
  media: Media[]
  /** 会话手势挑战，拍照题要求入镜 */
  challenge?: string
}

const first = (list: Media[] | undefined, kind: string) => list?.find((m) => m.kind === kind)

/** 选照片 + 预览：判定不通过时照片留着，对照理由补拍 */
function PhotoPicker({ cta, value, challenge, onPick }: { cta: string; value: string; challenge?: string; onPick: (file: File) => void }) {
  const [preview, setPreview] = useState<string>()
  return (
    <>
      {challenge ? (
        <p className="tm-challenge">
          <HandPeace size={20} weight="fill" />
          <span>
            本队手势 <b>{challenge}</b>
            <small>拍照时让至少一位队员在画面里比出来，手伸进前景也算；网图里不会有它。</small>
          </span>
        </p>
      ) : null}
      {preview ? <img className="tm-shot" src={preview} alt="待提交的照片" /> : null}
      <label className="tm-pick">
        <Camera size={18} weight="bold" />
        {value ? `已选：${value}（点此重拍）` : cta}
        <input
          hidden
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (!file) return
            if (preview) URL.revokeObjectURL(preview)
            setPreview(URL.createObjectURL(file))
            onPick(file)
          }}
        />
      </label>
    </>
  )
}

/** 观察：按住看局部特写，点一次可钉住 */
function Observe({ media, task }: ModeProps) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [lens, setLens] = useState<{ x: number; y: number }>()
  const [pinned, setPinned] = useState<{ x: number; y: number }>()
  const ref0 = first(media, 'reference') ?? media[0]
  const zoom = 2.4

  if (!ref0) {
    return (
      <section className="tm">
        <p className="tm-title">观察 · 看现场</p>
        <p className="tm-prompt">{task.prompt}</p>
        <p className="tm-note">这一处没有参考图，图不会给你答案，现场才会。</p>
      </section>
    )
  }

  const move = (clientX: number, clientY: number) => {
    const box = boxRef.current?.getBoundingClientRect()
    if (!box) return
    setLens({ x: Math.min(box.width, Math.max(0, clientX - box.left)), y: Math.min(box.height, Math.max(0, clientY - box.top)) })
  }
  const spot = pinned ?? lens
  const width = boxRef.current?.clientWidth ?? 0
  const height = boxRef.current?.clientHeight ?? 0

  return (
    <section className="tm">
      <p className="tm-title">观察 · 按住图片看局部特写</p>
      <p className="tm-prompt">{task.prompt}</p>
      <div
        className="tm-frame"
        ref={boxRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          move(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 0) move(e.clientX, e.clientY)
        }}
        onPointerUp={() => setLens(undefined)}
        onPointerCancel={() => setLens(undefined)}
      >
        <img src={ref0.url} alt={ref0.caption ?? '现场参考图'} />
        {spot ? (
          <span
            className="tm-lens"
            data-pinned={pinned ? '1' : undefined}
            style={{
              left: spot.x - 48,
              top: spot.y - 48,
              backgroundImage: `url(${ref0.url})`,
              backgroundSize: `${width * zoom}px ${height * zoom}px`,
              backgroundPosition: `${-(spot.x * zoom - 48)}px ${-(spot.y * zoom - 48)}px`,
            }}
          />
        ) : null}
      </div>
      <div className="tm-row">
        <button
          type="button"
          className="tm-chip"
          aria-pressed={Boolean(pinned)}
          onClick={() => (pinned ? setPinned(undefined) : lens && setPinned({ x: lens.x, y: lens.y }))}
        >
          <PushPin size={14} weight="bold" />
          {pinned ? '取消钉住' : '钉住特写'}
        </button>
        <span className="tm-note">
          <MagnifyingGlass size={13} weight="bold" /> {zoom}× 局部
        </span>
      </div>
      {ref0.caption ? <p className="tm-note">{ref0.caption}</p> : null}
    </section>
  )
}

/** 摄影：参考机位照默认压 40% 透明度，对齐后再按快门 */
function PhotoReplicate({ media, task, value, setValue, onFile, challenge }: ModeProps) {
  const ref0 = first(media, 'reference') ?? media[0]
  const [opacity, setOpacity] = useState(40)
  return (
    <section className="tm">
      <p className="tm-title">摄影 · 对齐机位再按快门</p>
      <p className="tm-prompt">{task.prompt}</p>
      {ref0 ? (
        <>
          <div className="tm-frame">
            <img src={ref0.url} alt={ref0.caption ?? '参考机位照'} style={{ opacity: opacity / 100 }} />
            <span className="tm-frame__grid" />
          </div>
          <input className="tm-range" type="range" min={0} max={70} value={opacity} aria-label="参考图透明度" onChange={(e) => setOpacity(Number(e.target.value))} />
        </>
      ) : null}
      {task.frame ? <p className="tm-note">{task.frame}</p> : null}
      {task.answer_type === 'photo' ? (
        <PhotoPicker
          cta="开启相机拍摄"
          value={value}
          challenge={challenge}
          onPick={(file) => {
            setValue(file.name)
            onFile(file)
          }}
        />
      ) : (
        <p className="tm-note">按上面的机位说明拍一张，然后填写你抄下来的内容。</p>
      )}
      {task.answer_type === 'photo' ? <p className="tm-note">提交后 AI 对照现场实景核验；没过会告诉你差在哪，补拍再交。</p> : null}
    </section>
  )
}

/** 补全：缺字位置叠在实景图上，与答案格一一对应 */
function TextComplete({ media, spec, task }: ModeProps) {
  const ref0 = first(media, 'reference') ?? media[0]
  return (
    <section className="tm">
      <p className="tm-title">补全 · 图上缺的位置就是格子里的位置</p>
      <p className="tm-prompt">{task.prompt}</p>
      {ref0 ? (
        <div className="tm-frame">
          <img src={ref0.url} alt={ref0.caption ?? '缺字处实景'} />
          {/* 没有逐字坐标数据时按格数等距排布，两条信息仍互相印证 */}
          {Array.from({ length: spec.length }, (_, k) => (
            <span key={k} className="tm-frame__box" style={{ left: `${12 + k * (76 / Math.max(1, spec.length))}%`, top: '56%', width: '9%', height: '18%' }} />
          ))}
        </div>
      ) : null}
      <p className="tm-note">大小写不敏感，空格与标点会被忽略。</p>
    </section>
  )
}

/** 社交：台词卡 + 一句记录；完成判定是自我声明 */
function Social({ task, value, setValue }: ModeProps) {
  const [said, setSaid] = useState('')
  return (
    <section className="tm">
      <p className="tm-title">台词卡 · 说给一个真人听</p>
      <blockquote className="tm-quote">{task.prompt}</blockquote>
      <label className="tm-free">
        <span>对方怎么回答的？（选填）</span>
        <input
          value={said}
          maxLength={60}
          placeholder="她说了蔬菜的名字"
          onChange={(e) => {
            setSaid(e.target.value)
            setValue('done')
          }}
        />
      </label>
      <p className="tm-note">
        <SpeakerHigh size={13} weight="bold" /> 礼貌搭话，不打扰正常营业；本站不做录音上传。
      </p>
      {value === 'done' ? <span className="tm-note">已声明完成</span> : null}
    </section>
  )
}

/** 知识：答案必须来自现场可读的实物 */
function Quiz({ task, value, setValue }: ModeProps) {
  const choices = task.choices ?? []
  return (
    <section className="tm">
      <p className="tm-title">在现场读到 · 选一个</p>
      <p className="tm-prompt">{task.prompt}</p>
      <div className="tm-choices">
        {choices.map((c, i) => (
          <button key={c} type="button" className="tm-choice" aria-pressed={value === c} onClick={() => setValue(c)}>
            <span className="tm-choice__key">{String.fromCharCode(65 + i)}</span>
            <span>{c}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** 体验：到店完成一件事。只有 answer_type=photo 才要凭证照片，action 类是自我声明 */
function Experience({ task, node, value, setValue, onFile, challenge }: ModeProps) {
  const needsPhoto = task.answer_type === 'photo'
  return (
    <section className="tm">
      <p className="tm-title">体验 · 在店内完成一件事</p>
      <p className="tm-prompt">{task.prompt}</p>
      <p className="tm-note">
        需要交：{node.answer_spec ?? (needsPhoto ? '凭证照片（回执 / 收据）' : '完成声明')}。体验类任务是加分位，做完再走。
      </p>
      {needsPhoto ? (
        <PhotoPicker
          cta="拍照提交凭证"
          value={value}
          challenge={challenge}
          onPick={(file) => {
            setValue(file.name)
            onFile(file)
          }}
        />
      ) : null}
    </section>
  )
}

/** 游戏化：抽卡 + 步数刻度 */
const CARDS = [
  { name: '静如止水', effect: '步数 −1' },
  { name: '力拔山兮', effect: '任务增益' },
  { name: '飞沙走石', effect: '步数 +1' },
  { name: '传统美德', effect: '步数分给下一组' },
  { name: '脚踏实地', effect: '本处不计时' },
  { name: '眼疾手快', effect: '提示不扣完整度' },
]

function Gamified({ value, setValue }: ModeProps) {
  const drawn = CARDS.find((c) => c.name === value)
  return (
    <section className="tm">
      <p className="tm-title">抽卡 · 一张就够</p>
      <div className="tm-cards">
        <div className="tm-card" data-open={drawn ? '1' : undefined}>
          <b>{drawn?.name ?? '未翻开'}</b>
          <span>{drawn?.effect ?? '· · ·'}</span>
        </div>
      </div>
      <div className="tm-row">
        <span className="tm-note">本轮步数 4 / 10</span>
        <span className="tm-steps" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} data-on={i < 4 ? '1' : undefined} />
          ))}
        </span>
      </div>
      <button type="button" className="tm-pick" onClick={() => setValue(CARDS[Math.floor(Math.random() * CARDS.length)].name)}>
        {drawn ? `再抽一张（当前：${drawn.name}）` : '抽一张'}
      </button>
    </section>
  )
}

export function TaskModeBody(props: ModeProps) {
  switch (props.task.mode) {
    case 'observe':
      return <Observe {...props} />
    case 'photo_replicate':
      return <PhotoReplicate {...props} />
    case 'text_complete':
      return <TextComplete {...props} />
    case 'social':
      return <Social {...props} />
    case 'quiz':
      return <Quiz {...props} />
    case 'experience':
      return <Experience {...props} />
    case 'gamified':
      return <Gamified {...props} />
  }
}
