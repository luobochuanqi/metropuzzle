import { CalendarCheck, Compass, Gift, MagnifyingGlass, MapPin, MoonStars, Clock, PersonSimpleWalk, Plus, X } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client'
import type { CityEvent } from '../../api/types'
import { CityPicker } from '../../components/CityPicker'
import { Button, Carousel, Chips, EmptyState, ErrorState, Img, OfflineBanner, Page, Tag } from '../../components/ui'
import { eventTime } from '../../lib/labels'
import { lastCity } from '../../lib/local'
import { useAsync } from '../../lib/useAsync'
import { KIND, statusOf } from './shared'

type Cat = 'all' | 'orienteering' | 'citywalk' | 'puzzle' | 'free' | 'weekend'
type Sort = 'rec' | 'soon' | 'price'

const CATS: { key: Exclude<Cat, 'all'>; label: string; icon: typeof Compass }[] = [
  { key: 'orienteering', label: '城市定向', icon: Compass },
  { key: 'citywalk', label: 'Citywalk', icon: PersonSimpleWalk },
  { key: 'puzzle', label: '解谜夜游', icon: MoonStars },
  { key: 'free', label: '免费活动', icon: Gift },
  { key: 'weekend', label: '本周末', icon: CalendarCheck },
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
    <Page tab white className="ev-page">
      <div className="ev-top">
        <div className="ev-top__bar">
          <h1>活动</h1>
          <CityPicker
            city={city}
            onChange={(c) => {
              setCity(c)
              lastCity.set(c)
            }}
          />
        </div>
        <label className="ev-search">
          <MagnifyingGlass size={20} weight="bold" aria-hidden="true" />
          <input type="search" aria-label="搜索活动、地点、玩法" value={q} placeholder="搜活动、地点、玩法" onChange={(e) => setQ(e.target.value)} />
          {q ? (
            <button type="button" aria-label="清除搜索" onClick={() => setQ('')}>
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <OfflineBanner text="显示的是上次加载的活动。" />

        {banners.length ? (
          <div className="ev-banner">
            <Carousel
              height={164}
              items={banners.map((e) => ({
                img: e.cover,
                to: `/events/${e.id}`,
                title: e.title,
                sub: `${eventTime(e.start_at)} · ${e.venue}`,
                tag: <Tag tone="gray" className="ev-banner__tag">{e.official ? '官方活动' : KIND[e.kind]}</Tag>,
              }))}
            />
          </div>
        ) : list.pending && !list.data ? (
          <div className="ev-banner">
            <div className="k-sk" style={{ height: 164, borderRadius: 20 }} />
          </div>
        ) : null}

        <div className="ev-grid" role="group" aria-label="活动分类">
          {CATS.map((c) => (
            <button key={c.key} type="button" className="ev-category" aria-pressed={cat === c.key} onClick={() => setCat(cat === c.key ? 'all' : c.key)}>
              <span className="ev-category__icon">
                <c.icon size={28} weight="bold" aria-hidden="true" />
                {c.key === 'weekend' ? <span className="ev-category__hot">热</span> : null}
              </span>
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="ev-filter">
        <div className="ev-filter__head">
          <h2>发现活动</h2>
          {list.data ? <span>{shown.length} 场活动</span> : null}
        </div>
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
          ? [0, 1, 2, 3].map((i) => <div key={i} className="k-sk" style={{ height: 148, borderRadius: 16 }} />)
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
        <Plus size={18} weight="bold" aria-hidden="true" />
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
      <Img src={e.cover} w={112} h={140} radius={16} className="ev-item__img">
        {st ? (
          <Tag tone={st.tone} className="ev-item__corner">
            {st.text}
          </Tag>
        ) : e.official ? (
          <Tag tone="brand" className="ev-item__corner">
            官方
          </Tag>
        ) : null}
      </Img>
      <div className="ev-item__main">
        <b className="ev-item__title k-clamp2">{e.title}</b>
        <span className="ev-item__meta">
          <Clock size={13} weight="bold" aria-hidden="true" />
          <span className="k-ellipsis">{eventTime(e.start_at)}</span>
        </span>
        <span className="ev-item__meta">
          <MapPin size={13} weight="bold" aria-hidden="true" />
          <span className="k-ellipsis">{e.region} · {e.venue}</span>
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
