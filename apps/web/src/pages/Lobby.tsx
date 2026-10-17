import { UsersThree } from '@phosphor-icons/react'
import { Link } from 'react-router'
import { api, sessionTokens } from '../api/client'
import { Button, EmptyState, ErrorState, OfflineBanner, PaperCard, Screen, Skeleton, TopBar } from '../components/ui'
import { ago } from '../lib/labels'
import { lastSession } from '../lib/local'
import { useAsync } from '../lib/useAsync'

export function Component() {
  const lobby = useAsync(() => api.lobby(), [])
  const last = lastSession.get()

  return (
    <Screen>
      <TopBar noBack title="探险大厅" right={<UsersThree size={20} weight="bold" />} />
      <OfflineBanner text="大厅里显示的是上次加载的队伍。" />
      <div className="u-page u-page--tab">
        <section className="u-section" style={{ marginTop: 16 }}>
          <h2 className="u-heading">我的队伍</h2>
          {last ? (
            <PaperCard torn className="u-col" style={{ padding: 16, gap: 12 }}>
              <div className="u-col" style={{ gap: 4 }}>
                <span style={{ fontWeight: 700 }}>{last.title}</span>
                <span className="u-label">开局于 {ago(last.at)} · 同步进行中</span>
              </div>
              <div className="u-row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <Link to={`/play/${last.sid}`} style={{ textDecoration: 'none', flex: 1 }}>
                  <Button block variant="secondary">
                    回到这场探险
                  </Button>
                </Link>
              </div>
              <p className="u-label" style={{ margin: 0 }}>
                队友凭邀请链接加入：把下面这条链接发给他，他打开就在同一场里。
              </p>
              <div className="u-row" style={{ gap: 10 }}>
                <input className="u-input u-mono" readOnly value={inviteUrl(last.sid)} onFocus={(e) => e.currentTarget.select()} />
                <Button
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(inviteUrl(last.sid))
                  }}
                >
                  复制
                </Button>
              </div>
            </PaperCard>
          ) : (
            <EmptyState
              title="还没有队伍"
              hint="先挑一条探险开局，邀请链接会自动生成。"
              action={
                <Link className="u-btn u-btn--primary" to="/" style={{ textDecoration: 'none' }}>
                  选一条探险
                </Link>
              }
            />
          )}
        </section>

        <section className="u-section">
          <div className="u-section-head">
            <h2 className="u-heading">正在进行的队伍</h2>
            <span className="u-label">24 小时内的开封记录</span>
          </div>
          {lobby.slow && !lobby.data && !lobby.error ? <Skeleton count={3} height={92} /> : null}
          {lobby.error ? <ErrorState message={lobby.error} hint="大厅不可用不影响你自己开局。" onRetry={lobby.reload} /> : null}
          {lobby.data && lobby.data.length === 0 ? (
            <EmptyState
              title="现在没有进行中的队伍"
              hint="你可以做第一个。开封后这条记录会出现在这里。"
              action={
                <Link className="u-btn u-btn--primary" to="/" style={{ textDecoration: 'none' }}>
                  去看货架
                </Link>
              }
            />
          ) : null}
          <div className="u-col" style={{ gap: 12 }}>
            {(lobby.data ?? []).map((a) => (
              <PaperCard key={a.session_id} className="u-col" style={{ padding: 14, gap: 8 }}>
                <div className="u-spread">
                  <span className="u-row" style={{ gap: 8 }}>
                    <SealDot />
                    <span style={{ fontWeight: 700 }}>{a.team_name}</span>
                    <span className="u-label">{a.team_size} 人</span>
                  </span>
                  <span className="u-mono u-label">{ago(a.started_at)}</span>
                </div>
                <Link to={`/a/${a.adventure.id}`} className="u-label" style={{ textDecoration: 'none' }}>
                  {a.adventure.title} · {a.adventure.theme}
                </Link>
                <div className="u-row" style={{ gap: 10 }}>
                  <span className="u-label u-mono" style={{ flex: 'none' }}>
                    {Math.round(a.progress * 100)}%
                  </span>
                  <span style={{ flex: 1, height: 3, background: 'var(--surface-sunken)', borderRadius: 2, overflow: 'hidden' }}>
                    <span
                      style={{
                        display: 'block',
                        height: '100%',
                        width: `${Math.round(a.progress * 100)}%`,
                        background: 'var(--thread-color)',
                      }}
                    />
                  </span>
                </div>
                <span className="u-label">
                  计划 {a.adventure.duration_hours}h · {a.adventure.team_size}
                </span>
              </PaperCard>
            ))}
          </div>
        </section>

        <section className="u-section">
          <h2 className="u-heading">怎么组队</h2>
          <ol className="u-col" style={{ gap: 10, margin: 0, paddingLeft: 20 }}>
            <li className="u-label">开封后点「复制邀请链接」，发给要一起走的人。</li>
            <li className="u-label">对方用手机打开，直接进同一场探险，点位和进度同步。</li>
            <li className="u-label">队伍成立后不能换人，开局前确认好名单。</li>
          </ol>
        </section>
      </div>
    </Screen>
  )
}

function inviteUrl(sid: string): string {
  // 令牌就是邀请凭据：队友用同一条链接即凭同一 token 进入会话（api.joinSession）
  return `${location.origin}/join/${sid}?t=${encodeURIComponent(sessionTokens.get(sid) ?? '')}`
}
export function SealDot({ faded }: { faded?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 12,
        height: 12,
        flex: 'none',
        borderRadius: '47% 53% 52% 48% / 51% 46% 54% 49%',
        background: faded ? 'transparent' : 'var(--accent)',
        border: faded ? '1px dashed var(--border-hairline)' : '1px solid var(--accent-pressed)',
        boxShadow: faded ? 'none' : 'inset 0 1px 0 rgb(255 255 255 / .22)',
      }}
    />
  )
}
