import { Copy, ShareNetwork, Sneaker } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { ActionBar, Button, ClaimSeal, ErrorState, PaperCard, RouteSketch, Screen, Skeleton, StarRater, TopBar } from '../components/ui'
import { dateTime, dur, integrityOf } from '../lib/labels'
import { routeOf } from '../lib/adventure'
import { useAsync } from '../lib/useAsync'

/** S10 结算：红章、数据、存根。整屏像一张可以从中间撕下的存根。 */
export function Component() {
  const { sid = '' } = useParams()
  const nav = useNavigate()
  const play = useAsync(() => api.play(sid), [sid])
  const [rating, setRating] = useState<number>()
  const [shareNote, setShareNote] = useState<string>()

  const s = play.data?.session
  const a = play.data?.adventure

  const meters = useMemo(() => (a?.segments ?? []).reduce((sum, seg) => sum + seg.meters, 0), [a])
  const hints = useMemo(() => Object.values(s?.hints_used ?? {}).reduce((x, y) => x + y, 0), [s])
  const rank = useAsync(
    () => (a ? api.rankings('speed', a.id) : Promise.resolve(undefined)),
    [a?.id],
  )
  const mine = rank.data?.teams?.find((t) => t.team_name === s?.team_name)
  const above = mine && rank.data?.teams ? rank.data.teams.find((t) => t.rank === mine.rank - 1) : undefined
  const grade = integrityOf(hints, 4)
  // 结算口径只数 checkpoint：solved_nodes 含终局节点，直接用会写出「9 / 8 处」这种自相矛盾的数字
  const checkpointIds = (a?.nodes ?? []).filter((n) => n.kind === 'checkpoint').map((n) => n.id)

  const link = typeof location === 'undefined' ? '' : `${location.origin}/s/${sid}`

  const share = async () => {
    const text = a ? `${a.title} · ${a.theme} · ${(meters / 1000).toFixed(1)} km · 完整度 ${grade}` : '都市谜境'
    if (navigator.share) {
      try {
        await navigator.share({ title: '我的探险存根', text, url: link })
        return
      } catch {
        // 用户取消分享不是错误，继续走复制路径
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${link}`)
      setShareNote('链接已复制，直接发给朋友就行。')
    } catch {
      setShareNote(`分享没成功，可以手动复制这条：${link}`)
    }
  }

  if (play.error) {
    return (
      <Screen>
        <TopBar title="结算" />
        <div className="u-page">
          <div style={{ marginTop: 24 }}>
            <ErrorState message={play.error} hint="成绩在服务端，重试一次通常就能拿到。" onRetry={play.reload} />
          </div>
        </div>
      </Screen>
    )
  }

  return (
    <Screen>
      <TopBar title="结算" />
      <div className="u-page u-page--bar" style={{ alignItems: 'center' }}>
        {play.slow && !s && !play.error ? (
          <div style={{ width: '100%', marginTop: 20 }}>
            <Skeleton count={2} height={180} />
          </div>
        ) : null}

        {s && a ? (
          <>
            <div style={{ marginTop: 24 }}>
              <ClaimSeal
                size={120}
                route={routeOf(a.nodes)}
                label={s.finished_at ? (grade === 'A' ? '零提示完赛' : `完整度 ${grade}`) : '尚未完赛'}
              />
            </div>

            <h1 className="u-display-1" style={{ marginTop: 20, textAlign: 'center' }}>
              {a.title}
            </h1>
            <p className="u-label" style={{ margin: '8px 0 0' }}>
              {dateTime(s.started_at)}
              {s.finished_at ? ` - ${dateTime(s.finished_at).split('· ')[1] ?? ''}` : ' · 进行中'}
            </p>

            <div className="u-ledger" style={{ marginTop: 22, width: '100%' }}>
              {[
                { k: '里程', v: `${(meters / 1000).toFixed(1)} km` },
                { k: '点位', v: `${checkpointIds.filter((id) => s.solved_nodes.includes(id)).length} / ${checkpointIds.length}` },
                { k: '用时', v: dur(s.elapsed_sec) },
                { k: '提示', v: `${hints} 次` },
              ].map((c) => (
                <div key={c.k}>
                  <b>{c.v}</b>
                  <span className="u-micro">{c.k}</span>
                </div>
              ))}
            </div>

            <div className="u-tear" style={{ width: '100%' }} />

            <section className="u-section" style={{ marginTop: 0, width: '100%' }}>
              <h2 className="u-heading">你的照片</h2>
              {s.photos.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {s.photos.slice(0, 4).map((p) => (
                    <img
                      alt={`${a.title} 途中拍摄`}
                      src={p.url}
                      style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 'var(--r-card)', background: 'var(--surface-sunken)' }}
                    />
                  ))}
                </div>
              ) : (
                <RouteSketch route={routeOf(a.nodes)} height={150} frame />
              )}
              {s.photos.length === 0 ? (
                <p className="u-label" style={{ margin: 0 }}>
                  这条线你没拍照。下次可以留两张，存根会更好看。
                </p>
              ) : null}
            </section>

            {mine ? (
              <section className="u-section" style={{ width: '100%' }}>
                <h2 className="u-heading">你在疾风榜 · {a.title}</h2>
                <PaperCard flat className="u-col" style={{ padding: 14, gap: 6 }}>
                  <span className="u-mono" style={{ fontWeight: 700 }}>
                    第 {mine.rank} 名 · {mine.score} 分
                  </span>
                  <span className="u-label">
                    {above
                      ? `离上一名（${above.team_name}）差 ${above.score - mine.score} 分，按提示使用数与用时估。`
                      : '你在这条活动上是第一名。'}
                  </span>
                </PaperCard>
              </section>
            ) : null}

            <section className="u-section" style={{ width: '100%' }}>
              <h2 className="u-heading">评分</h2>
              {s.rating || rating ? (
                <p className="u-label" style={{ margin: 0 }}>
                  已给 {s.rating ?? rating} 星。评分一次性提交，不能改。
                </p>
              ) : (
                <>
                  <StarRater
                    onRate={(stars) => {
                      setRating(stars)
                      void api.rate(sid, stars)
                    }}
                  />
                  <p className="u-label" style={{ margin: 0 }}>
                    点一下就行，提交后不可修改。
                  </p>
                </>
              )}
            </section>

            <section className="u-section" style={{ width: '100%', paddingBottom: 20 }}>
              <h2 className="u-heading">你的探险需要补给？</h2>
              <p className="u-label" style={{ margin: 0 }}>
                这条线沿途的门票、餐饮与返程班次都在后勤页里。
              </p>
              <Link to={`/a/${a.id}/services`} className="u-btn u-btn--secondary u-btn--block" style={{ textDecoration: 'none' }}>
                <Sneaker size={20} weight="bold" />
                沿线补给与返程
              </Link>
            </section>
          </>
        ) : null}
      </div>

      <ActionBar note={shareNote}>
        <Button variant="secondary" onClick={() => void share()}>
          {typeof navigator.share === 'function' ? <ShareNetwork size={20} weight="bold" /> : <Copy size={20} weight="bold" />}
          分享存根
        </Button>
        <Button onClick={() => nav('/me')}>封存进档案</Button>
      </ActionBar>
    </Screen>
  )
}
