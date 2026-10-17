import { CheckCircle, Circle, WarningCircle } from '@phosphor-icons/react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import type { Adventure, GenEvent, GenerateRequest } from '../api/types'
import { ActionBar, Button, ClaimSeal, ErrorState, PaperCard, RouteSketch, Screen, Skeleton, TopBar } from '../components/ui'
import { SKELETON_STORY, TASK_MODE, formatLabel, randomTeamName } from '../lib/labels'

/** S4：参数输入 → 生成演出 → 盖章，三个阶段同屏换内容 */
type Phase = 'draft' | 'generating' | 'sign'

const THEMES = ['历史人文', '金融都市', '红色足迹', '城市烟火', '工业遗产', '桥梁与水岸']
const DURATIONS = [
  { label: '半日 3-4h', hours: 4 },
  { label: '全天 6-8h', hours: 8 },
  { label: '跨城两日', hours: 24 },
]
const SIZES = [1, 2, 4]
const PACES: { key: NonNullable<GenerateRequest['pace']>; label: string; hint: string }[] = [
  { key: 'relaxed', label: '悠闲', hint: '停留时间长，点位少而精' },
  { key: 'normal', label: '正常', hint: '6 处上下，边走边看' },
  { key: 'brisk', label: '紧凑', hint: '点位密集，适合竞速' },
]

export function Component() {
  const { id } = useParams()
  const nav = useNavigate()
  const [phase, setPhase] = useState<Phase>(id ? 'sign' : 'draft')
  const [adventure, setAdventure] = useState<Adventure>()
  const [error, setError] = useState<string>()
  const [events, setEvents] = useState<GenEvent[]>([])
  const [jobId, setJobId] = useState<string>()
  const [startedAt, setStartedAt] = useState<number>()
  const [signing, setSigning] = useState(false)

  const [city, setCity] = useState('上海')
  const [theme, setTheme] = useState('历史人文')
  const [hours, setHours] = useState(4)
  const [teamSize, setTeamSize] = useState(2)
  const [pace, setPace] = useState<NonNullable<GenerateRequest['pace']>>('normal')
  const [signer, setSigner] = useState(() => randomTeamName())

  // 已有活动：直接进入契约书阶段（官方活动签约）
  useEffect(() => {
    if (!id) return
    let alive = true
    api.adventure(id).then(
      (a) => alive && setAdventure(a),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : '活动没加载出来。'),
    )
    return () => {
      alive = false
    }
  }, [id])

  // SSE：连接时服务端从头重放，断线重连不丢阶段
  useEffect(() => {
    if (!jobId) return
    return api.streamGeneration(jobId, (e) => setEvents((prev) => [...prev, e]))
  }, [jobId])

  const tail = events[events.length - 1]
  const failed = tail?.stage === 'error' || tail?.status === 'fail'
  const done = tail?.stage === 'done'

  useEffect(() => {
    if (!done) return
    const advId = (tail.data as { adventure_id?: string } | undefined)?.adventure_id
    if (!advId) {
      setError('生成结束但没拿到活动编号，重新盖章再试一次。')
      return
    }
    let alive = true
    api.adventure(advId).then(
      (a) => {
        if (!alive) return
        setAdventure(a)
        setPhase('sign')
      },
      (e: unknown) => alive && setError(e instanceof Error ? e.message : '活动没加载出来。'),
    )
    return () => {
      alive = false
    }
  }, [done, tail])

  // 阶段条：S0-S6 各自最高状态；同阶段保留最后一次的 title/detail
  const stages = useMemo(() => {
    const order: string[] = []
    const map: Record<string, GenEvent> = {}
    for (const e of events) {
      if (e.stage === 'done' || e.stage === 'error') continue
      if (!order.includes(e.stage)) order.push(e.stage)
      map[e.stage] = e
    }
    const lastStage = order[order.length - 1]
    return order.map((s) => {
      const e = map[s]
      const st: 'done' | 'running' | 'warn' | 'fail' =
        e.status === 'fail' ? 'fail' : e.status === 'warn' ? 'warn' : s === lastStage && !done ? 'running' : 'done'
      return { stage: s, event: e, st }
    })
  }, [events, done])

  const start = async () => {
    setError(undefined)
    setEvents([])
    setAdventure(undefined)
    if (!theme.trim()) {
      setError('主题还没写。写一个词也行，比如「桥梁」。')
      return
    }
    try {
      setStartedAt(Date.now())
      const { id: jid } = await api.generate({ city, theme: theme.trim(), duration_hours: hours, team_size: teamSize, pace })
      setJobId(jid)
      setPhase('generating')
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交没成功，检查网络后重试。')
    }
  }

  const sign = async () => {
    if (!adventure) return
    setSigning(true)
    setError(undefined)
    try {
      const session = await api.createSession(adventure.id, signer.trim() || randomTeamName(), teamSize)
      nav(`/play/${session.id}`, { replace: true })
    } catch (e) {
      setSigning(false)
      setError(e instanceof Error ? e.message : '开封没成功，检查网络后重试。')
    }
  }

  return (
    <Screen>
      <TopBar
        title={phase === 'draft' ? '起草契约' : phase === 'generating' ? '线路勘测' : '契约书'}
        right={
          phase === 'generating' ? (
            <button className="u-btn u-btn--ghost u-btn--sm" onClick={() => setPhase('sign')} disabled={!adventure}>
              跳过演出
            </button>
          ) : null
        }
      />
      <div className="u-page u-page--bar">
        {phase === 'draft' ? (
          <DraftPhase
            city={city}
            setCity={setCity}
            theme={theme}
            setTheme={setTheme}
            hours={hours}
            setHours={setHours}
            teamSize={teamSize}
            setTeamSize={setTeamSize}
            pace={pace}
            setPace={setPace}
            signer={signer}
            setSigner={setSigner}
            error={error}
          />
        ) : null}

        {phase === 'generating' ? (
          <GeneratingPhase events={events} stages={stages} startedAt={startedAt} failed={failed} />
        ) : null}

        {phase === 'sign' ? (
          adventure ? (
            <SignPhase
              adventure={adventure}
              signer={signer}
              setSigner={setSigner}
              teamSize={teamSize}
              setTeamSize={setTeamSize}
              error={error}
            />
          ) : error ? (
            <div style={{ marginTop: 20 }}>
              <ErrorState message={error} hint="参数还在，可以重新盖章。" onRetry={id ? () => nav('/contract') : start} retryLabel={id ? '重新起草' : '重新盖章'} />
            </div>
          ) : (
            <Skeleton count={2} height={160} />
          )
        ) : null}
      </div>

      {phase === 'draft' ? (
        <ActionBar note="盖章后条件不可修改；如需更改请作废重签">
          <Button onClick={() => void start()}>盖章并生成</Button>
        </ActionBar>
      ) : null}

      {phase === 'generating' ? (
        <ActionBar note={failed ? '勘测中断了，已完成的阶段还在' : '完成后进入契约书盖章'}>
          <div className="u-col" style={{ gap: 6, width: '100%' }}>
            <Button variant="secondary" onClick={() => setPhase('sign')} disabled={!adventure} block>
              先看已勘测的部分
            </Button>
            {failed ? <Button onClick={() => void start()} block>重新勘测</Button> : null}
          </div>
        </ActionBar>
      ) : null}
      {phase === 'sign' && adventure ? (
        <ActionBar note={`署名 ${signer} · 开封后队伍不可换人`}>
          {/* 印章横排在行动条里：竖排印章会把吸底条撑到 160px，压掉近 1/5 视口 */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <ClaimSeal size={52} drafting={signing} label={signing ? '正在压制' : '盖上印章'} onClick={() => void sign()} />
          </div>
        </ActionBar>
      ) : null}
    </Screen>
  )
}

function Term({ no, label, children }: { no: string; label: string; children: ReactNode }) {
  return (
    <div className="u-term">
      <div className="u-term__no">第 {no} 条</div>
      <div className="u-term__label">{label}</div>
      <div className="u-col" style={{ gap: 10 }}>{children}</div>
    </div>
  )
}

function DraftPhase(p: {
  city: string
  setCity: (v: string) => void
  theme: string
  setTheme: (v: string) => void
  hours: number
  setHours: (v: number) => void
  teamSize: number
  setTeamSize: (v: number) => void
  pace: NonNullable<GenerateRequest['pace']>
  setPace: (v: NonNullable<GenerateRequest['pace']>) => void
  signer: string
  setSigner: (v: string) => void
  error?: string
}) {
  return (
    <>
      <h1 className="u-display-1" style={{ marginTop: 20 }}>探险契约</h1>
      <p className="u-hand u-label" style={{ margin: '10px 0 0' }}>甲方：{p.signer}（你）</p>
      <p className="u-label" style={{ margin: '2px 0 0' }}>乙方：都市谜境 · 城市探险 Agent</p>

      <div className="u-terms" style={{ marginTop: 18 }}>
        <Term no="一" label="城市">
          <label className="u-label" htmlFor="ct-city">起点城市</label>
          <input id="ct-city" className="u-input" value={p.city} onChange={(e) => p.setCity(e.target.value)} />
        </Term>

        <Term no="二" label="主题">
          <div className="u-wrap">
            {THEMES.map((t) => (
              <button key={t} className="u-chip" aria-pressed={p.theme === t} onClick={() => p.setTheme(t)}>
                {t}
              </button>
            ))}
          </div>
          <label className="u-label" htmlFor="ct-theme">也可以自己写</label>
          <input
            id="ct-theme"
            className="u-input"
            value={p.theme}
            aria-invalid={!p.theme.trim()}
            onChange={(e) => p.setTheme(e.target.value)}
            placeholder="例如：老弄堂早餐"
          />
          <p className="u-micro" style={{ margin: 0 }}>写得越具体，点位越贴题。示例：桥梁 / 网红咖啡 / 老弄堂早餐</p>
        </Term>

        <Term no="三" label="时长">
          <div className="u-wrap">
            {DURATIONS.map((d) => (
              <button key={d.hours} className="u-chip" aria-pressed={p.hours === d.hours} onClick={() => p.setHours(d.hours)}>
                {d.label}
              </button>
            ))}
          </div>
          <p className="u-micro" style={{ margin: 0 }}>跨城两日会额外挂上城际交通与落脚点</p>
        </Term>

        <Term no="四" label="人数">
          <div className="u-wrap">
            {SIZES.map((n) => (
              <button key={n} className="u-chip" aria-pressed={p.teamSize === n} onClick={() => p.setTeamSize(n)}>
                {n} 人
              </button>
            ))}
          </div>
        </Term>

        <Term no="五" label="节奏">
          <div className="u-wrap">
            {PACES.map((x) => (
              <button key={x.key} className="u-chip" aria-pressed={p.pace === x.key} onClick={() => p.setPace(x.key)}>
                {x.label}
              </button>
            ))}
          </div>
          <p className="u-micro" style={{ margin: 0 }}>{PACES.find((x) => x.key === p.pace)?.hint}</p>
        </Term>

        <Term no="六" label="署名">
          <label className="u-label" htmlFor="ct-signer">队伍名，会盖在存根上</label>
          <input id="ct-signer" className="u-input u-hand" value={p.signer} onChange={(e) => p.setSigner(e.target.value)} />
        </Term>
      </div>

      <p className="u-label" style={{ marginTop: 18 }}>
        起终点都落在你当前的定位附近；定位不可用时以所选城市中心起算。
      </p>
      {p.error ? (
        <p className="u-label" style={{ color: 'var(--err)', margin: '8px 0 0' }}>{p.error}</p>
      ) : null}
    </>
  )
}
type StageData = {
  keywords?: string[]
  skeleton?: string
  mood?: string
  format?: string
  nodes?: number
  candidates?: number
  points?: [number, number][]
  names?: string[]
  km?: number
  minutes?: number
  zones?: string[] | null
  modes?: string[]
  difficulty?: number[]
  title?: string
  worldview?: string
  checks?: { rule_id: string; title: string; pass: boolean; detail?: string }[]
  rule_id?: string
  round?: number
}

/** 阶段产出的一句话摘要：把真实数据摆出来，而不是转圈（design-system §4.8） */
function stageSummary(e: GenEvent): string | undefined {
  const d = (e.data ?? {}) as StageData
  switch (e.stage) {
    case 'S0':
      return d.keywords?.length ? `关键词 ${d.keywords.join(' / ')}` : undefined
    case 'S1':
      return d.nodes ? `${d.format === 'region_unlock' ? '区域解锁制' : '顺序制'} · ${d.nodes} 处` : undefined
    case 'S2':
      return d.candidates ? `候选 ${d.candidates} 个地点` : undefined
    case 'S3':
      return d.km ? `${d.km.toFixed(1)} km · 约 ${d.minutes} 分钟` : undefined
    case 'S4':
      return d.modes?.length ? `题型 ${d.modes.length} 种 · 难度 ${(d.difficulty ?? []).join('/')}` : undefined
    case 'S5':
      return d.title
    case 'S6':
      return d.checks ? `校验 ${d.checks.filter((c) => c.pass).length}/${d.checks.length} 通过` : undefined
    default:
      return undefined
  }
}

/** 生成演出：把 Agent 的每个阶段真的画出来，包括反复与警告（design-system §4.8） */
function GeneratingPhase({
  events,
  stages,
  startedAt,
  failed,
}: {
  events: GenEvent[]
  stages: { stage: string; event: GenEvent; st: 'done' | 'running' | 'warn' | 'fail' }[]
  startedAt?: number
  failed: boolean
}) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!startedAt) return
    const t = window.setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 200)
    return () => window.clearInterval(t)
  }, [startedAt])

  const head = stages.find((s) => s.st === 'running')?.event ?? stages[stages.length - 1]?.event
  const warnings = events.filter((e) => e.status === 'warn')
  // 演出台永远展示「最近一次真的产出了东西」的阶段，而不是正在打字的那条
  const produced = [...stages].reverse().find((s) => s.event.data)?.event ?? head

  return (
    <>
      <h1 className="u-h1" style={{ marginTop: 20 }}>
        {failed ? '勘测中断' : (head?.title ?? '正在开工')}
      </h1>
      <p className="u-label" style={{ margin: '6px 0 0' }}>
        Agent 在真实检索、试排与校验。下面每一步都对应一次实际动作。
      </p>

      <PaperCard torn style={{ marginTop: 16, padding: 18 }}>
        {/* start 事件没有 detail：这时说这一阶段正在做什么，而不是复用不相干的通用文案 */}
        <TypedLine text={head?.detail ?? (head ? `正在${head.title}` : '正在拆解你的条件')} />
        <div className="u-row" style={{ marginTop: 14, gap: 8, flexWrap: 'wrap' }}>
          <span className="u-micro u-mono">已用 {elapsed.toFixed(1)} 秒</span>
          <span className="u-micro">阶段 {stages.length} / 7</span>
          {produced?.data ? <span className="u-micro">{produced.title} · 产出</span> : null}
        </div>
        <Artifact event={produced} />
      </PaperCard>

      <div className="u-stage" style={{ marginTop: 20 }}>
        {stages.map((s, i) => (
          <div className="u-stage__item" key={s.stage} data-st={s.st}>
            <div className="u-stage__rail">
              {s.st === 'done' ? <CheckCircle size={14} weight="fill" style={{ color: 'var(--ok)' }} /> : null}
              {s.st === 'running' ? <Circle size={14} weight="fill" style={{ color: 'var(--accent)' }} /> : null}
              {s.st === 'warn' ? <WarningCircle size={14} weight="fill" style={{ color: 'var(--warn)' }} /> : null}
              {s.st === 'fail' ? <WarningCircle size={14} weight="fill" style={{ color: 'var(--err)' }} /> : null}
              {i < stages.length - 1 ? <span className="u-stage__line" /> : null}
            </div>
            <div className="u-stage__body">
              <h3>{s.event.title}</h3>
              {stageSummary(s.event) ? <p className="u-stage__detail">{stageSummary(s.event)}</p> : null}
              {s.event.status === 'warn' && s.event.detail ? (
                <p className="u-stage__detail u-stage__warn">{s.event.detail}</p>
              ) : null}
            </div>
          </div>
        ))}
        {stages.length === 0 ? <Skeleton count={1} height={72} /> : null}
      </div>

      {warnings.length > 0 ? (
        <section className="u-section">
          <h2 className="u-heading">过程中的取舍</h2>
          <ul className="u-col" style={{ gap: 8, margin: 0, paddingLeft: 18 }}>
            {warnings.map((w, i) => (
              <li key={i} className="u-label" style={{ color: 'var(--warn)' }}>
                {w.title}
                {w.detail ? `：${w.detail}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

/** 各阶段的真实产出物：这一步让生成过程可被检验，而不是装饰性假动画 */
function Artifact({ event }: { event?: GenEvent }) {
  if (!event?.data) return null
  const d = event.data as StageData

  if (event.stage === 'S0' && d.keywords?.length) {
    return (
      <div className="u-wrap" style={{ marginTop: 14 }}>
        {d.keywords.map((k) => (
          <span key={k} className="u-chip" data-on>
            {k}
          </span>
        ))}
        {d.skeleton ? <span className="u-micro">{SKELETON_STORY[d.skeleton] ?? d.skeleton}</span> : null}
      </div>
    )
  }

  if (event.stage === 'S2' && d.candidates) {
    return (
      <p className="u-story" style={{ marginTop: 14 }}>
        从地点库里筛出 {d.candidates} 个候选，接下来按动线试排。
      </p>
    )
  }

  if (event.stage === 'S3' && d.points?.length) {
    return (
      <div style={{ marginTop: 14 }}>
        <RouteSketch route={d.points} height={148} progress={1} animate="linear" frame />
        <p className="u-micro" style={{ margin: '8px 0 0' }}>
          {d.points.length} 处 · {d.km?.toFixed(1)} km · 约 {d.minutes} 分钟
          {d.zones?.length ? ` · 跨 ${d.zones.join(' / ')}` : ''}
        </p>
      </div>
    )
  }

  if (event.stage === 'S4' && d.modes?.length) {
    return (
      <div className="u-wrap" style={{ marginTop: 14 }}>
        {d.modes.map((m, i) => (
          <span key={`${m}-${i}`} className="u-chip" data-on>
            {TASK_MODE[m as keyof typeof TASK_MODE] ?? m} · 难度 {d.difficulty?.[i] ?? '-'}
          </span>
        ))}
      </div>
    )
  }

  if (event.stage === 'S5' && d.title) {
    return (
      <div className="u-col" style={{ marginTop: 14, gap: 6 }}>
        <span className="u-hand" style={{ fontSize: 'var(--fs-heading)' }}>
          {d.title}
        </span>
        {d.worldview ? <p className="u-label" style={{ margin: 0 }}>{d.worldview.slice(0, 90)}{d.worldview.length > 90 ? '…' : ''}</p> : null}
      </div>
    )
  }

  if (event.stage === 'S6' && d.checks?.length) {
    return (
      <ul className="u-col" style={{ marginTop: 14, gap: 6, padding: 0, listStyle: 'none' }}>
        {d.checks.map((c) => (
          <li key={c.rule_id} className="u-row" style={{ gap: 8 }}>
            {c.pass ? <CheckCircle size={14} weight="fill" style={{ color: 'var(--ok)' }} /> : <WarningCircle size={14} weight="fill" style={{ color: 'var(--warn)' }} />}
            <span className="u-label" style={{ margin: 0 }}>
              {c.title}
            </span>
          </li>
        ))}
      </ul>
    )
  }

  return null
}

/** 打字机只用在生成演出，且只打最后一条，避免整屏都在动（design-system §4.3） */
function TypedLine({ text }: { text: string }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    const t = window.setInterval(() => {
      setN((v) => {
        if (v >= text.length) {
          window.clearInterval(t)
          return v
        }
        return v + 2
      })
    }, 26)
    return () => window.clearInterval(t)
  }, [text])
  const shown = text.slice(0, n)
  const typing = n < text.length
  return (
    <p className={`u-story${typing ? ' u-caret' : ''}`} style={{ margin: 0 }}>
      {shown}
    </p>
  )
}

function SignPhase({
  adventure,
  signer,
  setSigner,
  teamSize,
  setTeamSize,
  error,
}: {
  adventure: Adventure
  signer: string
  setSigner: (v: string) => void
  teamSize: number
  setTeamSize: (v: number) => void
  error?: string
}) {
  const points = adventure.nodes.filter((n) => n.kind === 'checkpoint').length
  const meters = adventure.segments.reduce((s, x) => s + x.meters, 0)
  const failedChecks = (adventure.quality.checks ?? []).filter((c) => !c.pass)

  return (
    <>
      <h1 className="u-display-1" style={{ marginTop: 20 }}>{adventure.title}</h1>
      <p className="u-label" style={{ margin: '8px 0 0' }}>
        {adventure.theme} · {formatLabel(adventure.format)} · {adventure.region}
      </p>
      <div className="u-ledger" style={{ marginTop: 18 }}>
        {[
          { k: '点位', v: String(points) },
          { k: '里程', v: `${(meters / 1000).toFixed(1)} km` },
          { k: '时长', v: `${adventure.duration_hours} h` },
          { k: '人数', v: `${teamSize} 人` },
        ].map((c) => (
          <div key={c.k}>
            <b>{c.v}</b>
            <span className="u-micro">{c.k}</span>
          </div>
        ))}
      </div>

      <section className="u-section">
        <h2 className="u-heading">序章</h2>
        <PaperCard torn className="u-story" style={{ padding: 18 }}>
          {adventure.worldview}
        </PaperCard>
        <p className="u-micro" style={{ margin: 0 }}>序章可以读，不能改。</p>
      </section>

      {adventure.quality.checks?.length ? (
        <section className="u-section">
          <h2 className="u-heading">校验清单</h2>
          <PaperCard flat className="u-col" style={{ padding: 4 }}>
            {adventure.quality.checks.map((c) => (
              <div key={c.rule_id} className="u-listitem" style={{ background: 'none' }}>
                {c.pass ? (
                  <CheckCircle size={20} weight="fill" style={{ color: 'var(--ok)', flex: 'none' }} />
                ) : (
                  <WarningCircle size={20} weight="fill" style={{ color: 'var(--warn)', flex: 'none' }} />
                )}
                <span className="u-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontWeight: 700 }}>{c.title}</span>
                  {c.detail ? <span className="u-label">{c.detail}</span> : null}
                </span>
                <span className="u-micro">{c.pass ? '通过' : '待修'}</span>
              </div>
            ))}
          </PaperCard>
          {failedChecks.length > 0 ? (
            <p className="u-label" style={{ margin: 0, color: 'var(--warn)' }}>
              有 {failedChecks.length} 项没通过，仍然可以走，但路上可能会绕一点。
            </p>
          ) : null}
        </section>
      ) : null}

      {/* LLM 未配置时 review 是英文占位串（pending / approved 等），真审校意见只可能是中文 */}
      {adventure.quality.review && /[\u4e00-\u9fa5]/.test(adventure.quality.review) ? (
        <section className="u-section">
          <h2 className="u-heading">审校意见</h2>
          <p className="u-label" style={{ margin: 0 }}>{adventure.quality.review}</p>
        </section>
      ) : null}

      <section className="u-section">
        <h2 className="u-heading">署名与人数</h2>
        <label className="u-label" htmlFor="sign-team">队伍名，会盖在存根上</label>
        <input id="sign-team" className="u-input u-hand" value={signer} onChange={(e) => setSigner(e.target.value)} />
        <span className="u-label">出发人数</span>
        <div className="u-wrap">
          {[1, 2, 3, 4].map((n) => (
            <button key={n} className="u-chip" aria-pressed={teamSize === n} onClick={() => setTeamSize(n)}>
              {n} 人
            </button>
          ))}
        </div>
        <p className="u-micro" style={{ margin: 0 }}>署名与人数可以改，契约条件本身是签下去的。</p>
      </section>

      {error ? <p className="u-label" style={{ color: 'var(--err)', margin: '12px 0 0' }}>{error}</p> : null}
    </>
  )
}
