import { ArrowSquareOut, NavigationArrow, Signpost } from '@phosphor-icons/react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { ActionBar, Button, ErrorState, PaperCard, RouteSketch, Screen, Skeleton, Stars, TopBar } from '../components/ui'
import { difficultyMark, formatLabel } from '../lib/labels'
import { routeOf } from '../lib/adventure'
import { useAsync } from '../lib/useAsync'

/** S1-D 卡片放大态：只给第一条线索，起点必须说清楚（community-prd BR-S3） */
export function Component() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const adv = useAsync(() => api.adventure(id), [id])

  const a = adv.data
  // 没有入边的节点就是起点（Unlock{From:""} 表示开局即解锁）
  const entry = a
    ? a.nodes.find((n) => n.kind !== 'final' && !a.unlocks.some((u) => u.to === n.id)) ?? a.nodes[0]
    : undefined
  const intro = a?.nodes.find((n) => n.kind === 'narrative')
  const checkpoints = a?.nodes.filter((n) => n.kind === 'checkpoint').length ?? 0

  return (
    <Screen>
      <TopBar title={a?.title} />
      <div className="u-page u-page--bar">
        {adv.slow && !a && !adv.error ? <Skeleton count={2} height={200} /> : null}
        {adv.error ? (
          <div style={{ marginTop: 20 }}>
            <ErrorState message={adv.error} hint="活动仍然存在，重试一次即可。" onRetry={adv.reload} />
          </div>
        ) : null}
        {a ? (
          <>
            <div style={{ margin: '-1px 0 0' }}>
              <RouteSketch route={routeOf(a.nodes)} height={220} frame />
            </div>
            <h1 className="u-display-1" style={{ marginTop: 18 }}>
              {a.title}
            </h1>
            <p className="u-label" style={{ margin: '8px 0 0' }}>
              {a.theme} · {a.region}
            </p>
            <p className="u-label" style={{ margin: '2px 0 0' }}>
              {a.subtitle}
            </p>

            <section className="u-section">
              <h2 className="u-heading">规则</h2>
              <p className="u-label" style={{ margin: 0 }}>
                {formatLabel(a.format)} · 每处一题 · {a.duration_hours}h · {a.team_size} · {a.distance_km} km
              </p>
              <p className="u-label" style={{ margin: 0 }}>
                只发线索不发地图，到点才算。
              </p>
              <p className="u-label u-row" style={{ margin: 0, gap: 8, flexWrap: 'wrap' }}>
                <span className="u-seal-text" aria-label={`难度 ${a.difficulty} 级`}>{difficultyMark(a.difficulty)}</span>
                <span className="u-mono">共 {checkpoints} 处点位</span>
                <Stars value={a.stats.rating} count={a.stats.rating_count} />
              </p>
              {a.best_time ? <p className="u-micro" style={{ margin: 0 }}>推荐时段 {a.best_time}</p> : null}
            </section>

            <section className="u-section">
              <h2 className="u-heading">序章</h2>
              <PaperCard torn className="u-story" style={{ padding: 16 }}>
                {a.worldview}
              </PaperCard>
            </section>

            {entry ? (
              <section className="u-section">
                <h2 className="u-heading">第一条线索</h2>
                <PaperCard flat className="u-col" style={{ padding: 16, gap: 8 }}>
                  <p className="u-story" style={{ margin: 0 }}>{intro?.story || entry.story}</p>
                  <p className="u-label" style={{ margin: 0 }}>
                    起点区域：{entry.poi?.region ?? a.region}
                  </p>
                </PaperCard>
              </section>
            ) : null}

            <section className="u-section" style={{ paddingBottom: 20 }}>
              <h2 className="u-heading">点位数与难度来源</h2>
              <p className="u-label" style={{ margin: 0 }}>
                共 {checkpoints} 处点位，另有 1 处终局；难度由点位数量、题量与历史提示使用均值推出。
              </p>
              <Link to={`/a/${a.id}/services`} className="u-btn u-btn--secondary u-btn--block" style={{ textDecoration: 'none' }}>
                <Signpost size={20} weight="bold" />
                看这条线的后勤
              </Link>
            </section>
          </>
        ) : null}
      </div>

      <ActionBar note={a ? `${checkpoints} 处点位 · 约 ${a.duration_hours} 小时` : undefined}>
        <Button variant="ghost" disabled={!a} onClick={() => a && nav(`/a/${a.id}/services`)}>
          <NavigationArrow size={20} weight="bold" />
          后勤
        </Button>
        <Button disabled={!a} onClick={() => a && nav(`/contract/${a.id}`)}>
          <ArrowSquareOut size={20} weight="bold" />
          签下契约
        </Button>
      </ActionBar>
    </Screen>
  )
}
