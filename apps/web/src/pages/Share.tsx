import { Copy, HandsClapping } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api/client'
import { Button, ErrorState, PaperCard, RouteSketch, Screen, Skeleton, Thread } from '../components/ui'
import { project } from '../lib/thread'
import { dur, formatLabel } from '../lib/labels'
import { useAsync } from '../lib/useAsync'

/** S13 分享落地：先看他的战绩，再看这条线本身，最后才是入口。 */
export function Component() {
  const { sid = '' } = useParams()
  const card = useAsync(() => api.share(sid), [sid])
  const [note, setNote] = useState<string>()

  const s = card.data?.session
  const a = card.data?.adventure
  const footprint = card.data?.footprint ?? []
  const box = { w: 320, h: 132 }
  const pts = footprint.length >= 2 ? project(footprint, box.w, box.h - 16, 14).pts : []
  const hints = Object.values(s?.hints_used ?? {}).reduce((x, y) => x + y, 0)
  const grade = hints === 0 ? 'A' : hints >= 4 ? 'C' : 'B'
  const link = typeof location === 'undefined' ? '' : location.href

  return (
    <Screen>
      <div className="u-page" style={{ paddingTop: 28, paddingBottom: 32, gap: 18 }}>
        {card.slow && !card.data && !card.error ? <Skeleton count={2} height={160} /> : null}
        {card.error ? (
          <ErrorState message={card.error} hint="这条存根可能已经被删除，或者链接不完整。" onRetry={card.reload} />
        ) : null}

        {s && a ? (
          <>
            <p className="u-hand u-muted" style={{ margin: 0, fontSize: 'var(--fs-story)' }}>
              {s.team_name} 的探险存根
            </p>
            <div className="u-col" style={{ gap: 10 }}>
              <h1 className="u-display-1" style={{ fontSize: 'var(--fs-display-2)' }}>
                {a.title}
              </h1>
              <p className="u-label u-mono" style={{ margin: 0 }}>
                走过 {s.solved_nodes.length} / {a.node_count} 处 · {dur(s.elapsed_sec)} · 完整度 {grade}
                {card.data?.rank ? ` · 疾风榜第 ${card.data.rank} 名` : ''}
              </p>
            </div>

            <PaperCard flat style={{ position: 'relative', height: box.h, overflow: 'hidden' }}>
              {pts.length >= 2 ? (
                <Thread pts={pts} size={box} mode="solid" progress={1} nodes color="var(--thread-color)" />
              ) : (
                <RouteSketch route={a.outline} height={box.h} frame />
              )}
            </PaperCard>
            <p className="u-label" style={{ margin: 0 }}>
              他走过的红线。你的会落在同一张地图上。
            </p>

            {s.photos.length ? (
              <div className="u-row" style={{ gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
                {s.photos.slice(0, 5).map((p) => (
                  <img
                    key={p.url}
                    src={p.url}
                    alt="途中实拍"
                    style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 'var(--r-card)', flex: 'none', background: 'var(--surface-sunken)' }}
                  />
                ))}
              </div>
            ) : null}

            <div className="u-tear" />

            <section className="u-col" style={{ gap: 10 }}>
              <h2 className="u-heading">以下是这条探险本身</h2>
              <p className="u-label" style={{ margin: 0 }}>
                {a.theme} · {a.region} · {formatLabel(a.format)} · {a.duration_hours}h · {a.team_size}
              </p>
              <PaperCard torn className="u-col" style={{ padding: 16, gap: 8 }}>
                <p className="u-story" style={{ margin: 0 }}>{a.subtitle}</p>
                <p className="u-label" style={{ margin: 0 }}>
                  共 {a.node_count} 处 · {a.distance_km} km
                </p>
              </PaperCard>
            </section>

            <p className="u-label" style={{ margin: 0 }}>
              起点线索需要打开契约页才给，这是这条产品的规矩：只发线索不发地图。
            </p>

            <div className="u-col" style={{ gap: 10 }}>
              <Link to={`/a/${a.id}`} style={{ textDecoration: 'none' }}>
                <Button block>
                  <HandsClapping size={20} weight="bold" />
                  也走这条
                </Button>
              </Link>
              <Button
                block
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard?.writeText(`${a.title} ${link}`)
                  setNote('链接已复制。约人一起走，队伍里进度是同步的。')
                }}
              >
                <Copy size={20} weight="bold" />
                拉人一起走
              </Button>
              {note ? <p className="u-label" style={{ margin: 0 }}>{note}</p> : null}
            </div>

            <p className="u-micro" style={{ margin: 0 }}>
              在微信里打开可继续浏览；下单相关操作会回到携程 App。
            </p>
          </>
        ) : null}
      </div>
    </Screen>
  )
}
