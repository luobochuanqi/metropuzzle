import {
  ArrowLeft, Camera, CaretUp, ChatCircleDots, CheckCircle, CornersOut, Crosshair, LockSimple, NavigationArrow, PuzzlePiece, Storefront, UserPlus,
} from '@phosphor-icons/react'
import type { Map as MlMap } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, sessionTokens } from '../../api/client'
import type { PlayState, PublicNode } from '../../api/types'
import { Button, ErrorState, Img, NavBar, Page, Skeleton, Tag, toast } from '../../components/ui'
import { lastSession } from '../../lib/local'
import { useAsync } from '../../lib/useAsync'
import { CityMap } from '../../map/CityMap'
import { gcjToWgs, wgsToGcj } from '../../map/coord'
import { fitAll, PLAY_PADDING, routeLines, routeMarkers, stopsOf } from '../../map/route'
import { amapUrl, copyText, gpsDistance } from './components/nav'
import { BroadcastBanner } from './components/BroadcastBanner'
import { NpcChat } from './components/NpcChat'
import './play.css'

/** 队友在同会话协作，进度可能被别人改动；户外场景不需要更密的轮询 */
const POLL_MS = 20000

function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

/** 游玩地图：全屏真实地图 + 顶部状态胶囊 + 右侧工具 + 底部可上拉任务卡 */
export function Component() {
  const { sid = '' } = useParams()
  const nav = useNavigate()
  const state = useAsync(() => api.play(sid), [sid])
  const [live, setLive] = useState<PlayState>()
  const [open, setOpen] = useState(false)
  const [arriving, setArriving] = useState(false)
  const [gps, setGps] = useState<[number, number]>()
  const [uploading, setUploading] = useState<string>()
  const [now, setNow] = useState(Date.now)
  const [npcOpen, setNpcOpen] = useState(false)
  const mapRef = useRef<MlMap | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const memoryFor = useRef<string>('')
  const touchY = useRef(0)

  const data = live ?? state.data

  useEffect(() => setLive(undefined), [sid])

  // 进入后低频轮询：队友可能刚刚通过了同一站
  useEffect(() => {
    if (!state.data) return
    const id = window.setInterval(() => {
      if (!document.hidden) api.play(sid).then(setLive, (e: unknown) => console.warn('刷新进度失败', e))
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [state.data, sid])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  // 首页「继续我的探险」靠这条索引
  useEffect(() => {
    if (state.data) lastSession.set({ sid, adventure_id: state.data.adventure.id, title: state.data.adventure.title, at: new Date().toISOString() })
  }, [state.data, sid])

  const locate = (quiet: boolean) => {
    if (!navigator.geolocation) {
      if (!quiet) toast('这台设备没有定位能力')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setGps(wgsToGcj(p.coords.longitude, p.coords.latitude)),
      (e) => {
        console.warn('定位失败', e.message)
        if (!quiet) toast('定位没开，距离暂不可用')
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    )
  }
  useEffect(() => locate(true), [])

  const adventure = data?.adventure
  const session = data?.session
  const solved = useMemo(() => new Set(session?.solved_nodes ?? []), [session])
  const unlocked = useMemo(() => new Set(session?.unlocked_nodes ?? []), [session])
  const checkpoints = (adventure?.nodes ?? []).filter((n) => n.kind !== 'final')
  const current: PublicNode | undefined = checkpoints.find((n) => unlocked.has(n.id) && !solved.has(n.id))
  const currentIndex = current ? checkpoints.indexOf(current) : -1
  const allSolved = checkpoints.length > 0 && checkpoints.every((n) => solved.has(n.id))
  const finished = Boolean(session?.finished_at)

  // 全部 checkpoint 解完：直接去终局 / 结算，不留在空地图上
  useEffect(() => {
    if (data && allSolved) nav(finished ? `/play/${sid}/result` : `/play/${sid}/finale`, { replace: true })
  }, [data, allSolved, finished, nav, sid])

  const openNode = (n: PublicNode) => nav(n.kind === 'final' ? `/play/${sid}/finale` : `/play/${sid}/node/${n.id}`)

  const progressKey = `${session?.solved_nodes.join()}|${session?.unlocked_nodes.join()}`
  const routeMarks = useMemo(
    () =>
      adventure && session
        ? routeMarkers(adventure, { session, reveals: data?.reveals ?? {} }, (n) => {
            if (unlocked.has(n.id) && !solved.has(n.id)) openNode(n)
            else if (solved.has(n.id)) setOpen(true)
            else toast('完成前面的站点后解锁')
          })
        : [],
    // 只随进度变化重建：轮询拿到同样的进度时标记不闪
    [adventure, progressKey],
  )
  const markers = useMemo(
    () => (gps ? [...routeMarks, { id: 'me', lng: gps[0], lat: gps[1], render: () => <span className="pm-me" /> }] : routeMarks),
    [routeMarks, gps],
  )
  const lines = useMemo(() => (adventure ? routeLines(adventure, solved) : []), [adventure, progressKey])

  if (state.error)
    return (
      <Page>
        <NavBar title="探险" onBack={() => nav('/')} />
        <ErrorState message={state.error} hint="会话可能已过期，或链接不完整。" onRetry={state.reload} />
      </Page>
    )
  if (!data || !adventure || !session)
    return (
      <Page>
        <NavBar title="加载地图" />
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={2} height={160} />
        </div>
      </Page>
    )

  const poi = current?.poi
  const seg = current ? adventure.segments.find((s) => s.to === current.id) : undefined
  const meToTarget = gps && poi ? Math.round(gpsDistance(...gcjToWgs(...gps), ...gcjToWgs(poi.lng, poi.lat))) : undefined
  const arrived = current ? session.arrived_nodes.includes(current.id) : false
  const elapsed = finished ? session.elapsed_sec : (now - new Date(session.started_at).getTime()) / 1000
  const stops = stopsOf(adventure)
  const doneCount = checkpoints.filter((n) => solved.has(n.id)).length

  const arrive = async () => {
    if (!current) return
    if (arrived) {
      openNode(current)
      return
    }
    setArriving(true)
    try {
      const s = await api.arrive(sid, current.id)
      setLive({ ...data, session: s })
      openNode(current)
    } catch (e) {
      toast(e instanceof Error ? e.message : '没记录上，网络恢复后重试')
    } finally {
      setArriving(false)
    }
  }

  const invite = async () => {
    const ok = await copyText(`${location.origin}/join/${sid}?t=${sessionTokens.get(sid) ?? ''}`)
    toast(ok ? '邀请链接已复制，队友打开即可加入' : '复制失败，请手动分享地址')
  }

  const pickMemory = (nodeId: string) => {
    memoryFor.current = nodeId
    fileRef.current?.click()
  }
  const uploadMemory = async (file: File) => {
    const nodeId = memoryFor.current
    setUploading(nodeId)
    try {
      const s = await api.uploadMemory(sid, nodeId, file)
      setLive({ ...data, session: s })
      toast('已存入拍照记忆，会出现在纪念海报里')
    } catch (e) {
      toast(e instanceof Error ? e.message : '照片没传上去，稍后重试')
    } finally {
      setUploading(undefined)
    }
  }

  return (
    <div className="pm">
      <div className="pm-map">
        <CityMap
          city={adventure.city}
          markers={markers}
          lines={lines}
          padding={PLAY_PADDING}
          fitKey={sid}
          onReady={(m) => {
            mapRef.current = m
          }}
        />
      </div>

      <div className="pm-top">
        <button type="button" className="pm-round" aria-label="返回" onClick={() => nav('/')}>
          <ArrowLeft size={20} weight="bold" />
        </button>
        <div className="pm-capsule">
          <span className="pm-capsule__team k-ellipsis">{session.team_name}</span>
          <span className="pm-capsule__div" />
          <span className="k-num">{clock(elapsed)}</span>
          <span className="pm-capsule__div" />
          <span>
            <b className="k-num">{session.score}</b>分
          </span>
          <span className="pm-capsule__div" />
          <span>
            <b className="k-num">{doneCount}</b>/{checkpoints.length}
          </span>
        </div>
      </div>
      <BroadcastBanner broadcast={data.broadcast} />

      <div className="pm-tools">
        <button
          type="button"
          aria-label="定位到当前点"
          onClick={() => {
            locate(false)
            if (poi) mapRef.current?.flyTo({ center: gcjToWgs(poi.lng, poi.lat), zoom: 16.5, padding: PLAY_PADDING, duration: 700 })
          }}
        >
          <Crosshair size={20} weight="bold" />
          <span>当前</span>
        </button>
        <button type="button" aria-label="全览路线" onClick={() => mapRef.current && fitAll(mapRef.current, routeMarks, lines)}>
          <CornersOut size={20} weight="bold" />
          <span>全览</span>
        </button>
        <Link to={`/a/${adventure.id}/services`} aria-label="探险后勤">
          <Storefront size={20} weight="bold" />
          <span>后勤</span>
        </Link>
        <button type="button" aria-label="邀请队友" onClick={() => void invite()}>
          <UserPlus size={20} weight="bold" />
          <span>组队</span>
        </button>
        <button type="button" aria-label={adventure.npc.name} onClick={() => setNpcOpen(true)}>
          <ChatCircleDots size={20} weight="bold" />
          <span>助理</span>
        </button>
      </div>

      <div className="pm-sheet" data-open={open || undefined}>
        <div
          className="pm-sheet__drag"
          onTouchStart={(e) => {
            touchY.current = e.touches[0].clientY
          }}
          onTouchEnd={(e) => {
            const dy = e.changedTouches[0].clientY - touchY.current
            if (dy < -30) setOpen(true)
            else if (dy > 30) setOpen(false)
          }}
        >
          <button type="button" className="pm-sheet__grip" aria-label={open ? '收起任务卡' : '展开全部站点'} onClick={() => setOpen(!open)}>
            <i />
          </button>
          {current ? (
            <div className="pm-cur">
              <Img src={poi?.images?.[0] ?? current.backdrop} w={64} h={64} radius={10} className="pm-cur__img">
                <span className="pm-cur__no k-num">{currentIndex + 1}</span>
              </Img>
              <div className="pm-cur__main">
                <span className="pm-cur__step">
                  当前目标 · 第 {currentIndex + 1}/{checkpoints.length} 站{current.zone ? ` · ${current.zone}` : ''}
                </span>
                <b className="pm-cur__title k-ellipsis">{poi?.name ?? current.title}</b>
                <span className="pm-cur__meta">
                  {meToTarget !== undefined ? (
                    <em>距你 {meToTarget < 1000 ? `${meToTarget}m` : `${(meToTarget / 1000).toFixed(1)}km`}</em>
                  ) : null}
                  {seg ? `距上一站 ${seg.meters}m · 步行约 ${seg.minutes} 分钟` : '起点 · 从这里出发'}
                </span>
              </div>
            </div>
          ) : (
            <div className="pm-cur pm-cur--idle">
              <b>按路线继续前进</b>
              <span>已通过 {doneCount}/{checkpoints.length} 站，点地图上的蓝色站点查看</span>
            </div>
          )}
          {current && poi ? (
            <div className="pm-cur__acts">
              <Button variant="secondary" size="m" onClick={() => window.open(amapUrl(poi.lng, poi.lat, poi.name ?? current.title), '_blank', 'noopener')}>
                <NavigationArrow size={16} weight="fill" /> 导航
              </Button>
              <Button size="m" busy={arriving} onClick={() => void arrive()}>
                {arrived ? (
                  <>
                    <PuzzlePiece size={16} weight="fill" /> 开始解谜
                  </>
                ) : arriving ? (
                  '打卡中…'
                ) : (
                  '到达打卡'
                )}
              </Button>
            </div>
          ) : null}
        </div>

        {open ? (
          <ol className="pm-list">
            {stops.map((n, i) => {
              const done = solved.has(n.id)
              const isCur = n === current
              const reveal = data.reveals[n.id]
              const memories = session.memories.filter((m) => m.node_id === n.id)
              const reachable = done || unlocked.has(n.id)
              return (
                <li key={n.id} className="pm-stop" data-st={done ? 'done' : isCur ? 'current' : 'locked'}>
                  <span className="pm-stop__no k-num">{done ? <CheckCircle size={18} weight="fill" /> : i + 1}</span>
                  <div className="pm-stop__main" onClick={() => reachable && !done && openNode(n)}>
                    <b className="k-ellipsis">{done ? (reveal?.poi_name ?? n.poi?.name ?? n.title) : reachable ? (n.poi?.name ?? n.title) : `第 ${i + 1} 站 · 待解锁`}</b>
                    <span className="pm-stop__meta">
                      {done ? <Tag tone="green">已破解</Tag> : isCur ? <Tag tone="brand">进行中</Tag> : <Tag tone="gray"><LockSimple size={10} /> 未解锁</Tag>}
                      {reveal?.fragment ? <Tag tone="gold">碎片「{reveal.fragment}」</Tag> : null}
                      {n.poi?.region ? <span>{n.poi.region}</span> : null}
                    </span>
                    {memories.length ? (
                      <span className="pm-stop__thumbs">
                        {memories.slice(-4).map((m) => (
                          <img key={m.url} src={m.url} alt="拍照记忆" loading="lazy" />
                        ))}
                      </span>
                    ) : null}
                  </div>
                  {reachable ? (
                    <button type="button" className="pm-stop__cam" aria-label="拍照记忆" disabled={uploading === n.id} onClick={() => pickMemory(n.id)}>
                      <Camera size={18} weight="bold" />
                      <span>{uploading === n.id ? '上传中' : '记忆'}</span>
                    </button>
                  ) : null}
                </li>
              )
            })}
          </ol>
        ) : (
          <button type="button" className="pm-sheet__more" onClick={() => setOpen(true)}>
            <CaretUp size={12} /> 上拉查看全部 {stops.length} 站与拍照记忆
          </button>
        )}
      </div>

      <input
        ref={fileRef}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void uploadMemory(f)
        }}
      />
      <NpcChat open={npcOpen} onClose={() => setNpcOpen(false)} sid={sid} nodeId={current?.id} npc={adventure.npc} />
    </div>
  )
}
