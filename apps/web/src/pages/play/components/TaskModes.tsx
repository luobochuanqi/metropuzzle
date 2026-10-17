// S7 七种模式的专属交互区（screens §7.2–7.8）。
//
// 一个组件、七个分支：模式只改变「题面区」的渲染，答案格、提示入口、吸底提交七种完全共用
// （design-system §6.3 的硬约束：绝不为单一模式复制一个组件）。

import { Camera, MagnifyingGlass, PushPin, SpeakerHigh } from '@phosphor-icons/react'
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
  /** 进入提交域（用户第一次触碰输入区）——由调用方切材质域 */
  onEnterSubmit: () => void
  /** 照片类模式的真实文件；value 只用于显示「已选」状态 */
  onFile: (file: File) => void
  media: Media[]
}

const first = (list: Media[] | undefined, kind: string) => list?.find((m) => m.kind === kind)

function PhotoPicker({
  cta,
  value,
  onPick,
}: {
  cta: string
  value: string
  onPick: (file: File) => void
}) {
  return (
    <label className="u-btn u-btn--secondary u-btn--block play-pick">
      <Camera size={18} weight="bold" />
      {value ? '重新拍摄 / 选择' : cta}
      <input
        className="play-upload"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onPick(file)
        }}
      />
    </label>
  )
}

/** §7.2 observe · 观察：取景放大镜，按住看局部，点一次可钉住 */
function Observe({ media, task, onEnterSubmit }: ModeProps) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [lens, setLens] = useState<{ x: number; y: number }>()
  const [pinned, setPinned] = useState<{ x: number; y: number }>()
  const ref0 = first(media, 'reference') ?? media[0]
  const zoom = 2.4

  if (!ref0) {
    return (
      <section className="play-mode">
        <p className="play-mode__title">观察</p>
        <p className="u-story play-mode__prompt">{task.prompt}</p>
        <p className="u-note">这一处没有参考图，直接看现场。图不会给你答案，现场才会。</p>
        <button className="u-btn u-btn--secondary u-btn--block" onClick={onEnterSubmit}>
          开始作答
        </button>
      </section>
    )
  }

  const move = (clientX: number, clientY: number) => {
    const box = boxRef.current?.getBoundingClientRect()
    if (!box) return
    setLens({
      x: Math.min(box.width, Math.max(0, clientX - box.left)),
      y: Math.min(box.height, Math.max(0, clientY - box.top)),
    })
  }

  const spot = pinned ?? lens
  const width = boxRef.current?.clientWidth ?? 0
  const height = boxRef.current?.clientHeight ?? 0

  return (
    <section className="play-mode">
      <p className="play-mode__title">观察 · 按住任意位置看局部特写</p>
      <p className="u-story play-mode__prompt">{task.prompt}</p>
      <div
        className="play-frame"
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
            className="play-frame__lens"
            data-pinned={pinned ? '1' : '0'}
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
      <div className="play-sheet__acts">
        <button
          className="u-chip"
          aria-pressed={Boolean(pinned)}
          onClick={() => {
            if (pinned) setPinned(undefined)
            else if (lens) setPinned({ x: lens.x, y: lens.y })
            onEnterSubmit()
          }}
        >
          <PushPin size={15} weight="bold" />
          {pinned ? '取消钉住' : '钉住特写'}
        </button>
        <span className="u-micro">
          <MagnifyingGlass size={14} weight="bold" /> {zoom}× 局部
        </span>
      </div>
      {ref0.caption ? <p className="u-label">{ref0.caption}</p> : null}
    </section>
  )
}

/** §7.3 photo_replicate · 摄影：取景框叠加层，参考机位照默认压 40% */
function PhotoReplicate({ media, task, onEnterSubmit, value, setValue, onFile }: ModeProps) {
  const ref0 = first(media, 'reference') ?? media[0]
  const [opacity, setOpacity] = useState(40)
  return (
    <section className="play-mode">
      <p className="play-mode__title">摄影 · 对齐机位再按快门</p>
      <p className="u-story play-mode__prompt">{task.prompt}</p>
      {ref0 ? (
        <>
          <div className="play-frame">
            <img src={ref0.url} alt={ref0.caption ?? '参考机位照'} style={{ opacity: opacity / 100 }} />
            <span className="play-frame__grid" />
            <span className="play-frame__box" style={{ left: '22%', top: '18%', right: '22%', bottom: '18%' }} />
          </div>
          <input
            type="range"
            min={0}
            max={70}
            value={opacity}
            aria-label="参考图透明度"
            onChange={(e) => setOpacity(Number(e.target.value))}
          />
        </>
      ) : null}
      {task.frame ? <p className="u-note">{task.frame}</p> : null}
      {task.answer_type === 'photo' ? (
        <PhotoPicker
          cta="开启相机"
          value={value}
          onPick={(file) => {
            setValue(file.name)
            onFile(file)
            onEnterSubmit()
          }}
        />
      ) : (
        <p className="u-note">按上面的机位说明拍一张，然后填写你抄下来的内容。</p>
      )}
      <p className="u-label">照片会烙上时间与探险代号。提交后进入人工核验队列，界面不会显示「已验证」。</p>
    </section>
  )
}

/** §7.4 text_complete · 补全：缺字照片 + 空格直接叠在图上，与答案格一一对应 */
function TextComplete({ media, spec, task }: ModeProps) {
  const ref0 = first(media, 'reference') ?? media[0]
  return (
    <section className="play-mode">
      <p className="play-mode__title">补全 · 图上缺的位置就是格子里的位置</p>
      <p className="u-story play-mode__prompt">{task.prompt}</p>
      {ref0 ? (
        <div className="play-frame">
          <img src={ref0.url} alt={ref0.caption ?? '缺字处实景'} />
          {/* 缺字位叠在照片原位置；没有逐字坐标数据时按格数等距排布，两条信息仍互相印证 */}
          {Array.from({ length: spec.length }, (_, k) => (
            <span
              className="play-frame__box"
              key={k}
              style={{
                left: `${12 + k * (76 / Math.max(1, spec.length))}%`,
                top: '56%',
                width: '9%',
                height: '18%',
              }}
            />
          ))}
        </div>
      ) : null}
      <p className="u-label">大小写不敏感，空格与标点会被忽略。</p>
    </section>
  )
}

/** §7.5 social · 社交：台词卡（手记体，像有人递来一张纸条）+ 一句记录 */
function Social({ task, value, setValue, onEnterSubmit }: ModeProps) {
  const [said, setSaid] = useState('')
  return (
    <section className="play-mode">
      <p className="play-mode__title">台词卡 · 说给一个真人听</p>
      <blockquote className="play-quote">
        {task.prompt}
        <span className="play-quote__ask">完成后记录对方怎么回答的——不记也照样算完成，但记下来这趟更完整。</span>
      </blockquote>
      <label className="play-free">
        <span className="u-label">对方怎么回答的？</span>
        <input
          className="u-input"
          value={said}
          maxLength={60}
          placeholder="她说了蔬菜的名字"
          onChange={(e) => {
            setSaid(e.target.value)
            setValue('done')
            onEnterSubmit()
          }}
        />
      </label>
      <p className="u-note">
        <SpeakerHigh size={14} weight="bold" /> 不要询问场所工作人员以外的人；保持秩序，不打扰正常工作秩序。
        本站不做录音上传，完成判定是自我声明。
      </p>
      {value === 'done' ? <span className="u-micro">已声明完成</span> : null}
    </section>
  )
}

/** §7.6 quiz · 知识：答案必须来自现场可读的实物，禁止冷门知识 */
function Quiz({ task, value, setValue, onEnterSubmit }: ModeProps) {
  const choices = task.choices ?? []
  if (choices.length === 0) return null
  return (
    <section className="play-mode">
      <p className="play-mode__title">在现场读到 · 选一个</p>
      <p className="u-story play-mode__prompt">{task.prompt}</p>
      <div className="play-choices">
        {choices.map((c, i) => (
          <button
            key={c}
            className="play-choice"
            aria-pressed={value === c}
            onClick={() => {
              setValue(c)
              onEnterSubmit()
            }}
          >
            <span className="play-choice__key">{String.fromCharCode(65 + i)}</span>
            <span>{c}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/**
 * §7.7 experience · 体验：到店/到馆完成一件事。
 * 只有 answer_type=photo 时才要求凭证照片；action 类的是自我声明，
 * 此时不给相机 —— 摆了相机却按「完成声明」提交，是在骗用户多拍一张没人看的照片。
 */
function Experience({ task, node, value, setValue, onEnterSubmit, onFile }: ModeProps) {
  const needsPhoto = task.answer_type === 'photo'
  return (
    <section className="play-mode">
      <p className="play-mode__title">在店内完成一件事</p>
      <p className="u-story play-mode__prompt">{task.prompt}</p>
      <div className="play-taskbrief">
        <span className="play-taskbrief__mode">体验</span>
        <span className="play-taskbrief__text">
          {needsPhoto ? '做完拍一张凭证：回执、收据或你在现场完成的证据。' : '做完点下面的「完成声明」，这趟就记在账上了。'}
        </span>
        <span className="u-micro">需要交：{node.answer_spec ?? (needsPhoto ? '投递凭证（拍摄回执 / 收据）' : '完成声明')}</span>
      </div>
      <p className="u-note">体验类任务是加分位。做完再走，别只拍个门口。</p>
      {needsPhoto ? (
        <PhotoPicker
          cta="拍照提交凭证"
          value={value}
          onPick={(file) => {
            setValue(file.name)
            onFile(file)
            onEnterSubmit()
          }}
        />
      ) : null}
    </section>
  )
}

/** §7.8 gamified · 游戏化：抽卡 + 步数刻度（10 个小方块，不用填充轨进度条） */
const CARDS = [
  { name: '静如止水', effect: '步数 −1' },
  { name: '力拔山兮', effect: '任务增益' },
  { name: '飞沙走石', effect: '步数 +1' },
  { name: '传统美德', effect: '步数分给下一组' },
  { name: '脚踏实地', effect: '本处不计时' },
  { name: '眼疾手快', effect: '提示不扣完整度' },
]

function Gamified({ value, setValue, onEnterSubmit }: ModeProps) {
  const [drawn, setDrawn] = useState<{ name: string; effect: string }>()
  const revealed = drawn && value === drawn.name ? drawn : undefined
  return (
    <section className="play-mode">
      <p className="play-mode__title">抽卡 · 一张就够，效果一句话讲清</p>
      <div className="play-cards">
        {CARDS.slice(0, 2).map((c) => {
          const open = revealed?.name === c.name
          return (
            <div className="play-card" key={c.name} data-open={open ? '1' : undefined}>
              <span className="play-card__name">{open ? c.name : '未翻开'}</span>
              <span className="play-card__effect">{open ? c.effect : '· · ·'}</span>
            </div>
          )
        })}
      </div>
      <div className="play-submit__row">
        <span className="u-micro">本轮步数 4 / 10</span>
        <span className="play-steps" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} data-on={i < 4 ? '1' : '0'} />
          ))}
        </span>
      </div>
      <button
        className="u-btn u-btn--secondary u-btn--block"
        onClick={() => {
          const card = CARDS[Math.floor(Math.random() * CARDS.length)]
          setDrawn(card)
          setValue(card.name)
          onEnterSubmit()
        }}
      >
        {revealed ? `再抽一张（当前：${revealed.name}）` : '抽一张'}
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
