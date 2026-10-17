// S5（地图展开序列）+ S6（点位探索页）。
//
// 两屏共用**同一个**地图实例：展开结束后地图不消失，它成为 S6 的底图 ——
// 「你签下的地图一直在」是产品的一条隐含承诺（screens S5）。所以这里用一次渲染 + 两套外壳，
// 而不是两个分支各渲染一次地图（那样切屏会重建 WebGL 上下文，还会闪一下）。
//
// 展开只在会话首次进入 `/play/:sid` 时播一次（本地标记），之后直达 S6；
// 「重看展开」用递增 key 强制重挂载一次，不复用已跑完的时间轴。

import { ArrowSquareOut, CaretDown, Crosshair, NavigationArrow, Users } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, sessionTokens } from '../../api/client'
import type { PlayState, PublicNode } from '../../api/types'
import { ActionBar } from '../../components/ui/ActionBar'
import { Button } from '../../components/ui/Button'
import { Screen } from '../../components/ui/Screen'
import { ErrorState, Skeleton } from '../../components/ui/States'
import { TopBar } from '../../components/ui/TopBar'
import { useAsync } from '../../lib/useAsync'
import { ExplorationMap } from '../../map/ExplorationMap'
import { ProgressCompass } from './components/ProgressCompass'
import { amapUrl, copyText, gpsDistance } from './components/nav'
import './play.css'

const UNFOLD_SEEN_KEY = 'mp.unfolded'
/** 队友在同会话协作，进度可能被别人改动；户外场景不需要更密的轮询 */
const POLL_MS = 20000

function readSeen(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(UNFOLD_SEEN_KEY)
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

function rememberSeen(sid: string) {
  try {
    localStorage.setItem(UNFOLD_SEEN_KEY, JSON.stringify({ ...readSeen(), [sid]: true }))
  } catch {
    // 标记写不进去只影响「是否重播」，不该中断游玩
  }
}

export function Component() {
  const { sid = '' } = useParams()
  const nav = useNavigate()
  const state = useAsync(() => api.play(sid), [sid])
  const [live, setLive] = useState<PlayState>()
  // 相位在**渲染前**同步决定：本地没有「看过」标记就直接以展开态首帧渲染。
  // 放 effect 里决定会让地图先挂成导航态、再重挂成展开态，那一帧的闪动是可见的。
  const [phase, setPhase] = useState<'unfold' | 'explore'>(() => {
    try {
      return readSeen()[sid] === true ? 'explore' : 'unfold'
    } catch {
      return 'explore'
    }
  })
  const [run, setRun] = useState(0)
  const [arriving, setArriving] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [gps, setGps] = useState<{ meters: number } | { error: string }>()

  const data = live ?? state.data

  useEffect(() => {
    setLive(undefined)
    setPhase(readSeen()[sid] === true ? 'explore' : 'unfold')
    setRun(0)
  }, [sid])

  // 进入时刷新一次，之后低频轮询：队友可能刚刚通过了同一处
  useEffect(() => {
    if (!data) return
    const id = window.setInterval(() => {
      if (document.hidden) return
      api.play(sid).then(setLive, () => undefined)
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [data, sid])

  const onSettled = useCallback(() => {
    rememberSeen(sid)
    setPhase('explore')
  }, [sid])

  const nodes = data?.adventure.nodes ?? []
  const checkpoints = nodes.filter((n) => n.kind !== 'final')
  const solved = new Set(data?.session.solved_nodes ?? [])
  const unlocked = new Set(data?.session.unlocked_nodes ?? [])
  const current: PublicNode | undefined = checkpoints.find((n) => unlocked.has(n.id) && !solved.has(n.id))
  const allSolved = checkpoints.length > 0 && checkpoints.every((n) => solved.has(n.id))
  const finished = Boolean(data?.session.finished_at)
  const currentIndex = current ? checkpoints.indexOf(current) : -1
  const poi = current?.poi
  // 红线进度按**真实里程**算：地图上线的长度代表路程，不该按点数均分
  const walked = data?.adventure.segments
    .filter((seg) => solved.has(seg.from))
    .reduce((sum, seg) => sum + seg.meters, 0) ?? 0
  const totalMeters = (data?.adventure.segments ?? []).reduce((sum, seg) => sum + seg.meters, 0) || 1
  const progress = Math.min(1, walked / totalMeters)

  // 全部 checkpoint 解完：直接跳下去，不留在 S6 空屏（screens S6 状态表）
  useEffect(() => {
    if (!data || !allSolved || phase === 'unfold') return
    nav(finished ? `/play/${sid}/result` : `/play/${sid}/finale`, { replace: true })
  }, [data, allSolved, finished, nav, sid, phase])

  const locate = useCallback(() => {
    const point = current?.poi
    if (!point) return
    if (!navigator.geolocation) {
      setGps({ error: '这台设备没有定位能力。你仍然可以阅读点位信息并作答。' })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setGps({ meters: Math.round(gpsDistance(p.coords.longitude, p.coords.latitude, point.lng, point.lat)) }),
      () => setGps({ error: '定位没开，距离和导航暂不可用。你仍然可以阅读点位信息并作答。' }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    )
  }, [current])

  const arrive = useCallback(async () => {
    if (!current) return
    setArriving(true)
    setNotice(undefined)
    try {
      const s = await api.arrive(sid, current.id)
      setLive((prev) => (prev ? { ...prev, session: s } : prev))
      nav(`/play/${sid}/node/${current.id}`)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '没记录上，网络恢复后重试。')
    } finally {
      setArriving(false)
    }
  }, [current, nav, sid])

  const invite = useCallback(async () => {
    const token = sessionTokens.get(sid)
    const ok = await copyText(`${window.location.origin}/join/${sid}?t=${token ?? ''}`)
    setNotice(ok ? '邀请链接已复制，发给队友就能进同一份探险。' : '复制失败，请手动分享地址。')
  }, [sid])

  if (state.error) {
    return (
      <Screen surface="paper">
        <TopBar title="探险" onBack={() => nav('/')} />
        <div className="u-page" style={{ paddingTop: 20 }}>
          <ErrorState message={state.error} hint="会话可能已过期，或链接不完整。" onRetry={state.reload} />
        </div>
      </Screen>
    )
  }

  if (!data) {
    return (
      <Screen surface="paper">
        <TopBar title="展开地图" noBack />
        <div className="u-page" style={{ paddingTop: 20 }}>
          <Skeleton count={2} height={140} />
        </div>
      </Screen>
    )
  }

  const unfolding = phase === 'unfold'

  return (
    <Screen surface={unfolding ? 'paper' : 'blueprint'}>
      {unfolding ? (
        <div className="play-unfold__bar">
          <span className="play-unfold__hint">正在展开路线</span>
          <button className="u-btn u-btn--ghost u-btn--sm play-skip" data-mp-skip>
            跳过演出
          </button>
        </div>
      ) : (
        <TopBar
          title={data.adventure.title}
          onBack={() => nav('/')}
          right={
            <div className="play-topbar-right">
              <Link className="u-iconbtn" to={`/a/${data.adventure.id}/services`} aria-label="沿途服务">
                <ArrowSquareOut size={22} weight="bold" />
              </Link>
              <ProgressCompass total={checkpoints.length} done={solved.size} current={currentIndex} mode="compact" />
            </div>
          }
        />
      )}

      <div className={`play-stage${unfolding ? ' play-stage--unfold' : ''}`}>
        <div className="play-stage__map">
          <ExplorationMap
            key={`${sid}:${run}`}
            adventure={data.adventure}
            mode={unfolding ? 'unfold' : 'navigating'}
            session={data.session}
            progress={progress}
            onSettled={unfolding ? onSettled : undefined}
            onPointSelect={
              unfolding
                ? undefined
                : (id) => {
                    if (solved.has(id) || !unlocked.has(id)) return
                    // final 节点的谜题就是终局口令，服务端会拒绝 /answer，直接走 S9
                    const target = nodes.find((n) => n.id === id)
                    nav(target?.kind === 'final' ? `/play/${sid}/finale` : `/play/${sid}/node/${id}`)
                  }
            }
          />
        </div>

        {!unfolding ? (
          <div className="play-sheet">
            {notice ? <p className="u-banner">{notice}</p> : null}
            {gps && 'error' in gps ? (
              <p className="u-banner">
                <Crosshair size={16} weight="bold" />
                <span>{gps.error}</span>
                <button className="play-linkbtn" onClick={locate}>
                  重试
                </button>
              </p>
            ) : null}

            {current && poi ? (
              <>
                <div className="play-sheet__head">
                  <span className="u-micro">
                    第 {currentIndex + 1} 处 · 共 {checkpoints.length} 处
                  </span>
                  <h2 className="u-title-2">{poi.name ?? current.title}</h2>
                  <p className="u-label play-sheet__meta">
                    {[poi.region ?? current.zone, gps && 'meters' in gps ? `距你 ${gps.meters} m` : undefined]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                {current.task ? (
                  <div className="play-taskbrief">
                    <span className="play-taskbrief__mode">待解</span>
                    <span className="play-taskbrief__text">
                      {current.answer_spec ? `需要交：${current.answer_spec}` : '这一处只需要你看'}
                    </span>
                  </div>
                ) : (
                  <p className="u-note">这一处只需要你看，不需要作答。</p>
                )}

                {/* 首次进入该点位默认展开：故事前置是 PRD 5.1.3 的硬要求 */}
                <details className="play-story" open>
                  <summary>
                    点位故事
                    <CaretDown size={14} weight="bold" />
                  </summary>
                  <p className="u-story u-hand">{current.story}</p>
                </details>
              </>
            ) : (
              <div className="play-sheet__head">
                <h2 className="u-title-2">按红线继续走</h2>
                <p className="u-label">
                  已通过 {solved.size} / {checkpoints.length} 处。点地图上亮着的那处。
                </p>
              </div>
            )}

            <div className="play-sheet__acts">
              <button className="u-chip" onClick={() => void invite()}>
                <Users size={15} weight="bold" />
                邀请队友
              </button>
              <button
                className="u-chip"
                onClick={() => {
                  setRun((r) => r + 1)
                  setPhase('unfold')
                }}
              >
                <NavigationArrow size={15} weight="bold" />
                重看展开
              </button>
              <button className="u-chip" onClick={locate}>
                <Crosshair size={15} weight="bold" />
                核对距离
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {!unfolding && current && poi ? (
        <ActionBar>
          <Button
            variant="secondary"
            onClick={() => window.open(amapUrl(poi.lng, poi.lat, poi.name ?? current.title), '_blank', 'noopener')}
          >
            导航到此处
          </Button>
          <Button busy={arriving} onClick={() => void arrive()}>
            我已到达
          </Button>
        </ActionBar>
      ) : null}
    </Screen>
  )
}
