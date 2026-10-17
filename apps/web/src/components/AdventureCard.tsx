import { Clock, MapPin, Path, Star } from '@phosphor-icons/react'
import { Link } from 'react-router'
import type { AdventureCard as Card } from '../api/types'
import { formatLabel, wan } from '../lib/labels'
import { Img, Tag } from './ui'
import './adventure-card.css'

const NEW_MS = 7 * 24 * 3600 * 1000

/** 角标优先级：官方 > 赛制/跨城 > 热门 > 新上线，最多两枚，再多就成了噪音 */
function badges(a: Card) {
  const out: { text: string; tone: 'gold' | 'purple' | 'brand' | 'red' | 'green' }[] = []
  if (a.origin === 'official') out.push({ text: '官方', tone: 'gold' })
  if (a.scope === 'cross_city') out.push({ text: '跨城', tone: 'purple' })
  if (a.format === 'region_unlock') out.push({ text: formatLabel(a.format), tone: 'brand' })
  if (a.stats.heat >= 50 || a.stats.completions >= 500) out.push({ text: '热门', tone: 'red' })
  if (Date.now() - new Date(a.created_at).getTime() < NEW_MS) out.push({ text: '新上线', tone: 'green' })
  return out.slice(0, 2)
}

/** 探险卡：wide = 横滑大卡，tile = 双列卡，row = 左图右文列表行 */
export function AdventureCard({ a, variant = 'tile' }: { a: Card; variant?: 'wide' | 'tile' | 'row' }) {
  const tags = badges(a)
  const rating = a.stats.rating > 0 ? (
    <span className="ac-rate">
      <Star size={11} weight="fill" />
      <b className="k-num">{a.stats.rating.toFixed(1)}</b>
    </span>
  ) : null
  const played = <span className="ac-played">{wan(a.stats.completions)} 人玩过</span>
  const meta = (
    <span className="ac-meta k-ellipsis">
      <MapPin size={11} />
      {a.city}·{a.region}
      <i />
      <Clock size={11} />
      {a.duration_hours}h
      <i />
      难度{'★'.repeat(Math.max(1, Math.min(5, a.difficulty)))}
    </span>
  )

  if (variant === 'row')
    return (
      <Link to={`/a/${a.id}`} className="ac ac--row">
        <Img src={a.cover} w={96} h={96} radius={10} className="ac-row__img">
          {tags[0] ? (
            <Tag tone={tags[0].tone} solid className="ac-corner">
              {tags[0].text}
            </Tag>
          ) : null}
        </Img>
        <span className="ac-row__main">
          <span className="ac-title k-clamp2">{a.title}</span>
          {meta}
          <span className="ac-sub k-ellipsis">{a.subtitle || a.theme}</span>
          <span className="k-row" style={{ gap: 8 }}>
            {rating}
            {played}
          </span>
        </span>
      </Link>
    )

  const wide = variant === 'wide'
  return (
    <Link to={`/a/${a.id}`} className={`ac ac--${variant}`}>
      <Img src={a.cover} w={wide ? 260 : 172} h={wide ? 163 : 200} className="ac-cover">
        <span className="ac-tags">
          {tags.map((t) => (
            <Tag key={t.text} tone={t.tone} solid>
              {t.text}
            </Tag>
          ))}
        </span>
        <span className="ac-dist">
          <Path size={11} weight="bold" />
          {a.distance_km} km
        </span>
      </Img>
      <span className="ac-body">
        <span className={`ac-title ${wide ? 'k-ellipsis' : 'k-clamp2'}`}>{a.title}</span>
        {meta}
        <span className="k-spread">
          {rating ?? <span className="ac-sub">{a.theme}</span>}
          {played}
        </span>
      </span>
    </Link>
  )
}
