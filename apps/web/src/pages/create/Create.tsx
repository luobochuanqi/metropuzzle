import type { Icon } from '@phosphor-icons/react'
import {
  ArrowCounterClockwise, ArrowLeft, ArrowRight, BookOpen, Check, Clock, Coffee, Eye, Fire, Images, Lightning, MagicWand, MagnifyingGlass, MapPin, Path,
  PencilSimple, PersonSimpleWalk, PuzzlePiece, Robot, ShieldCheck, Sparkle, TreeStructure, WarningCircle, X,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../../api/client'
import type { Adventure, GenEvent, GenerateRequest, ThemeTag } from '../../api/types'
import { Button, ErrorState, Img, NavBar, Page, Skeleton, Stepper, Tag } from '../../components/ui'
import { TASK_MODE } from '../../lib/labels'
import { useAsync } from '../../lib/useAsync'
import './create.css'

type Pace = NonNullable<GenerateRequest['pace']>

const STEPS = [
  { label: '城市', title: '想去哪里走走？', sub: '选一座城市，开启这次探索。' },
  { label: '片区', title: '从哪片街巷出发？', sub: '选个感兴趣的片区，也可以交给我们。' },
  { label: '兴趣', title: '这次，想发现什么？', sub: '选 3–6 个兴趣，组合出你的探索主题。' },
  { label: '安排', title: '给探索留点时间', sub: '安排好时间，再带上你的同行伙伴。' },
  { label: '步调', title: '想怎样逛这座城？', sub: '按你的步调，安排步行与停留。' },
  { label: '确认', title: '你的探索，即将开始', sub: '确认这些偏好，接下来交给我们规划。' },
]
const LAST_STEP = STEPS.length - 1
const DURATIONS: { key: string; label: string; sub: string; hours?: number }[] = [
  { key: 'half-day', hours: 3.5, label: '3–4 小时', sub: '半日探索' },
  { key: 'full-day', label: '6–8 小时', sub: '一日漫游' },
  { key: 'two-days', label: '2 天', sub: '周末小旅行' },
  { key: 'three-days', label: '3 天', sub: '深度游一城' },
]
const PACES: { key: Pace; label: string; sub: string; icon: Icon }[] = [
  { key: 'relaxed', label: '慢慢逛', sub: '少走几站，多留些停留时间', icon: Coffee },
  { key: 'normal', label: '边走边看', sub: '步行与解谜之间，留好余裕', icon: PersonSimpleWalk },
  { key: 'brisk', label: '多走一点', sub: '步子快一些，探索更多地点', icon: Lightning },
]
const PACE_LABEL: Record<Pace, string> = { relaxed: '慢慢逛', normal: '边走边看', brisk: '多走一点' }
const MIN_TAGS = 3
const MAX_TAGS = 6

/** 流水线八个阶段：事件没到之前也先摆出来，让用户看到完整的工序 */
const STAGES: { key: string; title: string; icon: Icon }[] = [
  { key: 'S0', title: '理解你的偏好', icon: Sparkle },
  { key: 'S1', title: '搭建玩法骨架', icon: TreeStructure },
  { key: 'S2', title: '检索候选地点', icon: MagnifyingGlass },
  { key: 'S3', title: '规划步行动线', icon: Path },
  { key: 'S3.5', title: 'AI 看图挖细节', icon: Eye },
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
  trusted?: number
  pending?: number
  images?: number
  breaks?: number
  rounds?: number
  /** 阶段内的逐条动态：mine 看图 / attack 云玩家攻击 / reauthor 打回重出 */
  kind?: 'mine' | 'attack' | 'reauthor'
  broken?: boolean
}

/** 看图、攻击、重出的逐条动态：AI 自己和自己对抗的过程要让人看见 */
function FeedItem({ e }: { e: GenEvent }) {
  const d = e.data as StageData
  const tone = d.kind === 'mine' ? 'mine' : d.kind === 'reauthor' ? 'redo' : d.broken ? 'broken' : 'held'
  const Ico = d.kind === 'mine' ? Images : d.kind === 'reauthor' ? ArrowCounterClockwise : Robot
  return (
    <li className="cr-feed__item" data-tone={tone}>
      <Ico size={14} weight="bold" />
      <span>
        <b>{e.title}</b>
        {e.detail ? ` · ${e.detail}` : ''}
      </span>
    </li>
  )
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
    case 'S3.5':
      return d.images ? `${d.images} 张照片 · ${d.trusted ?? 0} 处细节经多图印证 · ${d.pending ?? 0} 处待踩点` : undefined
    case 'S4':
      return d.modes?.length
        ? `${[...new Set(d.modes)].map((m) => TASK_MODE[m as keyof typeof TASK_MODE] ?? m).join('、')} · 难度 ${(d.difficulty ?? []).join('/')}` +
            (d.breaks !== undefined ? ` · 云玩家攻破 ${d.breaks} 次、重出 ${d.rounds ?? 0} 轮` : '')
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
  const [durationKey, setDurationKey] = useState('half-day')
  const [team, setTeam] = useState(2)
  const [pace, setPace] = useState<Pace>('normal')
  const [jobId, setJobId] = useState<string>()
  const [submitError, setSubmitError] = useState<string>()
  const [submitting, setSubmitting] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)

  const cities = meta.data?.cities ?? []
  const cityName = city ?? cities[0]?.name
  const cityMeta = cities.find((c) => c.name === cityName)
  const groups = useMemo(() => {
    const out: Record<string, ThemeTag[]> = {}
    for (const t of meta.data?.tags ?? []) (out[t.group] ??= []).push(t)
    return Object.entries(out)
  }, [meta.data])
  const theme = picked.map((t) => t.label).join('、')
  const themeTooLong = Array.from(theme).length > 40
  const tagsReady = picked.length >= MIN_TAGS && picked.length <= MAX_TAGS && !themeTooLong
  const selectedDuration = DURATIONS.find((d) => d.key === durationKey) ?? DURATIONS[0]
  const durLabel = selectedDuration.label
  const durationUnavailable = selectedDuration.hours === undefined
  const canNext = Boolean(meta.data && cityMeta) && (step !== 2 || tagsReady)
  const ready = Boolean(cityMeta) && tagsReady && !durationUnavailable
  const stepHint = durationUnavailable && (step === 3 || step === LAST_STEP)
    ? '全天与多日探索暂未开放生成。'
    : STEPS[step].sub

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.focus({ preventScroll: true })
  }, [step, Boolean(meta.data), jobId])

  const goToStep = (next: number) => {
    setSubmitError(undefined)
    setStep(next)
  }

  const toggle = (t: ThemeTag) =>
    setPicked((prev) => (prev.some((p) => p.key === t.key) ? prev.filter((p) => p.key !== t.key) : prev.length >= MAX_TAGS ? prev : [...prev, t]))

  const generate = async () => {
    if (!cityName || !ready || submitting || selectedDuration.hours === undefined) return
    setSubmitting(true)
    setSubmitError(undefined)
    try {
      const { id } = await api.generate({
        city: cityName,
        region: region || undefined,
        theme,
        duration_hours: selectedDuration.hours,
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

  if (jobId) return <Generating key={jobId} jobId={jobId} onRetry={() => void generate()} onBack={() => setJobId(undefined)} onOpen={(id) => nav('/a/' + id)} />

  return (
    <Page white className={'cr cr-wizard cr-wizard--' + step}>
      <header className="cr-header">
        <div className="cr-header__inner">
          <div className="cr-brand">
            <span className="cr-brand__icon"><MagicWand size={24} weight="bold" aria-hidden="true" /></span>
            <div><b>定制探索</b><small>为好奇心规划</small></div>
          </div>
          <button type="button" className="cr-exit" aria-label="退出定制，返回首页" onClick={() => nav('/')}>
            <X size={22} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </header>

      <section className="cr-body" aria-labelledby="create-heading" key={step}>
        <div className="cr-heading">
          <p className="cr-eyebrow">{String(step + 1).padStart(2, '0')} · {STEPS[step].label}</p>
          <h1 id="create-heading" className="cr-title" ref={heading} tabIndex={-1}>{STEPS[step].title}</h1>
          {submitError ? <p className="cr-error" role="alert"><WarningCircle size={18} weight="bold" aria-hidden="true" />{submitError}</p> : <p className="cr-lead" aria-live="polite">{stepHint}</p>}
        </div>

        {meta.error ? <ErrorState message={meta.error} hint="城市与兴趣暂时没加载出来。" onRetry={meta.reload} /> : null}
        {!meta.data && !meta.error ? <Skeleton count={2} height={150} /> : null}

        {meta.data && step === 0 ? (
          <div className="cr-options">
            <div className="cr-cities" role="radiogroup" aria-label="探索城市">
              {cities.map((c) => {
                const selected = c.name === cityName
                return (
                  <label key={c.name} className="cr-city" data-on={selected || undefined}>
                    <input className="cr-input" type="radio" name="city" value={c.name} checked={selected} onChange={() => {
                      setCity(c.name)
                      setRegion('')
                    }} />
                    <Img src={c.image ?? c.regions.find((r) => r.image)?.image} w={320} h={200} className="cr-city__img" />
                    <span className="cr-city__body">
                      <span><b>{c.name}</b><small>{c.regions.length} 个片区可探索</small></span>
                      <span className="cr-radio" aria-hidden="true">{selected ? <Check size={16} weight="bold" /> : null}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        ) : null}

        {meta.data && step === 1 ? (
          <div className="cr-options cr-region-options" role="radiogroup" aria-label="探索片区">
            <div className="cr-region-toolbar">
              <h2 className="cr-field-title">{cityName}<small>片区偏好</small></h2>
              <label className="cr-region-auto" data-on={!region || undefined}>
                <input className="cr-input" type="radio" name="region" value="" checked={!region} onChange={() => setRegion('')} />
                <Sparkle size={16} weight="bold" aria-hidden="true" />
                <span>帮我选</span>
                {!region ? <Check size={14} weight="bold" aria-hidden="true" /> : null}
              </label>
            </div>
            <div className="cr-regions" data-single={cityMeta?.regions.length === 1 || undefined} style={{ gridTemplateRows: `repeat(${Math.max(1, Math.ceil((cityMeta?.regions.length ?? 0) / 2))}, minmax(0, 1fr))` }}>
              {cityMeta?.regions.map((r) => (
                <label key={r.name} className="cr-region" data-on={region === r.name || undefined}>
                  <input className="cr-input" type="radio" name="region" value={r.name} checked={region === r.name} onChange={() => setRegion(r.name)} />
                  <Img src={r.image} w={300} h={200} className="cr-region__img" />
                  <span className="cr-region__shade" aria-hidden="true" />
                  <span className="cr-region__name">{r.name}</span>
                  <span className="cr-region__check" aria-hidden="true">{region === r.name ? <Check size={14} weight="bold" /> : null}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        {meta.data && step === 2 ? (
          <div className="cr-options cr-interest-options">
            {groups.map(([name, tags]) => (
              <section className="cr-group" key={name} aria-labelledby={'interest-group-' + name}>
                <h2 className="cr-group__title" id={'interest-group-' + name}>{name}</h2>
                <div className="cr-tags">
                  {tags.map((t) => {
                    const selected = picked.some((p) => p.key === t.key)
                    const disabled = !selected && picked.length >= MAX_TAGS
                    return (
                      <label key={t.key} className="cr-tag" data-on={selected || undefined} data-disabled={disabled || undefined}>
                        <input className="cr-input" type="checkbox" aria-label={t.label + (t.hot ? '，热门' : '')} checked={selected} disabled={disabled} onChange={() => toggle(t)} />
                        {t.hot ? <Fire size={13} weight="fill" className="cr-tag__fire" aria-hidden="true" /> : null}
                        <span>{t.label}</span>
                        <span className="cr-checkbox" aria-hidden="true">{selected ? <Check size={15} weight="bold" /> : null}</span>
                        {t.hot ? <i className="cr-tag__hot" aria-hidden="true">热</i> : null}
                      </label>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : null}

        {meta.data && step === 3 ? (
          <div className="cr-options">
            <fieldset className="cr-fieldset cr-fieldset--first">
              <legend className="cr-field-title">准备留多少时间？</legend>
              <div className="cr-seg">
                {DURATIONS.map((d) => (
                  <label key={d.key} data-on={durationKey === d.key || undefined}>
                    <input className="cr-input" type="radio" name="duration" value={d.key} checked={durationKey === d.key} onChange={() => setDurationKey(d.key)} />
                    <b>{d.label}</b><small>{d.sub}</small>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="cr-party">
              <div>
                <h2 id="party-label" className="cr-field-title">几个人同行？</h2>
                <p className="cr-field-hint">包括自己，1–8 人</p>
              </div>
              <span className="cr-stepper" role="group" aria-labelledby="party-label">
                <Stepper value={team} min={1} max={8} onChange={setTeam} />
              </span>
            </div>
          </div>
        ) : null}

        {meta.data && step === 4 ? (
          <div className="cr-options">
            <div className="cr-paces" role="radiogroup" aria-label="探索步调">
              {PACES.map((p) => (
                <label key={p.key} className="cr-pace" data-on={pace === p.key || undefined}>
                  <input className="cr-input" type="radio" name="pace" value={p.key} checked={pace === p.key} onChange={() => setPace(p.key)} />
                  <p.icon size={26} weight="bold" aria-hidden="true" />
                  <span className="cr-pace__copy"><b>{p.label}</b><small>{p.sub}</small></span>
                  <span className="cr-radio" aria-hidden="true">{pace === p.key ? <Check size={16} weight="bold" /> : null}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        {meta.data && step === LAST_STEP ? (
          <div className="cr-options">
            <div className="cr-summary">
              <button type="button" className="cr-summary__row" onClick={() => goToStep(0)} aria-label={'修改目的地：' + cityName + '，' + (region || '按兴趣安排片区')}>
                <MapPin size={22} weight="bold" aria-hidden="true" />
                <span><small>目的地</small><b>{cityName} · {region || '按兴趣安排片区'}</b></span>
                <PencilSimple size={18} weight="bold" aria-hidden="true" />
              </button>
              <button type="button" className="cr-summary__row" onClick={() => goToStep(2)} aria-label={'修改兴趣：' + theme}>
                <Sparkle size={22} weight="bold" aria-hidden="true" />
                <span><small>想发现</small><b>{theme}</b></span>
                <PencilSimple size={18} weight="bold" aria-hidden="true" />
              </button>
              <button type="button" className="cr-summary__row" onClick={() => goToStep(3)} aria-label={'修改时间与同行：' + durLabel + '，' + team + ' 人'}>
                <Clock size={22} weight="bold" aria-hidden="true" />
                <span><small>时间与同行</small><b>{durLabel} · {team} 人同行</b></span>
                <PencilSimple size={18} weight="bold" aria-hidden="true" />
              </button>
              <button type="button" className="cr-summary__row" onClick={() => goToStep(4)} aria-label={'修改步调：' + PACE_LABEL[pace]}>
                <PersonSimpleWalk size={22} weight="bold" aria-hidden="true" />
                <span><small>探索步调</small><b>{PACE_LABEL[pace]}</b></span>
                <PencilSimple size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <footer className="cr-footer">
        <div className="cr-footer__inner">
          {meta.data && step === 2 ? (
            <div className="cr-interest-status" aria-live="polite">
              <span className="cr-count" data-ok={tagsReady || undefined}>已选 {picked.length} / {MAX_TAGS}</span>
              <p className={themeTooLong ? 'cr-error' : 'cr-tip'} role={themeTooLong ? 'alert' : undefined}>
                {themeTooLong ? '组合过长，请移除一个兴趣。' : picked.length < MIN_TAGS ? '再选 ' + (MIN_TAGS - picked.length) + ' 个兴趣。' : picked.length === MAX_TAGS ? '已选满，再点一下可取消。' : '选好了，也可以再添几个。'}
              </p>
            </div>
          ) : null}
          <ol className="cr-progress" aria-label="定制进度">
            {STEPS.map((s, i) => (
              <li key={s.label} data-st={i < step ? 'done' : i === step ? 'on' : undefined} aria-current={i === step ? 'step' : undefined} aria-label={'第 ' + (i + 1) + ' 步：' + s.label}>
                <span />
              </li>
            ))}
          </ol>
          <div className="cr-actions">
            {step > 0 ? <button type="button" className="cr-back" disabled={submitting} onClick={() => goToStep(step - 1)}><ArrowLeft size={20} weight="bold" aria-hidden="true" />上一步</button> : null}
            <Button className="cr-next" disabled={step < LAST_STEP ? !canNext : !ready} busy={submitting} onClick={step < LAST_STEP ? () => goToStep(step + 1) : () => void generate()}>
              {submitting ? '正在提交' : step === LAST_STEP ? durationUnavailable ? '暂未开放生成' : '生成路线' : step === 2 && picked.length < MIN_TAGS ? '再选 ' + (MIN_TAGS - picked.length) + ' 个兴趣' : '下一步'}
              {!submitting && !(step === LAST_STEP && durationUnavailable) ? <ArrowRight size={20} weight="bold" aria-hidden="true" /> : null}
            </Button>
          </div>
        </div>
      </footer>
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
    <Page bar white className="cr cr-generating">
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
          const running = s.key === lastStage && !finished && !failed
          // 阶段内的逐条动态（看图 / 攻击 / 重出）进下方列表，不顶掉阶段标题，也不把进行中的阶段染成「已调整」
          const live = Boolean((e?.data as StageData | undefined)?.kind)
          const st = !e ? 'wait' : e.status === 'fail' ? 'fail' : running ? 'run' : e.status === 'warn' ? 'warn' : 'done'
          const Ico = s.icon
          const summary = e ? stageSummary(e) : undefined
          const feed = events.filter((x) => x.stage === s.key && (x.data as StageData | undefined)?.kind).slice(-6)
          const detail = live ? undefined : st === 'run' || st === 'warn' || st === 'fail' ? (e?.detail ?? summary) : (summary ?? e?.detail)
          return (
            <li key={s.key} className="cr-stage" data-st={st}>
              <span className="cr-stage__icon">
                <Ico size={18} weight="bold" />
              </span>
              <div className="cr-stage__main">
                <div className="cr-stage__title">
                  {live ? s.title : (e?.title ?? s.title)}
                  <span className="cr-stage__st">
                    {st === 'done' ? '完成' : st === 'run' ? '进行中' : st === 'warn' ? '已调整' : st === 'fail' ? '失败' : '等待'}
                  </span>
                </div>
                {detail ? <div className="cr-stage__detail">{detail}</div> : null}
                {feed.length ? (
                  <ul className="cr-feed">
                    {feed.map((x) => (
                      <FeedItem key={x.seq} e={x} />
                    ))}
                  </ul>
                ) : null}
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
            <Button onClick={() => onOpen(adventure.id)}>查看详情</Button>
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
