import { Trophy } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Rankings } from '../api/types'
import { EmptyState, ErrorState, OfflineBanner, PaperCard, RowSkeleton, Screen, Stars, TopBar } from '../components/ui'
import { AdventureRow } from '../components/AdventureCardView'
import { dur } from '../lib/labels'
import { useAsync } from '../lib/useAsync'

const BOARDS = [
  { key: 'popular', label: '人气榜', note: '近 24 小时新增完赛人数，组队完赛权重更高。' },
  { key: 'rating', label: '口碑榜', note: '完赛者评分。提示用得多但依然好评的会适度保留。' },
  { key: 'speed', label: '疾风榜', note: '同一条活动上的完成质量：用时不长、提示用得少。跨活动不可比。' },
] as const

export function Component() {
  const [board, setBoard] = useState<Rankings['board']>('popular')
  const [adventureId, setAdventureId] = useState<string>()
  const adventures = useAsync(() => api.adventures(), [])
  const rank = useAsync(() => api.rankings(board, adventureId), [board, adventureId])

  // 活动选择器的候选：按完赛量排，默认必须落在候选内的第一条，否则「已选中」和列表对不上
  const pickable = useMemo(
    () =>
      [...(adventures.data ?? [])]
        .sort((x, y) => y.stats.completions - x.stats.completions)
        .slice(0, 8),
    [adventures.data],
  )

  useEffect(() => {
    if (board !== 'speed' || adventureId || pickable.length === 0) return
    setAdventureId(pickable[0].id)
  }, [board, adventureId, pickable])

  const note = BOARDS.find((b) => b.key === board)!.note
  const teams = rank.data?.teams

  return (
    <Screen>
      <TopBar noBack title="榜单" right={<Trophy size={20} weight="bold" />} />
      <OfflineBanner text="榜单显示的是上次加载的结果。" />
      <div className="u-page u-page--tab">
        <div className="u-wrap" style={{ marginTop: 18 }} role="tablist" aria-label="榜单类型">
          {BOARDS.map((b) => (
            <button
              key={b.key}
              role="tab"
              aria-selected={board === b.key}
              className="u-chip"
              data-on={board === b.key}
              onClick={() => setBoard(b.key)}
            >
              {b.label}
            </button>
          ))}
        </div>
        <p className="u-label" style={{ margin: '10px 0 0' }}>
          {note}
        </p>

        {board === 'speed' ? (
          <div className="u-wrap" style={{ marginTop: 14 }} role="group" aria-label="选择活动">
            {pickable.map((a) => (
              <button key={a.id} className="u-chip" aria-pressed={adventureId === a.id} onClick={() => setAdventureId(a.id)}>
                {a.title}
              </button>
            ))}
          </div>
        ) : null}

        <div style={{ marginTop: 18 }}>
          {rank.slow && !rank.data && !rank.error ? <RowSkeleton count={8} /> : null}
          {rank.error ? <ErrorState message={rank.error} hint="榜单不影响你继续玩。" onRetry={rank.reload} /> : null}

          {/* 疾风榜是队伍分榜，只有这个榜才读 teams；其余榜读活动维度 */}
          {board === 'speed' ? (
            !adventureId ? (
              <p className="u-label" style={{ margin: 0 }}>
                选一条活动，才能看它的队伍分榜。
              </p>
            ) : !teams || teams.length === 0 ? (
              <EmptyState
                title={rank.data ? '这条活动还没有疾风记录' : '分榜还在加载'}
                hint="先走的队伍会出现在这里。"
                action={
                  <Link className="u-btn u-btn--secondary" to={`/a/${adventureId}`} style={{ textDecoration: 'none' }}>
                    去看这条活动
                  </Link>
                }
              />
            ) : (
              <PaperCard flat className="u-list" style={{ padding: '0 14px' }}>
                {teams.slice(0, 10).map((t) => (
                  <div key={`${t.rank}-${t.team_name}`} className="u-listitem" style={{ background: 'none' }}>
                    <span className="u-mono u-label" style={{ width: 20 }}>{t.rank}</span>
                    <span className="u-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontWeight: 700 }}>{t.team_name}</span>
                      <span className="u-label u-mono">
                        {t.elapsed_sec > 0 ? `${dur(t.elapsed_sec)} · ` : ''}提示 {t.hints_used} 次 · {t.score} 分
                      </span>
                    </span>
                  </div>
                ))}
              </PaperCard>
            )
          ) : rank.data && rank.data.entries.length === 0 ? (
            <EmptyState
              title="这个周期还没有完赛记录"
              hint="先走的那批人会先出现在这里。"
              action={
                <Link className="u-btn u-btn--primary" to="/" style={{ textDecoration: 'none' }}>
                  去看货架
                </Link>
              }
            />
          ) : (
            <PaperCard flat className="u-list" style={{ padding: '0 14px' }}>
              {(rank.data?.entries ?? []).slice(0, 10).map((e) => (
                <AdventureRow key={e.adventure.id} card={e.adventure} rank={e.rank} value={e.value} label={e.label} />
              ))}
              {rank.data && rank.data.entries.length > 10 ? (
                <p className="u-label" style={{ padding: '10px 0', margin: 0 }}>
                  共 {rank.data.entries.length} 条，只列前 10 条。活动需累计 10 次完赛才进榜。
                </p>
              ) : null}
            </PaperCard>
          )}
        </div>

        {/* 口碑参考只在活动维度下有意义：队伍分榜的行没有活动统计 */}
        {board !== 'speed' && rank.data?.entries.length ? (
          <section className="u-section">
            <h2 className="u-heading">口碑参考</h2>
            <div className="u-col" style={{ gap: 10, paddingBottom: 8 }}>
              {rank.data.entries.slice(0, 4).map((e) => (
                <div key={e.adventure.id} className="u-spread">
                  <span className="u-label">{e.adventure.title}</span>
                  <Stars value={e.adventure.stats.rating} count={e.adventure.stats.rating_count} />
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </Screen>
  )
}
