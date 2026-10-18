import { Megaphone } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { api } from '../../api/client'
import type { Board } from '../../api/types'
import { Button, EmptyState, ErrorState, NavBar, Page, Section, Skeleton, Stat, Tabs, Tag, toast } from '../../components/ui'
import { ago, dur } from '../../lib/labels'
import { useAsync } from '../../lib/useAsync'
import type { MapMarker } from '../../map/CityMap'
import { CityMap } from '../../map/CityMap'
import { routeLines } from '../../map/route'
import './console.css'

/** 看板放在组织方大屏上，5 秒足够"实时"，又不给服务端添压 */
const POLL_MS = 5000

const PRESETS = ['注意安全，过马路请走斑马线', '19:30 前请到滨江大道集合', '补给点：世纪大道站 2 号口']

type Pane = 'roster' | 'board' | 'cast'
const PANES: { key: Pane; label: string }[] = [
  { key: 'roster', label: '报名名单' },
  { key: 'board', label: '实时看板' },
  { key: 'cast', label: '广播' },
]

/** 组织方控制台：一场线下活动的报名名单、从活动入口开局的队伍实时排名，以及推送给这些队伍的通知 */
export function Component() {
  const { id = '' } = useParams()
  const [pane, setPane] = useState<Pane>('roster')
  const ev = useAsync(() => api.event(id), [id])
  const roster = useAsync(() => api.enrollments(id), [id])
  const advId = ev.data?.adventure_id
  const adv = useAsync(() => (advId ? api.adventure(advId) : Promise.resolve(undefined)), [advId])
  const first = useAsync(() => (advId ? api.board(id) : Promise.resolve(undefined)), [id, advId])
  const [live, setLive] = useState<Board>()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const board = live ?? first.data

  useEffect(() => {
    if (!advId) return
    const t = window.setInterval(() => {
      if (!document.hidden) api.board(id).then(setLive, (e: unknown) => console.warn('刷新看板失败', e))
    }, POLL_MS)
    return () => window.clearInterval(t)
  }, [id, advId])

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
      toast('已推送给本活动所有在玩队伍')
    } catch (e) {
      toast(e instanceof Error ? e.message : '推送失败，稍后重试')
    } finally {
      setSending(false)
    }
  }

  const error = ev.error ?? roster.error ?? first.error ?? adv.error
  if (error)
    return (
      <Page>
        <NavBar title="组织方控制台" />
        <ErrorState
          message={error}
          onRetry={() => {
            ev.reload()
            roster.reload()
            first.reload()
            adv.reload()
          }}
        />
      </Page>
    )
  const e = ev.data
  if (!e || !roster.data || (advId && (!board || !a)))
    return (
      <Page>
        <NavBar title="组织方控制台" />
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={3} height={120} />
        </div>
      </Page>
    )

  const teams = board?.teams ?? []
  const playing = teams.filter((t) => !t.finished)
  const avg = playing.length ? Math.round((playing.reduce((s, t) => s + t.solved / t.total, 0) / playing.length) * 100) : 0
  const noAdv = <EmptyState title="这场活动没有关联线上探险" hint="发布活动时关联一条线上路线，即可实时查看各队进度并推送通知。" />

  return (
    <Page className="bd">
      <NavBar title="组织方控制台" />
      <div className="bd-head">
        <b className="k-ellipsis">{e.title}</b>
        {advId ? (
          <span className="bd-live">
            <i /> 每 5 秒刷新
          </span>
        ) : null}
      </div>
      <div className="bd-stats k-card">
        <Stat value={`${e.enrolled}/${e.quota}`} unit="人" label="已报名" />
        <Stat value={playing.length} unit="队" label="正在进行" />
        <Stat value={teams.length - playing.length} unit="队" label="已完赛" />
      </div>

      <Tabs items={PANES} value={pane} onChange={setPane} sticky />

      {pane === 'roster' ? (
        <Section title="报名名单" sub={`${roster.data.orders} 单 · ${roster.data.people} 人 · 新报名在前`}>
          <ol className="bd-list k-card">
            {roster.data.enrollments.length === 0 ? <li className="bd-empty k-muted">还没有人报名</li> : null}
            {roster.data.enrollments.map((en) => (
              <li key={en.id} className="bd-row">
                <span className="bd-row__main">
                  <span className="k-spread">
                    <b className="k-ellipsis">{en.name}</b>
                    <Tag tone="brand">{en.count} 人</Tag>
                  </span>
                  <span className="bd-row__meta">
                    <span>
                      核销码 <b className="k-num bd-code">{en.code}</b>
                    </span>
                    <span className="bd-row__time">{ago(en.at)}报名</span>
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {pane === 'board' ? (
        !advId || !a ? (
          noAdv
        ) : (
          <>
            <div className="bd-map k-card">
              <CityMap city={a.city} markers={markers} lines={lines} fitKey={id} padding={{ top: 48, bottom: 24, left: 32, right: 32 }} />
            </div>
            <Section title="实时排名" sub={`平均进度 ${avg}% · 进度 → 分数 → 用时`}>
              <ol className="bd-list k-card">
                {teams.length === 0 ? <li className="bd-empty k-muted">还没有队伍从本活动入口开局</li> : null}
                {teams.map((t) => (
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
          </>
        )
      ) : null}

      {pane === 'cast' ? (
        !advId ? (
          noAdv
        ) : (
          <Section title="推送通知" sub={`出现在本活动 ${playing.length} 支在玩队伍的游玩页`}>
            <div className="bd-cast k-card">
              {board?.broadcast ? (
                <p className="bd-cast__cur">
                  <Megaphone size={14} weight="fill" /> {board.broadcast.text}
                  <small className="k-muted">{ago(board.broadcast.at)}</small>
                </p>
              ) : null}
              <div className="bd-cast__row">
                <input value={text} maxLength={80} placeholder="一句话通知，最多 80 字" onChange={(ev) => setText(ev.target.value)} aria-label="通知内容" />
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
        )
      ) : null}
    </Page>
  )
}
