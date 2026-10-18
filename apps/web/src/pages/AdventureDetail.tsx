import {
  BookOpenText, Bed, CaretDown, CaretRight, CheckCircle, Footprints, ForkKnife, Heart, Lightbulb, MapPinLine, PuzzlePiece, ShareNetwork,
  PresentationChart, Signpost, Ticket, Train, Trophy, WarningCircle,
} from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import { AdventureCard } from '../components/AdventureCard'
import { BottomBar, Button, Carousel, Cell, ErrorState, NavBar, Page, Section, Skeleton, Stars, Tag, toast } from '../components/ui'
import { difficultyMark, dur, formatLabel, wan } from '../lib/labels'
import { shareLink } from '../lib/share'
import { useAsync } from '../lib/useAsync'
import { CityMap } from '../map/CityMap'
import { routeLines, routeMarkers } from '../map/route'
import './detail.css'

const FAV_KEY = 'mp.fav'
const readFav = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

const HOW = [
  { icon: MapPinLine, title: '按线索出发', desc: '只给线索不给地名，跟着路线走到现场' },
  { icon: Footprints, title: '到达打卡', desc: '到点后点「到达打卡」，解锁本站谜题' },
  { icon: PuzzlePiece, title: '现场解谜', desc: '观察、拍照、补全……答案都在实地' },
  { icon: Lightbulb, title: '四级提示', desc: '卡住可逐级领取提示，越往后代价越大' },
  { icon: Trophy, title: '终局口令', desc: '集齐每站碎片，拼出最后的口令' },
]

/** 探险详情：实景头图 + 路线信息 + 玩法说明；未解锁点位只显示序号 */
export function Component() {
  const { id = '' } = useParams()
  const [search] = useSearchParams()
  const fromPost = search.get('from_post')
  const nav = useNavigate()
  const adv = useAsync(() => api.adventure(id), [id])
  const ranks = useAsync(() => api.rankings('speed', id), [id])
  const similar = useAsync(() => api.adventures(), [])
  const [fav, setFav] = useState(() => readFav().includes(id))
  const [storyOpen, setStoryOpen] = useState(false)
  const [checksOpen, setChecksOpen] = useState(false)

  const a = adv.data
  const markers = useMemo(() => (a ? routeMarkers(a) : []), [a])
  const lines = useMemo(() => (a ? routeLines(a) : []), [a])

  if (adv.error)
    return (
      <Page>
        <NavBar title="探险详情" />
        <ErrorState message={adv.error} hint="活动仍然存在，重试一次即可。" onRetry={adv.reload} />
      </Page>
    )
  if (!a)
    return (
      <Page>
        <NavBar clear />
        <div className="k-sk" style={{ height: 300, borderRadius: 0 }} />
        <div className="k-pad" style={{ marginTop: 12 }}>
          <Skeleton count={3} height={120} />
        </div>
      </Page>
    )

  const stops = a.nodes.filter((n) => n.kind === 'checkpoint')
  const checks = a.quality.checks ?? []
  const passed = checks.filter((c) => c.pass).length
  const goodRate = a.stats.rating > 0 ? Math.min(100, Math.round((a.stats.rating / 5) * 100)) : 98
  // 头图只用公开字段里已有的图，配文只写序号与片区，不带地名
  const slides = [
    { img: a.cover, title: a.city, sub: a.region },
    ...stops.flatMap((n, i) => (n.poi?.images?.[0] ? [{ img: n.poi.images[0], title: `第 ${i + 1} 站`, sub: n.poi.region ?? n.zone }] : [])),
  ].filter((s, i) => i === 0 || s.img !== a.cover)
  const teams = ranks.data?.teams?.slice(0, 3) ?? []
  const others = (similar.data ?? []).filter((x) => x.id !== a.id && x.city === a.city).slice(0, 4)
  const go = `/contract/${a.id}${fromPost ? `?from_post=${encodeURIComponent(fromPost)}` : ''}`

  return (
    <Page bar white className="dt">
      <NavBar
        clear
        title={a.title}
        right={
          <button type="button" className="k-nav__btn" aria-label="分享" onClick={() => void shareLink(a.title)}>
            <ShareNetwork size={20} />
          </button>
        }
      />
      <Carousel items={slides} height={300} />

      <div className="dt-info">
        <div className="dt-eyebrow">
          {a.origin === 'official' ? <Tag tone="brand">官方</Tag> : <Tag tone="brand">AI 定制</Tag>}
          <span>{formatLabel(a.format)}</span>
          {a.scope === 'cross_city' ? <Tag tone="gray">跨城</Tag> : null}
        </div>
        <h1 className="dt-title">{a.title}</h1>
        {a.subtitle ? <p className="dt-sub">{a.subtitle}</p> : null}
        <p className="dt-location"><MapPinLine size={16} />{a.city} · {a.region}</p>
        <div className="dt-proof">
          {a.stats.rating > 0 ? <Stars value={a.stats.rating} size={13} /> : null}
          <span className="dt-proof__item"><b className="k-num">{wan(a.stats.completions)}</b> 人玩过</span>
          <span className="dt-proof__item"><b className="k-num">{goodRate}%</b> 好评</span>
        </div>
        {a.tags?.length ? (
          <div className="dt-tags">
            {a.tags.slice(0, 3).map((t) => <Tag key={t} tone="gray">{t}</Tag>)}
          </div>
        ) : null}
        <div className="dt-params">
          <div><b className="k-num">{a.duration_hours}<small>h</small></b><span>建议时长</span></div>
          <div><b className="k-num">{a.distance_km}<small>km</small></b><span>步行距离</span></div>
          <div><b className="k-num">{stops.length}<small>站</small></b><span>线索点位</span></div>
          <div><b className="dt-diff">{difficultyMark(a.difficulty)}</b><span>难度</span></div>
        </div>
        {a.best_time ? <p className="dt-best">推荐时段 · {a.best_time} · {a.team_size}</p> : null}
      </div>

      <Section title="路线预览" sub="到达后才揭晓地名">
        <div className="dt-card dt-map">
          <CityMap city={a.city} markers={markers} lines={lines} interactive={false} padding={{ top: 28, bottom: 60, left: 28, right: 28 }} />
          <div className="dt-map__legend">
            <span><i className="dt-dot dt-dot--start" />起点</span>
            <span><i className="dt-dot" />线索点位</span>
            <span>{stops.length} 站 · 约 {a.distance_km} km</span>
          </div>
        </div>
      </Section>

      <Section title="序章">
        <div className="dt-card dt-story">
          <BookOpenText size={20} className="dt-story__mark" />
          <p className={storyOpen ? '' : 'dt-clamp4'}>{a.worldview}</p>
          <button type="button" className="dt-more" aria-expanded={storyOpen} onClick={() => setStoryOpen(!storyOpen)}>
            {storyOpen ? '收起' : '展开全文'} <CaretDown size={12} style={{ transform: storyOpen ? 'rotate(180deg)' : undefined }} />
          </button>
        </div>
      </Section>

      <Section title="玩法说明">
        <div className="dt-card dt-how">
          {HOW.map((h, i) => (
            <div key={h.title} className="dt-how__step">
              <span className="dt-how__icon"><h.icon size={21} /></span>
              <div className="dt-how__copy">
                <b>{h.title}</b>
                <p>{h.desc}</p>
              </div>
              <span className="dt-how__number k-num">{String(i + 1).padStart(2, '0')}</span>
            </div>
          ))}
        </div>
      </Section>

      {checks.length ? (
        <Section title="质量校验" sub="AI 出题后逐条自检">
          <div className="dt-card">
            <button type="button" className="dt-check-head" aria-expanded={checksOpen} onClick={() => setChecksOpen(!checksOpen)}>
              <CheckCircle size={22} weight="fill" color="var(--green)" />
              <span>
                通过 <b className="k-num">{passed}/{checks.length}</b> 项
                {passed < checks.length ? <em>，{checks.length - passed} 项待优化</em> : <em>，全部达标</em>}
              </span>
              <CaretDown size={14} style={{ transform: checksOpen ? 'rotate(180deg)' : undefined }} />
            </button>
            {checksOpen ? (
              <ul className="dt-checks">
                {checks.map((c) => (
                  <li key={c.rule_id}>
                    {c.pass ? <CheckCircle size={16} weight="fill" color="var(--green)" /> : <WarningCircle size={16} weight="fill" color="var(--gold)" />}
                    <span>
                      {c.title}
                      {c.detail ? <small>{c.detail}</small> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section title="探险后勤" sub="门票 · 餐饮 · 住宿 一站订">
        <Link to={`/a/${a.id}/services`} className="dt-card dt-svc">
          {[
            { icon: Ticket, label: '门票' },
            { icon: ForkKnife, label: '餐饮' },
            { icon: Bed, label: '酒店' },
            { icon: Train, label: '高铁' },
            { icon: Signpost, label: '跟团游' },
          ].map((s) => (
            <span key={s.label} className="dt-svc__item">
              <i><s.icon size={21} /></i>
              {s.label}
            </span>
          ))}
          <CaretRight size={16} className="dt-svc__arrow" />
        </Link>
      </Section>

      <Section title="组织方" sub="带队办活动时用">
        <div className="dt-card">
          <Cell
            icon={<PresentationChart size={22} weight="duotone" />}
            title="实时看板"
            desc="各队位置与排名，一键推送通知"
            to={`/a/${a.id}/board`}
          />
        </div>
      </Section>

      {teams.length ? (
        <Section title="疾风榜" sub="本路线最快完赛" to="/ranks">
          <div className="dt-card dt-rank">
            {teams.map((t) => (
              <div key={t.rank} className="dt-rank__row">
                <span className="dt-rank__no" data-r={t.rank}>{t.rank}</span>
                <span className="dt-rank__name k-ellipsis">{t.team_name}</span>
                <span className="k-muted">提示 {t.hints_used}</span>
                <b className="k-num">{dur(t.elapsed_sec)}</b>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {others.length ? (
        <Section title="相似推荐">
          <div className="dt-similar">
            {others.map((x) => (
              <AdventureCard key={x.id} a={x} variant="tile" />
            ))}
          </div>
        </Section>
      ) : null}

      <BottomBar
        side={
          <>
            <button
              type="button"
              className="dt-side"
              data-on={fav || undefined}
              aria-pressed={fav}
              onClick={() => {
                const next = !fav
                setFav(next)
                localStorage.setItem(FAV_KEY, JSON.stringify(next ? [...readFav(), id] : readFav().filter((x) => x !== id)))
                toast(next ? '已收藏这条路线' : '已取消收藏')
              }}
            >
              <Heart size={22} weight={fav ? 'fill' : 'regular'} />
              收藏
            </button>
            <button type="button" className="dt-side" onClick={() => void shareLink(a.title)}>
              <ShareNetwork size={22} />
              分享
            </button>
          </>
        }
      >
        <Button onClick={() => nav(go)}>立即出发 <CaretRight size={17} weight="bold" /></Button>
      </BottomBar>
    </Page>
  )
}
