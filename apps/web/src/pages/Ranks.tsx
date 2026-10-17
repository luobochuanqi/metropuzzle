import { Crown, Trophy } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { RankEntry, Rankings } from '../api/types'
import { Button, Chips, EmptyState, ErrorState, Img, NavBar, OfflineBanner, Page, RowSkeleton, Tabs } from '../components/ui'
import { dur, wan } from '../lib/labels'
import { useAsync } from '../lib/useAsync'
import './shell.css'

const BOARDS: { key: Rankings['board']; label: string; note: string }[] = [
  { key: 'popular', label: '人气榜', note: '近 24 小时新增完赛人数，组队完赛权重更高' },
  { key: 'rating', label: '口碑榜', note: '完赛玩家真实评分，累计 10 条评价才进榜' },
  { key: 'speed', label: '疾风榜', note: '同一路线上的完成质量：用时短、提示少' },
]
const MEDAL = ['gold', 'silver', 'bronze']

function metric(board: Rankings['board'], v: number): string {
  if (board === 'rating') return `${v.toFixed(1)} 分`
  if (board === 'speed') return dur(v)
  return `${wan(Math.round(v))} 热度`
}

export function Component() {
  const [board, setBoard] = useState<Rankings['board']>('popular')
  const [adventureId, setAdventureId] = useState<string>()
  const adventures = useAsync(() => api.adventures(), [])
  const speedId = board === 'speed' ? adventureId : undefined
  const rank = useAsync(() => api.rankings(board, speedId), [board, speedId])

  // 分榜候选按完赛量排；默认选第一条，否则「已选中」和列表对不上
  const pickable = useMemo(
    () => [...(adventures.data ?? [])].sort((x, y) => y.stats.completions - x.stats.completions).slice(0, 8),
    [adventures.data],
  )
  useEffect(() => {
    if (board === 'speed' && !adventureId && pickable.length) setAdventureId(pickable[0].id)
  }, [board, adventureId, pickable])

  const entries = rank.data?.entries ?? []
  const podium = [entries[1], entries[0], entries[2]].filter((e): e is RankEntry => !!e)
  const teams = rank.data?.teams

  return (
    <Page>
      <NavBar clear title="探险榜" />
      <OfflineBanner text="榜单显示的是上次加载的结果。" />
      <div className="rk-hero">
        <Trophy size={120} weight="duotone" className="rk-hero__deco" />
        <h1>都市谜境 · 探险榜</h1>
        <p>{BOARDS.find((b) => b.key === board)!.note}</p>
      </div>

      <div className="rk-body">
        <Tabs items={BOARDS} value={board} onChange={setBoard} />

        {rank.pending && !rank.data ? (
          <div style={{ padding: 16 }}>
            <div className="k-sk" style={{ height: 180, marginBottom: 12 }} />
            <RowSkeleton count={5} />
          </div>
        ) : null}
        {rank.error ? <ErrorState message={rank.error} hint="榜单不影响你继续玩。" onRetry={rank.reload} /> : null}
        {rank.data && entries.length === 0 ? (
          <EmptyState
            title="这个周期还没有上榜路线"
            hint="先完赛的那批人会最先出现在这里。"
            action={
              <Link to="/create" style={{ textDecoration: 'none' }}>
                <Button size="m">去创建探险</Button>
              </Link>
            }
          />
        ) : null}

        {podium.length ? (
          <div className="rk-podium">
            {podium.map((e) => (
              <Link key={e.adventure.id} to={`/a/${e.adventure.id}`} className={`rk-pod rk-pod--${MEDAL[e.rank - 1] ?? 'bronze'}`}>
                {e.rank === 1 ? <Crown size={22} weight="fill" className="rk-pod__crown" /> : null}
                <Img src={e.adventure.cover} w={e.rank === 1 ? 84 : 68} h={e.rank === 1 ? 84 : 68} className="rk-pod__img" />
                <b className="rk-pod__no k-num">{e.rank}</b>
                <span className="rk-pod__title k-clamp2">{e.adventure.title}</span>
                <span className="rk-pod__v k-num">{metric(board, e.value)}</span>
                <span className="rk-pod__stand" />
              </Link>
            ))}
          </div>
        ) : null}

        <div className="rk-list">
          {entries.slice(3, 20).map((e) => (
            <Link key={e.adventure.id} to={`/a/${e.adventure.id}`} className="rk-row">
              <b className="rk-row__no k-num">{e.rank}</b>
              <Img src={e.adventure.cover} w={64} h={64} radius={8} />
              <span className="rk-row__main">
                <b className="k-ellipsis">{e.adventure.title}</b>
                <small className="k-ellipsis">
                  {e.adventure.city} · {e.adventure.duration_hours}h · {wan(e.adventure.stats.completions)} 人玩过
                </small>
                <small>{e.label}</small>
              </span>
              <span className="rk-row__v k-num">{metric(board, e.value)}</span>
            </Link>
          ))}
        </div>

        {board === 'speed' ? (
          <section className="rk-teams">
            <h2>队伍分榜</h2>
            <p className="k-muted">选一条路线，看同一张地图上谁最快</p>
            <Chips items={pickable.map((a) => ({ key: a.id, label: a.title }))} value={adventureId ?? ''} onChange={setAdventureId} />
            {!teams || teams.length === 0 ? (
              rank.data ? (
                <EmptyState
                  title="这条路线还没有疾风记录"
                  hint="第一个完赛的队伍会出现在这里。"
                  action={
                    <Link to={`/a/${adventureId}`} style={{ textDecoration: 'none' }}>
                      <Button size="m" variant="secondary">
                        去看这条路线
                      </Button>
                    </Link>
                  }
                />
              ) : null
            ) : (
              <div className="rk-list">
                {teams.slice(0, 10).map((t) => (
                  <div key={`${t.rank}-${t.team_name}`} className="rk-row">
                    <b className={`rk-row__no k-num rk-row__no--${MEDAL[t.rank - 1] ?? 'n'}`}>{t.rank}</b>
                    <span className="rk-row__main">
                      <b className="k-ellipsis">{t.team_name}</b>
                      <small>
                        提示 {t.hints_used} 次 · {t.score} 分
                      </small>
                    </span>
                    <span className="rk-row__v k-num">{t.elapsed_sec > 0 ? dur(t.elapsed_sec) : '-'}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </Page>
  )
}
