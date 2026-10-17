import { ArrowRight, ArrowsIn, ArrowsOut, Bell, CalendarStar, MagicWand, MagnifyingGlass, Play, Sparkle, Trophy, UsersThree, X } from '@phosphor-icons/react'
import type { Map as MlMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client'
import type { MapPOI } from '../api/types'
import { CityPicker } from '../components/CityPicker'
import { Timeline } from '../components/Timeline'
import { Button, EmptyState, ErrorState, Img, OfflineBanner, Skeleton, Tag, toast } from '../components/ui'
import { CityMap, type MapLine } from '../map/CityMap'
import { lastCity, lastSession } from '../lib/local'
import { useAsync } from '../lib/useAsync'
import './shell.css'

/** 收起后卡片露出的高度 */
const PEEK = 120
/** 下拉 / 上拉超过这个距离才切换，避免误触 */
const PULL = 80
const NO_LINES: MapLine[] = []
const GREET: [number, string][] = [
  [5, '夜深了'],
  [11, '早上好'],
  [13, '中午好'],
  [18, '下午好'],
  [24, '晚上好'],
]

// 地图以非交互创建（首屏只当背景），收起卡片后再逐个打开手势，避免整张地图重建
function setGestures(m: MlMap, on: boolean) {
  for (const h of [m.dragPan, m.scrollZoom, m.touchZoomRotate, m.doubleClickZoom, m.keyboard]) {
    if (on) h.enable()
    else h.disable()
  }
}

export function Component() {
  const nav = useNavigate()
  const [city, setCity] = useState(lastCity.get)
  const [last] = useState(lastSession.get)
  const pois = useAsync(() => api.pois(city), [city])
  const me = useAsync(() => api.me(), [])
  const events = useAsync(() => api.events({ city }), [city])
  const resume = useAsync(() => (last ? api.play(last.sid) : Promise.resolve(undefined)), [last?.sid])

  const [shift, setShift] = useState(0)
  const [drag, setDrag] = useState<number>()
  const [poi, setPoi] = useState<MapPOI>()
  const [solid, setSolid] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const map = useRef<MlMap>(null)
  const grab = useRef<{ y: number; captured: boolean }>(null)
  const collapsed = shift > 0

  useEffect(() => {
    if (map.current) setGestures(map.current, collapsed)
  }, [collapsed])

  const markers = useMemo(
    () =>
      (pois.data ?? []).map((p) => ({
        id: p.id,
        lng: p.lng,
        lat: p.lat,
        state: 'poi' as const,
        label: collapsed ? p.name : undefined,
        onClick: collapsed ? () => setPoi(p) : undefined,
      })),
    [pois.data, collapsed],
  )

  const collapse = () => {
    const sc = scroller.current
    const sh = sheet.current
    if (!sc || !sh) return
    sc.scrollTop = 0
    setShift(Math.max(1, sc.clientHeight - PEEK - sh.offsetTop))
    setDrag(undefined)
  }
  const expand = () => {
    setShift(0)
    setDrag(undefined)
    setPoi(undefined)
  }

  // 按下时不抢指针，移动超过 6px 才捕获：否则把手区里的按钮收不到 click
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    grab.current = { y: e.clientY, captured: false }
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = grab.current
    if (!g) return
    const dy = e.clientY - g.y
    if (!g.captured) {
      if (Math.abs(dy) < 6) return
      e.currentTarget.setPointerCapture(e.pointerId)
      g.captured = true
    }
    setDrag(collapsed ? Math.min(0, dy) : Math.max(0, dy))
  }
  const onUp = () => {
    const moved = grab.current?.captured
    grab.current = null
    if (!moved || drag === undefined) return
    if (!collapsed && drag > PULL) collapse()
    else if (collapsed && drag < -PULL) expand()
    else setDrag(undefined)
  }

  const h = new Date().getHours()
  const greet = GREET.find(([end]) => h < end)![1]
  const t = me.data?.totals
  const s = resume.data?.session
  const going = s && !s.finished_at ? { solved: s.solved_nodes.length, total: resume.data!.adventure.nodes.length } : undefined
  const openEvents = (events.data ?? []).filter((e) => e.status !== 'ended').length
  const timeline = me.data?.timeline ?? []

  return (
    <div className="hm" data-collapsed={collapsed || undefined}>
      <div className="hm-map">
        <CityMap
          city={city}
          markers={markers}
          lines={NO_LINES}
          interactive={false}
          padding={collapsed ? { top: 120, bottom: PEEK + 90, left: 40, right: 40 } : { top: 80, bottom: 420, left: 30, right: 30 }}
          onReady={(m) => {
            map.current = m
            setGestures(m, collapsed)
          }}
        />
      </div>

      <header className="hm-top" data-solid={(solid && !collapsed) || undefined}>
        <CityPicker
          city={city}
          tone="glass"
          onChange={(c) => {
            setCity(c)
            lastCity.set(c)
            setPoi(undefined)
          }}
        />
        <button type="button" className="hm-search" onClick={() => nav('/community')}>
          <MagnifyingGlass size={16} />
          <span className="k-ellipsis">搜索外滩、Citywalk 路线、攻略</span>
        </button>
        <button type="button" className="hm-bell" aria-label="消息" onClick={() => toast('暂时没有新消息')}>
          <Bell size={20} />
          <i />
        </button>
      </header>

      <div
        ref={scroller}
        className="hm-scroll"
        data-drag={drag !== undefined || undefined}
        style={{ transform: `translateY(${shift + (drag ?? 0)}px)` }}
        onScroll={(e) => setSolid(e.currentTarget.scrollTop > 140)}
      >
        <div className="hm-hero">
          <OfflineBanner />
          <h1 className="hm-greet">{greet}，城市漫游家</h1>
          <p className="hm-greet-sub">今天想去哪里解谜？</p>
        </div>

        <div ref={sheet} className="hm-sheet">
          <div className="hm-grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <span className="hm-grab__bar" />
            <div className="hm-grab__row">
              <span className="hm-grab__hint">
                {collapsed
                  ? `地图模式 · ${city} ${pois.data?.length ?? 0} 个探索点，点一点看详情`
                  : pois.data?.length
                    ? `${city}已收录 ${pois.data.length} 个可解谜地点`
                    : '下拉浏览城市地图'}
              </span>
              {collapsed ? (
                <button type="button" className="hm-grab__btn" onClick={expand}>
                  <ArrowsIn size={14} weight="bold" />
                  收起
                </button>
              ) : (
                <button type="button" className="hm-grab__btn" onClick={collapse}>
                  <ArrowsOut size={14} weight="bold" />
                  展开地图
                </button>
              )}
            </div>
          </div>

          <Link to="/create" className="hm-create">
            <span className="hm-create__glow" />
            <span className="hm-create__icon">
              <MagicWand size={30} weight="duotone" />
              <Sparkle size={14} weight="fill" className="hm-create__spark" />
            </span>
            <span className="hm-create__main">
              <b>创建新探险</b>
              <small>AI 10 秒生成专属路线与谜题</small>
              <span className="hm-create__chips">
                <em>选城市</em>
                <em>挑主题</em>
                <em>一键开玩</em>
              </span>
            </span>
            <span className="hm-create__go">
              <ArrowRight size={18} weight="bold" />
            </span>
          </Link>

          <div className="hm-quick">
            {going && last ? (
              <Link to={`/play/${last.sid}`} className="hm-quick__item">
                <span className="hm-quick__icon" style={{ background: 'var(--grad-warm)' }}>
                  <Play size={18} weight="fill" />
                </span>
                <b>继续探险</b>
                <small className="k-ellipsis">
                  已解 {going.solved}/{going.total} · {last.title}
                </small>
                <span className="hm-quick__bar">
                  <i style={{ width: `${(going.solved / Math.max(1, going.total)) * 100}%` }} />
                </span>
              </Link>
            ) : (
              <Link to="/lobby" className="hm-quick__item">
                <span className="hm-quick__icon" style={{ background: 'var(--grad-warm)' }}>
                  <UsersThree size={18} weight="fill" />
                </span>
                <b>组队加入</b>
                <small>和朋友同图同步</small>
              </Link>
            )}
            <Link to="/events" className="hm-quick__item">
              <span className="hm-quick__icon" style={{ background: 'linear-gradient(135deg,#34D399,#12B76A)' }}>
                <CalendarStar size={18} weight="fill" />
              </span>
              <b>附近活动</b>
              <small>{openEvents ? `${openEvents} 场报名中` : '定向赛 · Citywalk'}</small>
            </Link>
            <Link to="/ranks" className="hm-quick__item">
              <span className="hm-quick__icon" style={{ background: 'var(--grad-gold)' }}>
                <Trophy size={18} weight="fill" />
              </span>
              <b>排行榜</b>
              <small>人气 · 口碑 · 疾风</small>
            </Link>
          </div>

          <section className="hm-foot">
            <div className="hm-foot__head">
              <h2>我的探险足迹</h2>
              {timeline.length > 6 ? (
                <Link to="/me" className="k-sec__more">
                  查看全部
                </Link>
              ) : null}
            </div>
            <div className="hm-stats">
              <div>
                <b className="k-num">{t?.adventures ?? '-'}</b>
                <small>场次</small>
              </div>
              <div>
                <b className="k-num">{t ? t.km.toFixed(1) : '-'}</b>
                <small>里程 km</small>
              </div>
              <div>
                <b className="k-num">{t ? t.hours.toFixed(1) : '-'}</b>
                <small>时长 h</small>
              </div>
              <div>
                <b className="k-num">{t?.cities.length ?? '-'}</b>
                <small>城市</small>
              </div>
            </div>

            {me.pending && !me.data ? <Skeleton count={3} height={210} /> : null}
            {me.error ? <ErrorState message={me.error} hint="足迹存在本机，网络恢复后就能看到。" onRetry={me.reload} /> : null}
            {me.data && timeline.length === 0 ? (
              <EmptyState
                title="还没有探险足迹"
                hint="走完第一场，这里会长出一条属于你的时间线。"
                action={
                  <Button size="m" onClick={() => nav('/create')}>
                    创建第一场探险
                  </Button>
                }
              />
            ) : null}
            <Timeline items={timeline.slice(0, 6)} />
          </section>
        </div>
      </div>

      {poi && collapsed ? (
        <div className="hm-poi">
          <Img src={poi.image} w={84} h={84} radius={10} className="hm-poi__img" />
          <div className="hm-poi__main">
            <b className="k-ellipsis">{poi.name}</b>
            <span className="k-muted">
              {poi.city} · {poi.region}
            </span>
            <span className="hm-poi__tags">
              {poi.tags.slice(0, 3).map((tag) => (
                <Tag key={tag} tone="brand">
                  {tag}
                </Tag>
              ))}
            </span>
          </div>
          <button type="button" className="hm-poi__x" aria-label="关闭" onClick={() => setPoi(undefined)}>
            <X size={14} />
          </button>
        </div>
      ) : null}
    </div>
  )
}
