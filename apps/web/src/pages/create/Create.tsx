import type { Icon } from '@phosphor-icons/react'
import {
  BookOpen, CheckCircle, Clock, Coffee, Fire, Lightning, MagnifyingGlass, MapPin, Path, PersonSimpleWalk, PuzzlePiece, ShieldCheck,
  Sparkle, TreeStructure, Users, WarningCircle,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../../api/client'
import type { Adventure, GenEvent, GenerateRequest, ThemeTag } from '../../api/types'
import { Button, ErrorState, Img, NavBar, Page, Skeleton, Stepper, Tag } from '../../components/ui'
import { TASK_MODE } from '../../lib/labels'
import { useAsync } from '../../lib/useAsync'
import './create.css'

type Pace = NonNullable<GenerateRequest['pace']>

const STEPS = ['城市片区', '兴趣标签', '时长节奏', '确认生成']
const DURATIONS = [
  { hours: 2, label: '2 小时', sub: '轻量体验' },
  { hours: 3, label: '3 小时', sub: '经典时长' },
  { hours: 4, label: '4 小时', sub: '深度探索' },
  { hours: 6, label: '半日+', sub: '一整个下午' },
]
const PACES: { key: Pace; label: string; sub: string; icon: Icon; color: string }[] = [
  { key: 'relaxed', label: '悠闲', sub: '点位少而精，停留久', icon: Coffee, color: 'var(--gold)' },
  { key: 'normal', label: '适中', sub: '边走边看，6 站上下', icon: PersonSimpleWalk, color: 'var(--brand)' },
  { key: 'brisk', label: '快走', sub: '点位密集，适合竞速', icon: Lightning, color: 'var(--orange)' },
]
const PACE_LABEL: Record<Pace, string> = { relaxed: '悠闲', normal: '适中', brisk: '快走' }
const MIN_TAGS = 3
const MAX_TAGS = 6

/** 流水线七个阶段：事件没到之前也先摆出来，让用户看到完整的工序 */
const STAGES: { key: string; title: string; icon: Icon }[] = [
  { key: 'S0', title: '理解你的偏好', icon: Sparkle },
  { key: 'S1', title: '搭建玩法骨架', icon: TreeStructure },
  { key: 'S2', title: '检索候选地点', icon: MagnifyingGlass },
  { key: 'S3', title: '规划步行动线', icon: Path },
  { key: 'S4', title: '设计现场谜题', icon: PuzzlePiece },
  { key: 'S5', title: '撰写世界观', icon: BookOpen },
  { key: 'S6', title: '质量校验', icon: ShieldCheck },
]

type StageData = {
  keywords?: string[]
  format?: string
  nodes?: number
  candidates?: number
  km?: number
  minutes?: number
  modes?: string[]
  difficulty?: number[]
  title?: string
  checks?: { pass: boolean }[]
}

/** 阶段产出的一句话摘要：把真实数据摆出来，而不是转圈 */
function stageSummary(e: GenEvent): string | undefined {
  const d = (e.data ?? {}) as StageData
  switch (e.stage) {
    case 'S0':
      return d.keywords?.length ? `关键词 ${d.keywords.join(' / ')}` : undefined
    case 'S1':
      return d.nodes ? `${d.format === 'region_unlock' ? '区域解锁制' : '顺序制'} · ${d.nodes} 站` : undefined
    case 'S2':
      return d.candidates ? `从地点库筛出 ${d.candidates} 个候选` : undefined
    case 'S3':
      return d.km ? `${d.km.toFixed(1)} km · 步行约 ${d.minutes} 分钟` : undefined
    case 'S4':
      return d.modes?.length
        ? `${[...new Set(d.modes)].map((m) => TASK_MODE[m as keyof typeof TASK_MODE] ?? m).join('、')} · 难度 ${(d.difficulty ?? []).join('/')}`
        : undefined
    case 'S5':
      return d.title ? `《${d.title}》` : undefined
    case 'S6':
      return d.checks ? `${d.checks.filter((c) => c.pass).length}/${d.checks.length} 项通过` : undefined
    default:
      return undefined
  }
}

export function Component() {
  const nav = useNavigate()
  const meta = useAsync(() => api.meta(), [])
  const [step, setStep] = useState(0)
  const [city, setCity] = useState<string>()
  const [region, setRegion] = useState('')
  const [picked, setPicked] = useState<ThemeTag[]>([])
  const [hours, setHours] = useState(3)
  const [team, setTeam] = useState(2)
  const [pace, setPace] = useState<Pace>('normal')
  const [jobId, setJobId] = useState<string>()
  const [submitError, setSubmitError] = useState<string>()
  const [submitting, setSubmitting] = useState(false)

  const cities = meta.data?.cities ?? []
  const cityName = city ?? cities[0]?.name
  const cityMeta = cities.find((c) => c.name === cityName)
  const groups = useMemo(() => {
    const out: Record<string, ThemeTag[]> = {}
    for (const t of meta.data?.tags ?? []) (out[t.group] ??= []).push(t)
    return Object.entries(out)
  }, [meta.data])
  const durLabel = DURATIONS.find((d) => d.hours === hours)?.label ?? `${hours} 小时`
  const preview = picked.length
    ? `${picked.map((t) => t.label).join('、')} 主题的${hours >= 6 ? '半日' : durLabel}解谜`
    : '选几个你感兴趣的标签，AI 为你定制路线'

  const canNext = step === 0 ? Boolean(cityName) : step === 1 ? picked.length >= MIN_TAGS : true

  const toggle = (t: ThemeTag) =>
    setPicked((prev) => (prev.some((p) => p.key === t.key) ? prev.filter((p) => p.key !== t.key) : prev.length >= MAX_TAGS ? prev : [...prev, t]))

  const generate = async () => {
    if (!cityName) return
    setSubmitting(true)
    setSubmitError(undefined)
    try {
      const { id } = await api.generate({
        city: cityName,
        region: region || undefined,
        theme: picked.map((t) => t.label).join('、'),
        duration_hours: hours,
        team_size: team,
        pace,
      })
      setJobId(id)
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : '提交没成功，检查网络后重试。')
    } finally {
      setSubmitting(false)
    }
  }

  if (jobId) return <Generating key={jobId} jobId={jobId} onRetry={() => void generate()} onBack={() => setJobId(undefined)} onOpen={(id) => nav(`/a/${id}`)} />

  return (
    <Page bar white className="cr">
      <NavBar title="AI 定制探险" onBack={step > 0 ? () => setStep(step - 1) : undefined} />
      <div className="cr-steps">
        {STEPS.map((s, i) => (
          <div key={s} className="cr-steps__item" data-st={i < step ? 'done' : i === step ? 'on' : undefined}>
            <span className="cr-steps__no">{i < step ? <CheckCircle size={18} weight="fill" /> : i + 1}</span>
            <span className="cr-steps__label">{s}</span>
          </div>
        ))}
      </div>

      {meta.error ? <ErrorState message={meta.error} hint="城市与标签没加载出来。" onRetry={meta.reload} /> : null}
      {!meta.data && !meta.error ? (
        <div className="k-pad" style={{ paddingTop: 16 }}>
          <Skeleton count={3} height={110} />
        </div>
      ) : null}

      {meta.data && step === 0 ? (
        <div className="cr-body">
          <h2 className="cr-h">想在哪座城市探险？</h2>
          <div className="cr-cities">
            {cities.map((c) => (
              <button key={c.name} type="button" className="cr-city" data-on={c.name === cityName || undefined} onClick={() => {
                setCity(c.name)
                setRegion('')
              }}>
                <Img src={c.image ?? c.regions.find((r) => r.image)?.image} w={170} h={110} className="cr-city__img">
                  <span className="cr-city__name">{c.name}</span>
                  <span className="cr-city__sub">{c.regions.length} 个片区 · {c.regions.reduce((s, r) => s + r.poi_count, 0)} 个点位</span>
                  {c.name === cityName ? <CheckCircle className="cr-city__check" size={22} weight="fill" /> : null}
                </Img>
              </button>
            ))}
          </div>
          <h2 className="cr-h">
            选择片区 <small>可不选</small>
          </h2>
          <div className="cr-regions">
            <button type="button" className="cr-region cr-region--any" data-on={region === '' || undefined} onClick={() => setRegion('')}>
              <Sparkle size={26} weight="fill" />
              <b>不限</b>
              <span>AI 帮我选</span>
            </button>
            {cityMeta?.regions.map((r) => (
              <button key={r.name} type="button" className="cr-region" data-on={region === r.name || undefined} onClick={() => setRegion(r.name)}>
                <Img src={r.image} w={110} h={72} className="cr-region__img" />
                <b className="k-ellipsis">{r.name}</b>
                <span>{r.poi_count} 个点位</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {meta.data && step === 1 ? (
        <div className="cr-body">
          <div className="cr-tagbar">
            <div className="k-spread">
              <h2 className="cr-h" style={{ margin: 0 }}>你对什么感兴趣？</h2>
              <span className="cr-count" data-ok={picked.length >= MIN_TAGS || undefined}>
                已选 <b className="k-num">{picked.length}</b>/{MAX_TAGS}
              </span>
            </div>
            <p className="cr-preview k-ellipsis">{preview}</p>
          </div>
          {groups.map(([g, tags]) => (
            <section key={g} className="cr-group">
              <h3>{g}</h3>
              <div className="cr-tags">
                {tags.map((t) => {
                  const on = picked.some((p) => p.key === t.key)
                  return (
                    <button
                      key={t.key}
                      type="button"
                      className="cr-tag"
                      data-on={on || undefined}
                      disabled={!on && picked.length >= MAX_TAGS}
                      onClick={() => toggle(t)}
                    >
                      {t.hot ? <Fire size={13} weight="fill" className="cr-tag__fire" /> : null}
                      {t.label}
                      {on ? <CheckCircle size={14} weight="fill" /> : null}
                      {t.hot ? <i className="cr-tag__hot">热</i> : null}
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
          <p className="cr-tip k-muted">至少选 {MIN_TAGS} 个、最多 {MAX_TAGS} 个，标签越具体路线越贴题。</p>
        </div>
      ) : null}

      {meta.data && step === 2 ? (
        <div className="cr-body">
          <h2 className="cr-h">玩多久？</h2>
          <div className="cr-seg">
            {DURATIONS.map((d) => (
              <button key={d.hours} type="button" data-on={hours === d.hours || undefined} onClick={() => setHours(d.hours)}>
                <b>{d.label}</b>
                <span>{d.sub}</span>
              </button>
            ))}
          </div>
          <div className="cr-row">
            <div>
              <h2 className="cr-h" style={{ margin: 0 }}>几个人？</h2>
              <span className="k-muted" style={{ fontSize: 12 }}>组队可分工解谜，最多 8 人</span>
            </div>
            <Stepper value={team} min={1} max={8} unit="人" onChange={setTeam} />
          </div>
          <h2 className="cr-h">走路节奏</h2>
          <div className="cr-paces">
            {PACES.map((p) => (
              <button key={p.key} type="button" className="cr-pace" data-on={pace === p.key || undefined} onClick={() => setPace(p.key)}>
                <p.icon className="cr-pace__icon" size={28} weight="duotone" color={p.color} />
                <b>{p.label}</b>
                <span>{p.sub}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {meta.data && step === 3 ? (
        <div className="cr-body">
          <div className="cr-confirm">
            <Img src={cityMeta?.regions.find((r) => r.name === region)?.image ?? cityMeta?.image} w={358} h={130} className="cr-confirm__img">
              <div className="cr-confirm__cap">
                <Tag tone="glass">AI 定制</Tag>
                <div className="cr-confirm__title">{preview}</div>
              </div>
            </Img>
            <dl className="cr-sum">
              <div>
                <dt><MapPin size={15} /> 城市片区</dt>
                <dd>{cityName} · {region || 'AI 帮我选'}</dd>
              </div>
              <div>
                <dt><Sparkle size={15} /> 兴趣标签</dt>
                <dd className="cr-sum__tags">
                  {picked.map((t) => (
                    <Tag key={t.key} tone="brand">{t.label}</Tag>
                  ))}
                </dd>
              </div>
              <div>
                <dt><Clock size={15} /> 时长</dt>
                <dd>{durLabel}</dd>
              </div>
              <div>
                <dt><Users size={15} /> 人数</dt>
                <dd>{team} 人</dd>
              </div>
              <div>
                <dt><PersonSimpleWalk size={15} /> 节奏</dt>
                <dd>{PACE_LABEL[pace]}</dd>
              </div>
            </dl>
          </div>
          <p className="cr-tip k-muted">AI 会实时检索真实地点、规划步行路线、出题并做 17 项质量校验，通常 10–20 秒。</p>
          {submitError ? <p className="cr-error"><WarningCircle size={14} weight="fill" /> {submitError}</p> : null}
        </div>
      ) : null}

      <div className="k-bar">
        {step > 0 ? (
          <div className="k-bar__side">
            <Button variant="secondary" onClick={() => setStep(step - 1)}>上一步</Button>
          </div>
        ) : null}
        <div className="k-bar__main">
          {step < 3 ? (
            <Button disabled={!canNext} onClick={() => setStep(step + 1)}>
              {step === 1 && picked.length < MIN_TAGS ? `再选 ${MIN_TAGS - picked.length} 个标签` : '下一步'}
            </Button>
          ) : (
            <Button variant="warm" busy={submitting} onClick={() => void generate()}>
              <Sparkle size={18} weight="fill" /> {submitting ? '正在提交…' : 'AI 生成'}
            </Button>
          )}
        </div>
      </div>
    </Page>
  )
}

/** 生成进度：SSE 连接时服务端从头重放，断线重连不丢阶段 */
function Generating({ jobId, onRetry, onBack, onOpen }: { jobId: string; onRetry: () => void; onBack: () => void; onOpen: (id: string) => void }) {
  const [events, setEvents] = useState<GenEvent[]>([])
  const [adventure, setAdventure] = useState<Adventure>()
  const [loadError, setLoadError] = useState<string>()
  const [startedAt] = useState(Date.now)
  const [now, setNow] = useState(Date.now)

  useEffect(() => api.streamGeneration(jobId, (e) => setEvents((prev) => [...prev, e])), [jobId])

  const tail = events[events.length - 1]
  const failed = tail?.stage === 'error' || tail?.status === 'fail'
  const advId = tail?.stage === 'done' ? (tail.data as { adventure_id?: string } | undefined)?.adventure_id : undefined
  const finished = tail?.stage === 'done'

  useEffect(() => {
    if (finished || failed) return
    const t = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(t)
  }, [finished, failed])

  useEffect(() => {
    if (!finished) return
    if (!advId) {
      setLoadError('生成结束但没拿到活动编号，请重新生成。')
      return
    }
    let alive = true
    api.adventure(advId).then(
      (a) => alive && setAdventure(a),
      (e: unknown) => alive && setLoadError(e instanceof Error ? e.message : '路线没加载出来。'),
    )
    return () => {
      alive = false
    }
  }, [finished, advId])

  // 每个阶段取最后一条事件；当前阶段 = 最后出现且未完成的那个
  const latest = useMemo(() => {
    const m: Record<string, GenEvent> = {}
    for (const e of events) if (e.stage.startsWith('S')) m[e.stage] = e
    return m
  }, [events])
  const lastStage = [...events].reverse().find((e) => e.stage.startsWith('S'))?.stage

  const checks = adventure?.quality.checks ?? []
  const stops = adventure?.nodes.filter((n) => n.kind === 'checkpoint').length ?? 0
  const meters = adventure?.segments.reduce((s, x) => s + x.meters, 0) ?? 0
  const error = loadError ?? (failed ? tail?.detail || tail?.title || '生成中断了。' : undefined)
  const done = STAGES.filter((s) => latest[s.key] && (s.key !== lastStage || finished)).length

  return (
    <Page bar className="cr">
      <NavBar title="AI 正在定制" onBack={onBack} />
      <div className="cr-gen-head">
        <div className="cr-gen-head__orb" data-busy={!finished && !failed ? '' : undefined}>
          <Sparkle size={30} weight="fill" />
        </div>
        <div>
          <div className="cr-gen-head__title">{failed ? '生成中断' : finished ? '路线生成完成' : (tail?.title ?? '正在连接生成引擎')}</div>
          <div className="cr-gen-head__sub k-num">
            {((now - startedAt) / 1000).toFixed(1)}s · 阶段 {done}/{STAGES.length}
          </div>
        </div>
      </div>
      <div className="cr-gen-bar">
        <i style={{ width: `${(done / STAGES.length) * 100}%` }} />
      </div>

      <ol className="cr-stages k-card">
        {STAGES.map((s) => {
          const e = latest[s.key]
          const st = !e ? 'wait' : e.status === 'fail' ? 'fail' : e.status === 'warn' ? 'warn' : s.key === lastStage && !finished && !failed ? 'run' : 'done'
          const Ico = s.icon
          const summary = e ? stageSummary(e) : undefined
          return (
            <li key={s.key} className="cr-stage" data-st={st}>
              <span className="cr-stage__icon">
                <Ico size={18} weight="bold" />
              </span>
              <div className="cr-stage__main">
                <div className="cr-stage__title">
                  {e?.title ?? s.title}
                  <span className="cr-stage__st">
                    {st === 'done' ? '完成' : st === 'run' ? '进行中' : st === 'warn' ? '已调整' : st === 'fail' ? '失败' : '等待'}
                  </span>
                </div>
                {summary || e?.detail ? <div className="cr-stage__detail">{st === 'run' || st === 'warn' || st === 'fail' ? (e?.detail ?? summary) : (summary ?? e?.detail)}</div> : null}
              </div>
            </li>
          )
        })}
      </ol>

      {error ? (
        <div className="k-card" style={{ margin: '12px var(--pad-x) 0' }}>
          <ErrorState message={error} hint="你的选择都还在，可以直接重试。" onRetry={onRetry} retryLabel="重新生成" />
        </div>
      ) : null}

      {adventure ? (
        <div
          className="cr-result k-card"
          ref={(el) => {
            // 生成完成是全流程的高光时刻：结果卡出现在折叠线以下时自动滚入视野
            el?.scrollIntoView({ behavior: 'smooth', block: 'end' })
          }}
        >
          <Img src={adventure.cover} w={358} h={150} className="cr-result__img">
            <Tag tone="green" solid className="cr-result__tag">
              新鲜出炉
            </Tag>
          </Img>
          <div className="cr-result__body">
            <div className="cr-result__title">{adventure.title}</div>
            <div className="cr-result__sub k-ellipsis">{adventure.subtitle}</div>
            <div className="cr-result__stats">
              <span><b className="k-num">{stops}</b>站点</span>
              <span><b className="k-num">{(meters / 1000 || adventure.distance_km).toFixed(1)}</b>公里</span>
              <span><b className="k-num">{adventure.duration_hours}</b>小时</span>
              <span><b className="k-num">{checks.filter((c) => c.pass).length}/{checks.length}</b>校验通过</span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="k-bar">
        <div className="k-bar__main">
          {adventure ? (
            <Button variant="warm" onClick={() => onOpen(adventure.id)}>查看详情</Button>
          ) : failed || loadError ? (
            <Button onClick={onRetry}>重新生成</Button>
          ) : (
            <Button disabled busy>AI 生成中…</Button>
          )}
        </div>
      </div>
    </Page>
  )
}
