import { ArrowsClockwise, CheckCircle, Heart, NotePencil, Path, SealCheck, ShareNetwork, Star } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../../api/client'
import type { Adventure, Post } from '../../api/types'
import { Avatar, BottomBar, Button, EmptyState, ErrorState, Img, NavBar, Page, Section, Skeleton, Tag, toast } from '../../components/ui'
import { CityMap, type MapLine, type MapMarker } from '../../map/CityMap'
import { ago, dur, wan } from '../../lib/labels'
import { shareLink } from '../../lib/share'
import { useAsync } from '../../lib/useAsync'
import { useScrollTop } from '../TabLayout'
import { useLike, Waterfall } from './PostCard'

export function Component() {
  const { id = '' } = useParams()
  const data = useAsync(() => api.post(id), [id])
  useScrollTop(id)

  if (data.data) return <Detail key={id} post={data.data.post} related={data.data.related} />
  return (
    <Page white>
      <NavBar title="笔记详情" />
      {data.error ? (
        <ErrorState message={data.error} hint="笔记可能已被作者删除。" onRetry={data.reload} />
      ) : (
        <div style={{ padding: 16 }}>
          <div className="k-sk" style={{ aspectRatio: '4 / 5', marginBottom: 12 }} />
          <Skeleton count={3} height={24} />
        </div>
      )}
    </Page>
  )
}

function Detail({ post: p, related }: { post: Post; related: Post[] }) {
  const nav = useNavigate()
  const like = useLike(p.id, p.likes)
  const [follow, setFollow] = useState(false)
  const [saved, setSaved] = useState(false)
  const adv = useAsync(() => api.adventure(p.adventure.id), [p.adventure.id])
  const a = p.adventure
  const images = p.images.length ? p.images : [a.cover ?? '']

  return (
    <Page white bar>
      <NavBar
        clear
        title={p.author.name}
        right={
          <button type="button" className="k-nav__btn" aria-label="分享" onClick={() => void shareLink(p.title)}>
            <ShareNetwork size={20} />
          </button>
        }
      />
      <Gallery images={images} />

      <article className="cy-detail">
        <div className="cy-author">
          <Avatar src={p.author.avatar} name={p.author.name} size={38} />
          <div className="cy-author__main">
            <span className="cy-author__name">
              {p.author.name}
              {p.author.verified ? <SealCheck size={14} weight="fill" color="var(--brand)" /> : null}
              <Tag tone="gold">Lv.{p.author.level}</Tag>
            </span>
            <span className="cy-author__sub">
              {p.city} · {ago(p.created_at)}
            </span>
          </div>
          <Button
            size="s"
            variant={follow ? 'secondary' : 'primary'}
            onClick={() => {
              setFollow(!follow)
              toast(follow ? '已取消关注' : `已关注 ${p.author.name}`)
            }}
          >
            {follow ? '已关注' : '+ 关注'}
          </Button>
        </div>

        <h1 className="cy-title">{p.title}</h1>
        <p className="cy-content">{p.content}</p>
        {p.tags.length ? (
          <div className="cy-topics">
            {p.tags.map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </div>
        ) : null}

        <Link to={`/a/${a.id}`} className="cy-trip">
          <div className="cy-trip__head">
            <NotePencil size={14} weight="bold" />
            行程档案
            {p.featured ? (
              <Tag tone="red" solid>
                精选
              </Tag>
            ) : null}
          </div>
          <div className="cy-trip__main">
            <Img src={a.cover} w={84} h={84} radius={8} className="cy-trip__img" />
            <div className="cy-trip__info">
              <b className="cy-trip__title k-clamp2">{a.title}</b>
              <span className="cy-trip__meta">
                {a.city} · {a.region} · {a.duration_hours}h · {a.distance_km} km · 难度{'★'.repeat(Math.max(1, Math.min(5, a.difficulty)))}
              </span>
              <span className="cy-trip__meta" style={{ color: 'var(--brand)' }}>
                <ArrowsClockwise size={11} weight="bold" /> {wan(p.remixes)} 人已复刻
              </span>
            </div>
          </div>
          <div className="cy-trip__stats">
            <div>
              <b className="k-num">{p.elapsed_sec ? dur(p.elapsed_sec) : `${a.duration_hours}h`}</b>
              <small>{p.elapsed_sec ? '实际用时' : '建议时长'}</small>
            </div>
            <div>
              <b className="k-num">{p.score ?? '-'}</b>
              <small>得分</small>
            </div>
            <div>
              <b className="k-num">{p.rating ? p.rating.toFixed(1) : a.stats.rating.toFixed(1)}</b>
              <small>{p.rating ? '作者评分' : '大众评分'}</small>
            </div>
          </div>
        </Link>

        <div className="cy-map">
          {adv.data ? <RouteMap a={adv.data} /> : adv.error ? <EmptyState title="路线地图暂不可用" hint={adv.error} action={<Button size="s" variant="secondary" onClick={adv.reload}>重试</Button>} /> : <div className="k-sk" style={{ height: '100%' }} />}
        </div>
        <p className="cy-time">
          <Path size={12} /> 共 {adv.data?.nodes.filter((n) => n.poi).length ?? '-'} 站 · 地图仅展示路线走向，谜底需亲自到场揭晓
        </p>
      </article>

      {related.length ? (
        <Section title="相关推荐">
          <div style={{ margin: '0 -8px' }}>
            <Waterfall posts={related} />
          </div>
        </Section>
      ) : null}

      <BottomBar
        side={
          <>
            <button type="button" className="cy-act" data-on={like.on || undefined} onClick={like.toggle}>
              <Heart size={22} weight={like.on ? 'fill' : 'regular'} />
              <span className="k-num">{wan(like.count)}</span>
            </button>
            <button
              type="button"
              className="cy-act"
              onClick={() => {
                setSaved(!saved)
                toast(saved ? '已取消收藏' : '已收藏到「我的收藏」')
              }}
            >
              {saved ? <CheckCircle size={22} weight="fill" color="var(--gold)" /> : <Star size={22} />}
              <span>{saved ? '已收藏' : '收藏'}</span>
            </button>
            <button type="button" className="cy-act" onClick={() => void shareLink(p.title)}>
              <ShareNetwork size={22} />
              <span>分享</span>
            </button>
          </>
        }
      >
        <Button onClick={() => nav(`/a/${a.id}?from_post=${p.id}`)}>开启同款</Button>
      </BottomBar>
    </Page>
  )
}

/** 帖子图集：全宽 4:5 原生横滑 + 页码 */
function Gallery({ images }: { images: string[] }) {
  const [i, setI] = useState(0)
  return (
    <div className="cy-gal">
      <div className="cy-gal__track" onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {images.map((src, k) => (
          <Img key={`${src}-${k}`} src={src} w={390} h={488} className="cy-gal__img" />
        ))}
      </div>
      {images.length > 1 ? (
        <span className="cy-gal__n">
          {i + 1}/{images.length}
        </span>
      ) : null}
    </div>
  )
}

function RouteMap({ a }: { a: Adventure }) {
  const { markers, lines } = useMemo(() => {
    const markers: MapMarker[] = a.nodes
      .filter((n) => n.poi)
      .map((n, i) => ({ id: n.id, lng: n.poi!.lng, lat: n.poi!.lat, index: i + 1, state: 'done' }))
    const coords = a.segments.flatMap((s) => s.polyline)
    const lines: MapLine[] = [{ id: 'route', coords: coords.length >= 2 ? coords : markers.map((m) => [m.lng, m.lat]) }]
    return { markers, lines }
  }, [a])
  return <CityMap city={a.city} markers={markers} lines={lines} interactive={false} padding={{ top: 40, bottom: 24, left: 30, right: 30 }} />
}
