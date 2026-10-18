import { ArrowRight, Bell, CalendarStar, House, MagicWand, MagnifyingGlass, MapTrifold, Trophy, UsersThree, X } from '@phosphor-icons/react'
import type { Map as MlMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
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
const PEEK = 84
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
  const resume = useAsync(() => (last ? api.play(last.sid) : Promise.resolve(undefined)), [last?.sid])

  const [shift, setShift] = useState(0)
  const [drag, setDrag] = useState<number>()
  const [poi, setPoi] = useState<MapPOI>()
  const scroller = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const map = useRef<MlMap>(null)
  const grab = useRef<{ y: number; captured: boolean }>(null)
  const dragRange = useRef(1)
  const collapsed = shift > 0
  // 拖动过程中就展示地点标签，不等面板完全收起。
  const mapRevealed = shift + (drag ?? 0) > 6
  // 顶栏跟随首页面板的位置：首页是圆钮，面板下移露出地图时才展开。
  const headerOpen = Math.min(1, Math.max(0, (shift + (drag ?? 0)) / Math.max(1, collapsed ? shift : dragRange.current)))
  const headerCompact = headerOpen === 0

  useEffect(() => {
    if (map.current) setGestures(map.current, collapsed)
  }, [collapsed])

  const markers = useMemo(
    () =>
      (pois.data ?? []).map((p) => ({
        id: p.id,
        lng: p.lng,
        lat: p.lat,
        ariaLabel: p.name,
        state: mapRevealed && poi?.id === p.id ? 'current' as const : 'poi' as const,
        label: mapRevealed ? p.name : undefined,
        onClick: collapsed ? () => setPoi(p) : undefined,
      })),
    [pois.data, collapsed, mapRevealed, poi?.id],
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

  // 保留按钮点击；手柄先捕获指针，快速拖出窄区域时也能持续跟手。
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button, a')) return
    const sc = scroller.current
    const sh = sheet.current
    if (sc && sh) dragRange.current = Math.max(1, sc.clientHeight - PEEK - sh.offsetTop)
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { y: e.clientY, captured: false }
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = grab.current
    if (!g) return
    const dy = e.clientY - g.y
    if (!g.captured) {
      if (Math.abs(dy) < 6) return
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
  const timeline = me.data?.timeline ?? []

  return (
    <div className="hm" data-collapsed={collapsed || undefined} data-map-revealed={mapRevealed || undefined}>
      <div className="hm-map">
        <CityMap
          city={city}
          markers={markers}
          lines={NO_LINES}
          interactive={false}
          fitKey={`${city}:${collapsed ? 'map' : 'home'}:${markers.length}`}
          padding={collapsed ? { top: 120, bottom: PEEK + 90, left: 40, right: 40 } : { top: 80, bottom: 420, left: 30, right: 30 }}
          onReady={(m) => {
            map.current = m
            setGestures(m, collapsed)
          }}
        />
      </div>

      <header
        className="hm-top"
        data-compact={headerCompact || undefined}
        data-drag={drag !== undefined || undefined}
        style={{ '--header-collapse': 1 - headerOpen } as CSSProperties}
      >
        <div className="hm-top__side hm-top__city" inert={headerCompact} aria-hidden={headerCompact || undefined}>
          <CityPicker
            city={city}
            tone="glass"
            onChange={(c) => {
              setCity(c)
              lastCity.set(c)
              setPoi(undefined)
            }}
          />
        </div>
        <button type="button" className="hm-search" aria-label="搜索城市、路线与攻略" onClick={() => nav('/community')}>
          <MagnifyingGlass size={20} />
          <span className="hm-search__text" aria-hidden="true">寻找下一站灵感</span>
        </button>
        <div className="hm-top__side" inert={headerCompact} aria-hidden={headerCompact || undefined}>
          <button type="button" className="hm-bell" aria-label="消息" onClick={() => toast('暂时没有新消息')}>
            <Bell size={20} />
          </button>
        </div>
      </header>

      <div
        ref={scroller}
        className="hm-scroll"
        data-drag={drag !== undefined || undefined}
        style={{ transform: `translateY(${shift + (drag ?? 0)}px)` }}
      >
        <div className="hm-hero">
          <OfflineBanner />
          <h1 className="hm-greet">走一条不一样的路</h1>
          <p className="hm-greet-sub">{greet}，去发现城市藏起来的故事。</p>
        </div>

        <div ref={sheet} className="hm-sheet">
          <div className="hm-grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <span className="hm-grab__bar" />
            <div className="hm-grab__row">
              <span className="hm-grab__hint">
                {collapsed
                  ? `${city} · ${pois.data?.length ?? 0} 个探索点`
                  : pois.data?.length
                    ? `${pois.data.length} 个地点待探索`
                    : '下拉浏览城市地图'}
              </span>
              {collapsed ? (
                <button type="button" className="hm-grab__btn" onClick={expand}>
                  <span className="hm-grab__pill">
                    <House size={18} weight="bold" aria-hidden="true" />
                    返回首页
                  </span>
                </button>
              ) : (
                <button type="button" className="hm-grab__btn" aria-label="展开城市地图" onClick={collapse}>
                  <span className="hm-grab__pill">
                    <MapTrifold size={18} weight="bold" aria-hidden="true" />
                    地图
                  </span>
                </button>
              )}
            </div>
          </div>

          <Link to="/create" className="hm-create">
            <span className="hm-create__main">
              <span className="hm-create__eyebrow"><MagicWand size={15} /> AI 定制</span>
              <b>换个方式逛城市</b>
              <small>选城市，定主题，开启探索</small>
              <span className="hm-create__action">开始探索 <ArrowRight size={18} weight="bold" /></span>
            </span>
            <svg className="hm-create__art" viewBox="0 0 150 160" fill="none" aria-hidden="true" focusable="false">
              <ellipse cx="82" cy="139" rx="52" ry="9" fill="#162C8F" fillOpacity=".23" />
              <path d="M15 47 55 32 97 44 134 28 134 117 96 134 55 121 15 136Z" fill="#F2F5FF" />
              <path d="m55 32 42 12v90l-42-13Z" fill="#C7D5FA" />
              <path d="m97 44 37-16v89l-38 17Z" fill="#E3EAFE" />
              <path d="m26 73 29-12 42 13 26-12M27 112l28-11 42 13 26-12M38 44v82m77-89v87" stroke="#A0B9EE" strokeWidth="2" />
              <path d="M31 110c-8-26 37-24 44-44 8-20 34 16 40-8" stroke="#3567DB" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="3 7" />
              <circle cx="31" cy="110" r="7" fill="#3669DE" stroke="white" strokeWidth="3" />
              <path d="M116 17c-13 0-22 9-22 21 0 17 22 35 22 35s22-18 22-35c0-12-9-21-22-21Z" fill="#203CA4" />
              <circle cx="116" cy="38" r="8" fill="white" />
              <path d="m40 15 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#D7E2FF" />
            </svg>
          </Link>

          <div className="hm-quick">
            <Link to="/lobby" className="hm-quick__item">
              <span className="hm-quick__icon">
                <UsersThree size={32} weight="bold" aria-hidden="true" />
              </span>
              <b>组队同乐</b>
            </Link>
            <Link to="/events" className="hm-quick__item">
              <span className="hm-quick__icon">
                <CalendarStar size={32} weight="bold" aria-hidden="true" />
              </span>
              <b>附近活动</b>
            </Link>
            <Link to="/ranks" className="hm-quick__item">
              <span className="hm-quick__icon">
                <Trophy size={32} weight="bold" aria-hidden="true" />
              </span>
              <b>排行榜</b>
            </Link>
          </div>

          {going && last ? (
            <section className="hm-resume-section" aria-labelledby="resume-title">
              <div className="hm-section-head">
                <h2 id="resume-title">继续你的探索</h2>
                <span className="hm-status">进行中</span>
              </div>
              <Link to={`/play/${last.sid}`} className="hm-resume" aria-label={`继续探险：${last.title}`}>
                <Img src={resume.data?.adventure.cover} w={480} h={240} className="hm-resume__cover">
                  <span className="hm-resume__place">{resume.data?.adventure.city} · {resume.data?.adventure.region}</span>
                  <span className="hm-resume__progress">已解 {going.solved} / {going.total}</span>
                </Img>
                <span className="hm-resume__body">
                  <span className="hm-resume__main">
                    <b>{last.title}</b>
                    <span className="hm-resume__bar" aria-hidden="true">
                      <i style={{ width: `${(Math.min(going.solved, going.total) / Math.max(1, going.total)) * 100}%` }} />
                    </span>
                  </span>
                  <span className="hm-resume__action">继续探险 <ArrowRight size={19} weight="bold" /></span>
                </span>
              </Link>
            </section>
          ) : null}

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
