import { CalendarCheck, Compass, Gift, MagnifyingGlass, MapPin, MoonStars, Clock, PersonSimpleWalk, Plus, X } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client'
import type { CityEvent } from '../../api/types'
import { CityPicker } from '../../components/CityPicker'
import { Button, Carousel, Chips, EmptyState, ErrorState, IconGrid, Img, OfflineBanner, Page, Tag } from '../../components/ui'
import { eventTime } from '../../lib/labels'
import { lastCity } from '../../lib/local'
import { useAsync } from '../../lib/useAsync'
import { KIND, statusOf } from './shared'

type Cat = 'all' | 'orienteering' | 'citywalk' | 'puzzle' | 'free' | 'weekend'
type Sort = 'rec' | 'soon' | 'price'

const CATS: { key: Exclude<Cat, 'all'>; label: string; icon: typeof Compass; color: string }[] = [
  { key: 'orienteering', label: '城市定向', icon: Compass, color: 'linear-gradient(135deg,#4FA3FF,#1677FF)' },
  { key: 'citywalk', label: 'Citywalk', icon: PersonSimpleWalk, color: 'linear-gradient(135deg,#34D399,#12B76A)' },
  { key: 'puzzle', label: '解谜夜游', icon: MoonStars, color: 'linear-gradient(135deg,#A78BFA,#7B61FF)' },
  { key: 'free', label: '免费活动', icon: Gift, color: 'linear-gradient(135deg,#FF8A8A,#F5483B)' },
  { key: 'weekend', label: '本周末', icon: CalendarCheck, color: 'var(--grad-gold)' },
]
const SORTS: { key: Sort; label: string }[] = [
  { key: 'rec', label: '推荐' },
  { key: 'soon', label: '最近开始' },
  { key: 'price', label: '价格最低' },
]
const STATUS_ORDER: Record<CityEvent['status'], number> = { open: 0, full: 1, ended: 2 }
const WEEK_MS = 7 * 24 * 3600 * 1000

function matches(e: CityEvent, cat: Cat): boolean {
  if (cat === 'all') return true
  if (cat === 'free') return e.price === 0
  // 解谜与夜游在用户心里是同一类玩法
  if (cat === 'puzzle') return e.kind === 'puzzle' || e.kind === 'night'
  if (cat === 'weekend') {
    const d = new Date(e.start_at)
    return d.getDay() % 6 === 0 && d.getTime() - Date.now() < WEEK_MS && new Date(e.end_at).getTime() > Date.now()
  }
  return e.kind === cat
}

export function Component() {
  const [city, setCity] = useState(lastCity.get)
  const list = useAsync(() => api.events({ city }), [city])
  const [cat, setCat] = useState<Cat>('all')
  const [sort, setSort] = useState<Sort>('rec')
  const [q, setQ] = useState('')

  const all = list.data ?? []
  const shown = useMemo(() => {
    const kw = q.trim()
    const out = all.filter((e) => matches(e, cat) && (!kw || [e.title, e.venue, e.region, ...e.tags].some((s) => s.includes(kw))))
    if (sort === 'soon') return out.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.start_at.localeCompare(b.start_at))
    if (sort === 'price') return out.sort((a, b) => a.price - b.price)
    return out.sort(
      (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || Number(!!b.official) - Number(!!a.official) || b.enrolled / b.quota - a.enrolled / a.quota,
    )
  }, [all, cat, sort, q])
  const banners = useMemo(
    () =>
      all
        .filter((e) => e.status === 'open')
        .sort((a, b) => Number(!!b.official) - Number(!!a.official) || b.enrolled - a.enrolled)
        .slice(0, 3),
    [all],
  )

  return (
    <Page tab>
      <div className="ev-top">
        <div className="ev-top__bar">
          <CityPicker
            city={city}
            onChange={(c) => {
              setCity(c)
              lastCity.set(c)
            }}
          />
          <label className="ev-search">
            <MagnifyingGlass size={16} />
            <input value={q} placeholder="搜活动、地点、玩法" onChange={(e) => setQ(e.target.value)} />
            {q ? (
              <button type="button" aria-label="清除" onClick={() => setQ('')}>
                <X size={12} weight="bold" />
              </button>
            ) : null}
          </label>
        </div>
        <OfflineBanner text="显示的是上次加载的活动。" />

        {banners.length ? (
          <div className="ev-banner">
            <Carousel
              height={150}
              items={banners.map((e) => ({
                img: e.cover,
                to: `/events/${e.id}`,
                title: e.title,
                sub: `${eventTime(e.start_at)} · ${e.venue}`,
                tag: e.official ? (
                  <Tag tone="gold" solid>
                    官方活动
                  </Tag>
                ) : (
                  <Tag tone="orange" solid>
                    {KIND[e.kind]}
                  </Tag>
                ),
              }))}
            />
          </div>
        ) : list.pending && !list.data ? (
          <div className="ev-banner">
            <div className="k-sk" style={{ height: 150 }} />
          </div>
        ) : null}

        <div className="ev-grid">
          <IconGrid
            items={CATS.map((c) => ({
              label: c.label,
              icon: <c.icon size={24} weight="fill" />,
              color: cat === c.key ? 'var(--grad-warm)' : c.color,
              badge: c.key === 'weekend' ? '热' : undefined,
              onClick: () => setCat(cat === c.key ? 'all' : c.key),
            }))}
          />
        </div>
      </div>

      <div className="ev-filter">
        <Chips items={SORTS} value={sort} onChange={setSort} />
      </div>
      {cat !== 'all' || q ? (
        <div className="ev-state">
          <span>
            {cat !== 'all' ? CATS.find((c) => c.key === cat)!.label : '全部'}
            {q ? ` · “${q}”` : ''} · 共 {shown.length} 场
          </span>
          <button
            type="button"
            onClick={() => {
              setCat('all')
              setQ('')
            }}
          >
            清除筛选
          </button>
        </div>
      ) : null}

      <div className="ev-list">
        {list.pending && !list.data
          ? [0, 1, 2, 3].map((i) => <div key={i} className="k-sk" style={{ height: 132 }} />)
          : null}
        {list.error ? <ErrorState message={list.error} hint="活动列表没加载出来，稍后再试。" onRetry={list.reload} /> : null}
        {list.data && shown.length === 0 ? (
          <EmptyState
            title={all.length ? '没有符合条件的活动' : `${city}暂时没有活动`}
            hint={all.length ? '换个筛选条件看看。' : '你可以发起第一场，邀请同城玩家一起走。'}
            action={
              all.length ? (
                <Button
                  size="m"
                  variant="secondary"
                  onClick={() => {
                    setCat('all')
                    setQ('')
                  }}
                >
                  查看全部活动
                </Button>
              ) : (
                <Link to="/events/new" style={{ textDecoration: 'none' }}>
                  <Button size="m">发布活动</Button>
                </Link>
              )
            }
          />
        ) : null}
        {shown.map((e) => (
          <EventRow key={e.id} e={e} />
        ))}
      </div>

      <Link to="/events/new" className="ev-fab">
        <Plus size={16} weight="bold" />
        发布活动
      </Link>
    </Page>
  )
}

function EventRow({ e }: { e: CityEvent }) {
  const st = statusOf(e)
  const pct = Math.min(100, Math.round((e.enrolled / Math.max(1, e.quota)) * 100))
  return (
    <Link to={`/events/${e.id}`} className="ev-item" data-ended={st?.text === '已结束' || undefined}>
      <Img src={e.cover} w={108} h={108} radius={8} className="ev-item__img">
        {st ? (
          <Tag tone={st.tone} solid={st.tone !== 'gray'} className="ev-item__corner">
            {st.text}
          </Tag>
        ) : e.official ? (
          <Tag tone="gold" solid className="ev-item__corner">
            官方
          </Tag>
        ) : null}
      </Img>
      <div className="ev-item__main">
        <b className="ev-item__title k-clamp2">{e.title}</b>
        <span className="ev-item__meta k-ellipsis">
          <Clock size={12} />
          {eventTime(e.start_at)}
        </span>
        <span className="ev-item__meta k-ellipsis">
          <MapPin size={12} />
          {e.region} · {e.venue}
        </span>
        <span className="ev-item__tags">
          <Tag tone="brand">{KIND[e.kind]}</Tag>
          {e.tags.slice(0, 2).map((t) => (
            <Tag key={t} tone="gray">
              {t}
            </Tag>
          ))}
        </span>
        <div className="ev-item__foot">
          {e.price === 0 ? (
            <b className="ev-free">免费</b>
          ) : (
            <span className="ev-price">
              <small>¥</small>
              <b className="k-num">{e.price}</b>
              {e.original_price ? <s>¥{e.original_price}</s> : null}
            </span>
          )}
          <span className="ev-prog">
            <span>
              已报 {e.enrolled}/{e.quota}
            </span>
            <i>
              <em style={{ width: `${pct}%` }} />
            </i>
          </span>
        </div>
      </div>
    </Link>
  )
}
