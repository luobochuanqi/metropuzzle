import { ArrowsClockwise, House, Images, NotePencil, Signpost, Trophy } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { PosterSheet } from '../components/PosterSheet'
import { BottomBar, Button, ErrorState, Img, NavBar, Page, Section, Skeleton, StarRater, Tag, toast } from '../components/ui'
import { dateTime, dur, integrityOf } from '../lib/labels'
import { useAsync } from '../lib/useAsync'
import './result.css'

const POSTER_SEEN_KEY = 'mp.posterShown'
const CONFETTI = ['#FFD36B', '#FF8A3D', '#5FA0FF', '#12B76A', '#F5483B', '#B39CFF']

/** 结算：庆祝头图 + 成绩卡 + 评分 + 纪念海报（完赛后自动弹一次）+ 发布社区 + 后勤推荐 */
export function Component() {
  const { sid = '' } = useParams()
  const nav = useNavigate()
  const play = useAsync(() => api.play(sid), [sid])
  const [rating, setRating] = useState<number>()
  const [poster, setPoster] = useState(false)

  const s = play.data?.session
  const a = play.data?.adventure
  const rank = useAsync(() => (a ? api.rankings('speed', a.id) : Promise.resolve(undefined)), [a?.id])
  const services = useAsync(() => (a ? api.services(a.id) : Promise.resolve(undefined)), [a?.id])

  const meters = useMemo(() => (a?.segments ?? []).reduce((sum, seg) => sum + seg.meters, 0), [a])
  const hints = useMemo(() => Object.values(s?.hints_used ?? {}).reduce((x, y) => x + y, 0), [s])
  const mine = rank.data?.teams?.find((t) => t.team_name === s?.team_name)
  // 结算口径只数 checkpoint：solved_nodes 含终局节点，直接用会写出「9 / 8 站」
  const checkpointIds = (a?.nodes ?? []).filter((n) => n.kind === 'checkpoint').map((n) => n.id)
  const grade = integrityOf(hints, 4)
  const finished = Boolean(s?.finished_at)

  // 完赛后自动弹一次海报；看过就不再打扰
  useEffect(() => {
    if (!finished) return
    try {
      const seen = JSON.parse(localStorage.getItem(POSTER_SEEN_KEY) ?? '[]') as string[]
      if (seen.includes(sid)) return
      localStorage.setItem(POSTER_SEEN_KEY, JSON.stringify([...seen, sid]))
    } catch (e) {
      console.warn('海报标记读写失败', e)
    }
    const t = window.setTimeout(() => setPoster(true), 1200)
    return () => window.clearTimeout(t)
  }, [finished, sid])

  if (play.error)
    return (
      <Page>
        <NavBar title="探险成绩" />
        <ErrorState message={play.error} hint="成绩在服务端，重试一次通常就能拿到。" onRetry={play.reload} />
      </Page>
    )
  if (!s || !a)
    return (
      <Page>
        <NavBar title="探险成绩" />
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={3} height={140} />
        </div>
      </Page>
    )

  const tour = services.data?.sections.find((x) => x.kind === 'tour' && x.items.length)
  const pics = [...s.photos, ...s.memories].map((p) => p.url)
  const rated = s.rating ?? rating

  return (
    <Page bar className="rs">
      <NavBar clear title="探险成绩" onBack={() => nav('/')} />
      <header className="rs-hero">
        <div className="rs-confetti" aria-hidden="true">
          {Array.from({ length: 18 }, (_, i) => (
            <i
              key={i}
              style={{
                left: `${(i * 37) % 100}%`,
                background: CONFETTI[i % CONFETTI.length],
                animationDelay: `${(i % 6) * 0.35}s`,
                animationDuration: `${2.6 + (i % 4) * 0.5}s`,
              }}
            />
          ))}
        </div>
        <div className="rs-hero__badge">
          <Trophy size={40} weight="fill" />
        </div>
        <h1 className="rs-hero__title">{finished ? '恭喜完赛！' : '探险进行中'}</h1>
        <p className="rs-hero__sub k-ellipsis">
          {a.title} · {s.team_name}
        </p>
        <p className="rs-hero__time">
          {dateTime(s.started_at)}
          {s.finished_at ? ` - ${dateTime(s.finished_at).split('· ')[1] ?? ''}` : ''}
        </p>
      </header>

      <div className="rs-score k-card">
        <div className="rs-score__head">
          <span>
            总得分 <b className="k-num">{s.score}</b>
          </span>
          <Tag tone={grade === 'A' ? 'gold' : grade === 'B' ? 'brand' : 'gray'} solid>
            {grade === 'A' ? '零提示 · 完整度 A' : `完整度 ${grade}`}
          </Tag>
        </div>
        <div className="rs-score__grid">
          <div><b className="k-num">{dur(s.elapsed_sec)}</b><span>用时</span></div>
          <div><b className="k-num">{mine ? `No.${mine.rank}` : '—'}</b><span>疾风榜名次</span></div>
          <div><b className="k-num">{hints}</b><span>使用提示</span></div>
          <div><b className="k-num">{(meters / 1000 || a.distance_km).toFixed(1)}<small>km</small></b><span>步行里程</span></div>
          <div><b className="k-num">{checkpointIds.filter((id) => s.solved_nodes.includes(id)).length}/{checkpointIds.length}</b><span>破解站点</span></div>
        </div>
      </div>

      <Section title="给这条路线打个分">
        <div className="k-card rs-rate">
          <StarRater
            value={rated}
            disabled={rated !== undefined}
            onRate={(stars) => {
              setRating(stars)
              api.rate(sid, stars).then(
                () => toast('感谢评分！'),
                (e: unknown) => {
                  console.warn('评分提交失败', e)
                  setRating(undefined)
                  toast('评分没提交上，请重试')
                },
              )
            }}
          />
          <span className="k-muted">{rated ? `已评 ${rated} 星，评分提交后不可修改` : '点一下即提交，不可修改'}</span>
        </div>
      </Section>

      <Section title="留下纪念">
        <div className="rs-actions">
          <button type="button" className="k-card rs-action" onClick={() => setPoster(true)} disabled={!finished}>
            <i style={{ background: 'var(--grad-warm)' }}><Images size={22} weight="fill" /></i>
            <b>纪念海报</b>
            <span>{finished ? '路线 + 照片 + 成绩' : '完赛后解锁'}</span>
          </button>
          <button type="button" className="k-card rs-action" onClick={() => nav(`/post/new?sid=${sid}`)} disabled={!finished}>
            <i style={{ background: 'var(--grad-brand)' }}><NotePencil size={22} weight="fill" /></i>
            <b>发布到社区</b>
            <span>{finished ? '分享你的行程档案' : '完赛后可发布'}</span>
          </button>
        </div>
        {pics.length ? (
          <div className="rs-pics">
            {pics.slice(0, 6).map((u) => (
              <img key={u} src={u} alt="途中照片" loading="lazy" />
            ))}
          </div>
        ) : null}
      </Section>

      <Section title="下一站去哪" to={`/a/${a.id}/services`} more="全部后勤">
        {tour ? (
          <div className="k-card rs-tour">
            {tour.items.slice(0, 2).map((it) => (
              <a key={it.url} href={it.url} target="_blank" rel="noopener" className="rs-tour__row">
                <Img src={it.image} w={76} h={76} radius={8} className="rs-tour__img" />
                <span className="rs-tour__main">
                  <b className="k-clamp2">{it.title}</b>
                  {it.subtitle ? <small className="k-ellipsis">{it.subtitle}</small> : null}
                  {it.price !== undefined ? (
                    <em className="k-num">
                      ¥{it.price}<small>起</small>
                    </em>
                  ) : null}
                </span>
              </a>
            ))}
          </div>
        ) : (
          <Link to={`/a/${a.id}/services`} className="k-card rs-svc">
            <Signpost size={22} weight="fill" />
            <span>
              <b>沿线补给与返程</b>
              <small>门票、餐饮、酒店、跟团游都在这里</small>
            </span>
          </Link>
        )}
        <Button variant="ghost" block className="rs-again" onClick={() => nav('/create')}>
          <ArrowsClockwise size={16} /> 再来一场 · AI 定制新路线
        </Button>
      </Section>

      <BottomBar
        side={
          <button type="button" className="rs-side" onClick={() => nav('/')}>
            <House size={22} />
            首页
          </button>
        }
      >
        <Button variant="secondary" onClick={() => nav(`/a/${a.id}`)}>
          再玩一次
        </Button>
        <Button variant="warm" disabled={!finished} onClick={() => setPoster(true)}>
          生成海报
        </Button>
      </BottomBar>

      <PosterSheet sessionId={sid} open={poster} onClose={() => setPoster(false)} />
    </Page>
  )
}
