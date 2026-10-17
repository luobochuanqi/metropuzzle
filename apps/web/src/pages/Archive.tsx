import { CompassRose } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import { Button, EmptyState, ErrorState, OfflineBanner, PaperCard, RowSkeleton, Screen, Thread, TopBar } from '../components/ui'
import { frameOf } from '../lib/thread'
import { dateShort, dur, integrityOf } from '../lib/labels'
import { settings, type Settings } from '../lib/local'
import { useAsync } from '../lib/useAsync'

export function Component() {
  const archive = useAsync(() => api.archive(), [])
  const [set, setSet] = useState<Settings>(() => settings.get())
  const [openBadge, setOpenBadge] = useState<string>()

  const t = archive.data?.totals
  // 多条足迹画在同一张图上才有「城市足迹」的意义：先按全部点求包围盒，各自投影会重叠成乱麻
  const box = { w: 320, h: 200 }
  const tracks = (archive.data?.footprints ?? []).filter((f) => f.length >= 2)
  const allPoints = tracks.flat()
  const frame = allPoints.length >= 2 ? frameOf(allPoints, box.w, box.h - 20, 16) : undefined
  const paths = frame ? tracks.map((f) => frame.apply(f)) : []

  return (
    <Screen stronglight={set.stronglight}>
      <TopBar noBack title="我的档案" right={<label className="u-micro u-row" style={{ gap: 6 }}>强光<input type="checkbox" checked={set.stronglight} onChange={(e) => setSet(settings.set({ stronglight: e.target.checked }))} /></label>} />
      <OfflineBanner text="档案来自本机记录，离线也能看。" />
      <div className="u-page u-page--tab">
        <div style={{ marginTop: 18 }} className="u-col">
          <h1 className="u-h1">我的探索档案</h1>
          <p className="u-label" style={{ margin: '6px 0 0' }}>
            {t ? `累计 ${t.adventures} 条探险 · ${t.finished} 条完赛 · ${t.km.toFixed(1)} km` : '本机记录，换设备不迁移。'}
          </p>
        </div>

        <div className="u-ledger" style={{ marginTop: 16 }}>
          {[
            { k: '里程', v: t ? `${t.km.toFixed(1)} km` : '-' },
            { k: '用时', v: t ? (t.hours >= 1 ? `${t.hours.toFixed(1)} h` : `${Math.max(1, Math.round(t.hours * 60))} min`) : '-' },
            { k: '积分', v: t ? `${t.points} 分` : '-' },
            { k: '城市', v: t ? `${t.cities.length} 座` : '-' },
          ].map((c) => (
            <div key={c.k}>
              <b>{c.v}</b>
              <span className="u-micro">{c.k}</span>
            </div>
          ))}
        </div>

        <section className="u-section">
          <div className="u-section-head">
            <h2 className="u-heading">我的城市足迹</h2>
            {archive.data?.totals.cities.length ? <span className="u-label">{archive.data.totals.cities.join(' / ')}</span> : null}
          </div>
          <PaperCard flat style={{ position: 'relative', height: box.h, overflow: 'hidden' }}>
            {paths.length === 0 ? (
              <span className="u-hand u-muted" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
                还没有足迹
              </span>
            ) : (
              paths.map((pts, i) => (
                <Thread
                  key={i}
                  pts={pts}
                  size={box}
                  mode="solid"
                  progress={1}
                  nodes
                  // 越旧的探险越淡：仍是一支红，只用明度区分时间
                  color={`color-mix(in srgb, var(--thread-color) ${Math.max(30, 100 - i * 18)}%, transparent)`}
                />
              ))
            )}
          </PaperCard>
        </section>

        <section className="u-section">
          <h2 className="u-heading">徽章</h2>
          {archive.data && archive.data.badges.length === 0 ? (
            <p className="u-label" style={{ margin: 0 }}>
              还没有徽章。走完第一条探险就会出现第一枚。
            </p>
          ) : null}
          <div className="u-wrap">
            {(archive.data?.badges ?? []).map((b) => (
              <button
                key={b.key}
                className="u-chip"
                data-on={b.earned}
                onClick={() => setOpenBadge(openBadge === b.key ? undefined : b.key)}
              >
                {b.earned ? b.title : `${b.title}（未得）`}
              </button>
            ))}
          </div>
          {openBadge ? (
            <p className="u-label" style={{ margin: 0 }}>
              {archive.data?.badges.find((b) => b.key === openBadge)?.desc}
            </p>
          ) : null}
        </section>

        <section className="u-section">
          <h2 className="u-heading">探险存根</h2>
          {archive.slow && !archive.data && !archive.error ? <RowSkeleton count={3} /> : null}
          {archive.error ? <ErrorState message={archive.error} hint="档案是本机数据，失败通常是本机存储被清过。" onRetry={archive.reload} retryLabel="重新加载" /> : null}
          {archive.data && archive.data.sessions.length === 0 ? (
            <EmptyState
              title="还没有存根"
              hint="走完一条探险，这里会多一张可以撕下来的存根。"
              action={
                <Link className="u-btn u-btn--primary" to="/" style={{ textDecoration: 'none' }}>
                  选一条探险
                </Link>
              }
            />
          ) : null}
          <PaperCard flat className="u-list" style={{ padding: '0 14px' }}>
            {(archive.data?.sessions ?? []).map(({ session, adventure }) => (
              <Link key={session.id} to={`/play/${session.id}/result`} className="u-listitem" style={{ background: 'none', padding: '12px 0' }}>
                <CompassRose size={20} weight="bold" />
                <span className="u-col" style={{ flex: 1, gap: 2 }}>
                  <span style={{ fontWeight: 700 }}>{adventure.title}</span>
                  <span className="u-label u-mono">
                    {dateShort(session.started_at)} · {dur(session.elapsed_sec)} · 完整度{' '}
                    {integrityOf(Object.values(session.hints_used).reduce((a, b) => a + b, 0), 4)}
                  </span>
                </span>
                <span className="u-mono">{session.score}</span>
              </Link>
            ))}
          </PaperCard>
        </section>

        <section className="u-section" style={{ paddingBottom: 24 }}>
          <h2 className="u-heading">演出与无障碍</h2>
          <label className="u-spread u-listitem" style={{ borderRadius: 4, background: 'var(--surface-raised)' }}>
            <span className="u-label">地图展开演出自动播放</span>
            <input type="checkbox" checked={!set.skipUnfold} onChange={(e) => setSet(settings.set({ skipUnfold: !e.target.checked }))} />
          </label>
          <label className="u-spread u-listitem" style={{ borderRadius: 4, background: 'var(--surface-raised)' }}>
            <span className="u-label">照片水印带坐标</span>
            <input type="checkbox" checked={set.watermarkGps} onChange={(e) => setSet(settings.set({ watermarkGps: e.target.checked }))} />
          </label>
          <p className="u-label" style={{ margin: 0 }}>
            强光模式会关掉纸纹与阴影，在太阳下更好读。
          </p>
        </section>

        <div style={{ paddingBottom: 24 }}>
          <Button variant="ghost" onClick={archive.reload}>刷新档案</Button>
        </div>
      </div>
    </Screen>
  )
}
