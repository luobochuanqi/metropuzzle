import { SealCheck, Sparkle } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { AdventureCard } from '../api/types'
import { AdventureCardView } from '../components/AdventureCardView'
import { Button, EmptyState, ErrorState, OfflineBanner, PaperCard, Screen, Skeleton, TopBar } from '../components/ui'
import { lastSession } from '../lib/local'
import { useAsync } from '../lib/useAsync'

type Slice = 'tonight' | 'weekend' | 'week'
const SLICES: { key: Slice; label: string; hint: string }[] = [
  { key: 'tonight', label: '今夜', hint: '按能今晚走完排' },
  { key: 'weekend', label: '本周末', hint: '按半日以上排' },
  { key: 'week', label: '本周内', hint: '按上新顺序' },
]

/** 主货架永远是 4 条：把分区摊平，官方席位优先 */
function pickShelf(sections: { items: AdventureCard[] }[], featured: AdventureCard[]): AdventureCard[] {
  if (featured.length) return featured
  const seen = new Set<string>()
  const out: AdventureCard[] = []
  for (const s of sections) for (const a of s.items) if (!seen.has(a.id)) { seen.add(a.id); out.push(a) }
  return out.slice(0, 4)
}

export function Component() {
  const shelf = useAsync(() => api.shelf(), [])
  const ranks = useAsync(() => api.rankings('popular'), [])
  const [slice, setSlice] = useState<Slice>('tonight')
  const featuredIds = useMemo(() => new Set(shelf.data?.featured.map((a) => a.id) ?? []), [shelf.data])
  const last = lastSession.get()
  const { data } = shelf

  const all = useMemo(
    () => (data ? (data.featured.length ? data.featured : data.sections.flatMap((s) => s.items)) : []),
    [data],
  )
  const city = useMemo(() => {
    const count: Record<string, number> = {}
    for (const a of all) count[a.city] = (count[a.city] ?? 0) + 1
    return Object.keys(count).sort((a, b) => count[b] - count[a])[0]
  }, [all])

  // 时间分片只重排本地数据，不重新请求（screens S1 关键交互）
  const cards = useMemo(() => {
    const list = pickShelf(data?.sections ?? [], data?.featured ?? [])
    if (slice === 'tonight') return [...list].sort((a, b) => a.duration_hours - b.duration_hours)
    if (slice === 'weekend') return [...list].sort((a, b) => b.duration_hours - a.duration_hours)
    return list
  }, [data, slice])

  return (
    <Screen>
      <TopBar
        noBack
        title={undefined}
        right={
          <Link to="/me" className="u-micro" style={{ textDecoration: 'none' }}>
            我的档案
          </Link>
        }
      />
      <OfflineBanner />
      <div className="u-page u-page--tab">
        <div style={{ marginTop: 18 }}>
          <h1 className="u-h1">
            探险社区{city ? ` · ${city}` : ''}
          </h1>
          <p className="u-label" style={{ margin: '6px 0 0' }}>
            几条已备好的探险，选一条就走。
          </p>
        </div>

        <div className="u-wrap" style={{ marginTop: 16 }} role="group" aria-label="按时间筛选">
          {SLICES.map((s) => (
            <button key={s.key} className="u-chip" aria-pressed={slice === s.key} onClick={() => setSlice(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="u-micro" style={{ margin: '8px 0 0' }}>
          {SLICES.find((s) => s.key === slice)?.hint}
        </p>

        {last ? (
          <PaperCard torn className="u-spread" style={{ padding: '12px 14px', marginTop: 16 }}>
            <div className="u-col" style={{ gap: 2 }}>
              <span className="u-label">有一场没走完</span>
              <span style={{ fontWeight: 700 }}>{last.title}</span>
            </div>
            <Link to={`/play/${last.sid}`} style={{ textDecoration: 'none' }}>
              <Button variant="secondary" className="u-btn--sm">
                继续
              </Button>
            </Link>
          </PaperCard>
        ) : null}

        <div className="u-col" style={{ gap: 16, marginTop: 20 }}>
          {shelf.slow && !data && !shelf.error ? <Skeleton count={4} height={220} /> : null}
          {shelf.error ? <ErrorState message={shelf.error} hint="已生成的探险都在服务端，不会丢。" onRetry={shelf.reload} /> : null}
          {!shelf.error && data && cards.length === 0 ? (
            <EmptyState
              title={city ? `${city}的活动正在准备` : '还没有可走的探险'}
              hint="要不要现在就让 Agent 做一条？大约 15 秒。"
              action={
                <Link to="/contract" style={{ textDecoration: 'none' }}>
                  <Button>
                    <Sparkle size={20} weight="bold" />
                    生成我的探险
                  </Button>
                </Link>
              }
            />
          ) : null}
          {cards.map((c) => (
            <AdventureCardView
              key={c.id}
              card={c}
              featured={featuredIds.has(c.id)}
              resume={last && last.adventure_id === c.id ? { sid: last.sid, label: '继续这场探险' } : undefined}
            />
          ))}
        </div>

        {/* 其余分区：用户滚动才看到，首屏仍只有 3 个区块 */}
        {data?.sections
          .filter((s) => !s.items.every((a) => featuredIds.has(a.id)))
          .map((s) => (
            <section className="u-section" key={s.key}>
              <div className="u-section-head">
                <h2 className="u-heading">{s.title}</h2>
                {s.subtitle ? <span className="u-label">{s.subtitle}</span> : null}
              </div>
              <PaperCard flat className="u-list" style={{ padding: '0 14px' }}>
                {s.items.slice(0, 6).map((a) => (
                  <Link key={a.id} to={`/a/${a.id}`} className="u-listitem" style={{ background: 'none', padding: '12px 0' }}>
                    <span className="u-col" style={{ flex: 1, gap: 2 }}>
                      <span style={{ fontWeight: 700 }}>{a.title}</span>
                      <span className="u-label">{a.theme} · {a.duration_hours}h · {a.team_size}</span>
                    </span>
                    <span className="u-mono u-label">{a.distance_km} km</span>
                  </Link>
                ))}
              </PaperCard>
            </section>
          ))}

        <section className="u-section">
          <div className="u-section-head">
            <h2 className="u-heading">人气榜</h2>
            <Link to="/ranks" className="u-label" style={{ textDecoration: 'underline' }}>
              看全部
            </Link>
          </div>
          {ranks.error ? (
            <p className="u-label" style={{ margin: 0 }}>
              榜单没加载出来，不影响上面的活动。
            </p>
          ) : (
            <PaperCard flat className="u-list" style={{ padding: '0 14px' }}>
              {(ranks.data?.entries ?? []).slice(0, 3).map((e) => (
                <Link key={e.adventure.id} to={`/a/${e.adventure.id}`} className="u-listitem" style={{ background: 'none', padding: '10px 0' }}>
                  <span className="u-mono u-label" style={{ width: 18 }}>{e.rank}</span>
                  <span style={{ flex: 1 }}>{e.adventure.title}</span>
                  <span className="u-mono u-label">{e.label}</span>
                </Link>
              ))}
              {!ranks.slow && ranks.data?.entries.length === 0 ? (
                <p className="u-label" style={{ padding: '10px 0', margin: 0 }}>
                  这个周期还没有完赛记录。先走的会出现在这里。
                </p>
              ) : null}
              {ranks.slow && !ranks.data && !ranks.error ? <div className="u-sk__bar" style={{ margin: '14px 0', width: '60%' }} /> : null}
            </PaperCard>
          )}
        </section>
        {/* tab 屏不使用吸底行动条（screens §0.2），生成入口做成内容区里的一张卡 */}
        <PaperCard flat className="u-col" style={{ margin: '20px 0 28px', padding: 16, gap: 10 }}>
          <span className="u-label">没有想走的？让 Agent 现做一条。</span>
          <Link to="/contract" style={{ textDecoration: 'none' }}>
            <Button variant="secondary" block>
              <SealCheck size={20} weight="bold" />
              生成我的探险
            </Button>
          </Link>
        </PaperCard>
      </div>
    </Screen>
  )
}
