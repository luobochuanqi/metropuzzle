import { Megaphone } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { api } from '../api/client'
import type { Board } from '../api/types'
import { Button, ErrorState, NavBar, Page, Section, Skeleton, Stat, Tag, toast } from '../components/ui'
import { ago, dur } from '../lib/labels'
import { useAsync } from '../lib/useAsync'
import type { MapMarker } from '../map/CityMap'
import { CityMap } from '../map/CityMap'
import { routeLines } from '../map/route'
import './board.css'

/** 看板放在组织方大屏上，5 秒足够"实时"，又不给服务端添压 */
const POLL_MS = 5000

const PRESETS = ['注意安全，过马路请走斑马线', '19:30 前请到滨江大道集合', '补给点：世纪大道站 2 号口']

/** 组织方实时看板：各队排名、位置与进度，推送通知到所有在玩队伍 */
export function Component() {
  const { id = '' } = useParams()
  const adv = useAsync(() => api.adventure(id), [id])
  const first = useAsync(() => api.board(id), [id])
  const [live, setLive] = useState<Board>()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const board = live ?? first.data

  useEffect(() => {
    const t = window.setInterval(() => {
      if (!document.hidden) api.board(id).then(setLive, (e: unknown) => console.warn('刷新看板失败', e))
    }, POLL_MS)
    return () => window.clearInterval(t)
  }, [id])

  const a = adv.data
  const lines = useMemo(() => (a ? routeLines(a) : []), [a])
  // 每个点位一个标记：有队伍停留时亮起并写队名，位置即该队最近解出/到达的节点
  const markers = useMemo<MapMarker[]>(() => {
    if (!a || !board) return []
    let no = 0
    return a.nodes.flatMap((n) => {
      if (!n.poi) return []
      const index = n.kind === 'final' ? '终' : ++no
      const here = board.teams.filter((t) => t.node_id === n.id)
      const label = here.length === 0 ? undefined : here.length === 1 ? here[0].team_name : `${here[0].team_name} 等 ${here.length} 队`
      return [{ id: n.id, lng: n.poi.lng, lat: n.poi.lat, index, label, state: here.length ? 'current' : 'locked' }]
    })
  }, [a, board])

  const send = async (msg: string) => {
    setSending(true)
    try {
      const bc = await api.broadcast(id, msg)
      setLive((b) => {
        const cur = b ?? first.data
        return cur && { ...cur, broadcast: bc }
      })
      setText('')
      toast('已推送给所有在玩队伍')
    } catch (e) {
      toast(e instanceof Error ? e.message : '推送失败，稍后重试')
    } finally {
      setSending(false)
    }
  }

  if (first.error || adv.error)
    return (
      <Page>
        <NavBar title="组织方看板" />
        <ErrorState
          message={first.error ?? adv.error ?? ''}
          onRetry={() => {
            first.reload()
            adv.reload()
          }}
        />
      </Page>
    )
  if (!board || !a)
    return (
      <Page>
        <NavBar title="组织方看板" />
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={3} height={120} />
        </div>
      </Page>
    )

  const playing = board.teams.filter((t) => !t.finished)
  const avg = playing.length ? Math.round((playing.reduce((s, t) => s + t.solved / t.total, 0) / playing.length) * 100) : 0

  return (
    <Page className="bd">
      <NavBar title="组织方看板" />
      <div className="bd-head">
        <b className="k-ellipsis">{board.adventure.title}</b>
        <span className="bd-live">
          <i /> 每 5 秒刷新
        </span>
      </div>
      <div className="bd-stats k-card">
        <Stat value={playing.length} unit="队" label="正在进行" />
        <Stat value={board.teams.length - playing.length} unit="队" label="已完赛" />
        <Stat value={avg} unit="%" label="平均进度" />
      </div>

      <div className="bd-map k-card">
        <CityMap city={a.city} markers={markers} lines={lines} fitKey={id} padding={{ top: 48, bottom: 24, left: 32, right: 32 }} />
      </div>

      <Section title="推送通知" sub="出现在所有在玩队伍的游玩页">
        <div className="bd-cast k-card">
          {board.broadcast ? (
            <p className="bd-cast__cur">
              <Megaphone size={14} weight="fill" /> {board.broadcast.text}
              <small className="k-muted">{ago(board.broadcast.at)}</small>
            </p>
          ) : null}
          <div className="bd-cast__row">
            <input value={text} maxLength={80} placeholder="一句话通知，最多 80 字" onChange={(e) => setText(e.target.value)} aria-label="通知内容" />
            <Button size="m" busy={sending} disabled={!text.trim()} onClick={() => void send(text)}>
              推送
            </Button>
          </div>
          <div className="bd-cast__presets">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setText(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title="实时排名" sub="进度 → 分数 → 用时">
        <ol className="bd-list k-card">
          {board.teams.length === 0 ? <li className="bd-empty k-muted">24 小时内还没有队伍开局</li> : null}
          {board.teams.map((t) => (
            <li key={t.session_id} className="bd-row">
              <span className="bd-row__no k-num" data-r={t.rank}>
                {t.rank}
              </span>
              <span className="bd-row__main">
                <span className="k-spread">
                  <b className="k-ellipsis">{t.team_name}</b>
                  <span className="bd-row__score">
                    <b className="k-num">{t.score}</b>分
                  </span>
                </span>
                <span className="bd-row__prog">
                  <i>
                    <em style={{ width: `${Math.round((t.solved / t.total) * 100)}%` }} />
                  </i>
                  <small className="k-num">
                    {t.solved}/{t.total}
                  </small>
                </span>
                <span className="bd-row__meta">
                  {t.finished ? <Tag tone="green">已完赛</Tag> : <Tag tone="brand">{t.team_size} 人</Tag>}
                  <span className="k-ellipsis">{t.node_title ? `在「${t.node_title}」` : '刚出发'}</span>
                  <span className="bd-row__time">
                    提示 {t.hints_used} · {dur(t.elapsed_sec)}
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </Page>
  )
}
