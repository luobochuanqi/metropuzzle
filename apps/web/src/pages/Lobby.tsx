import { ArrowRight, Copy, ShareNetwork, UsersThree } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, sessionTokens } from '../api/client'
import { Button, EmptyState, ErrorState, Img, NavBar, OfflineBanner, Page, Section, Skeleton, Tag, toast } from '../components/ui'
import { ago } from '../lib/labels'
import { lastSession } from '../lib/local'
import { shareLink } from '../lib/share'
import { useAsync } from '../lib/useAsync'
import './shell.css'

const STEPS = [
  { t: '开局后复制邀请链接', d: '发到群里或私聊给要一起走的人' },
  { t: '队友打开即加入', d: '同一张地图，点位与进度实时同步' },
  { t: '开局前确认名单', d: '队伍成立后不能换人，成绩按队计' },
]

export function Component() {
  const lobby = useAsync(() => api.lobby(), [])
  const [last] = useState(lastSession.get)
  // 令牌就是邀请凭据：队友用同一条链接、同一 token 进入会话（api.joinSession）
  const invite = last ? `${location.origin}/join/${last.sid}?t=${encodeURIComponent(sessionTokens.get(last.sid) ?? '')}` : ''

  return (
    <Page>
      <NavBar title="组队大厅" />
      <OfflineBanner text="大厅里显示的是上次加载的队伍。" />

      <Section title="我的队伍">
        {last ? (
          <div className="lb-mine">
            <span className="lb-mine__label">
              <UsersThree size={14} weight="fill" /> 进行中
            </span>
            <b className="lb-mine__title">{last.title}</b>
            <small>开局于 {ago(last.at)} · 邀请的队友会直接进入同一场</small>
            <div className="lb-mine__link">
              <input readOnly value={invite} onFocus={(e) => e.currentTarget.select()} aria-label="邀请链接" />
              <button
                type="button"
                onClick={() =>
                  navigator.clipboard.writeText(invite).then(
                    () => toast('邀请链接已复制'),
                    () => toast('复制失败，长按输入框手动复制'),
                  )
                }
              >
                <Copy size={14} weight="bold" />
                复制
              </button>
            </div>
            <div className="lb-mine__acts">
              <Button variant="secondary" size="m" onClick={() => void shareLink(`一起来玩「${last.title}」`, invite)}>
                <ShareNetwork size={16} weight="bold" />
                邀请队友
              </Button>
              <Link to={`/play/${last.sid}`} style={{ textDecoration: 'none', flex: 1, display: 'flex' }}>
                <Button size="m" block>
                  回到这场探险
                  <ArrowRight size={16} weight="bold" />
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="k-card">
            <EmptyState
              title="还没有队伍"
              hint="先开一局探险，邀请链接会自动生成。"
              action={
                <Link to="/create" style={{ textDecoration: 'none' }}>
                  <Button size="m">创建探险</Button>
                </Link>
              }
            />
          </div>
        )}
      </Section>

      <Section title="正在进行的队伍" sub="24 小时内开局">
        {lobby.pending && !lobby.data ? <Skeleton count={3} height={92} /> : null}
        {lobby.error ? <ErrorState message={lobby.error} hint="大厅不可用不影响你自己开局。" onRetry={lobby.reload} /> : null}
        {lobby.data && lobby.data.length === 0 ? (
          <div className="k-card">
            <EmptyState
              title="现在没有进行中的队伍"
              hint="你可以做第一个，开局后会出现在这里。"
              action={
                <Link to="/" style={{ textDecoration: 'none' }}>
                  <Button size="m">去首页看看</Button>
                </Link>
              }
            />
          </div>
        ) : null}
        <div className="lb-list">
          {(lobby.data ?? []).map((a) => {
            const pct = Math.round(a.progress * 100)
            return (
              <Link key={a.session_id} to={`/a/${a.adventure.id}`} className="lb-item">
                <Img src={a.adventure.cover} w={72} h={72} radius={8} />
                <span className="lb-item__main">
                  <span className="k-spread">
                    <b className="k-ellipsis">{a.team_name}</b>
                    <small className="k-muted">{ago(a.started_at)}</small>
                  </span>
                  <span className="lb-item__adv k-ellipsis">
                    <Tag tone="brand">{a.team_size} 人</Tag> {a.adventure.title}
                  </span>
                  <span className="lb-item__prog">
                    <i>
                      <em style={{ width: `${pct}%` }} />
                    </i>
                    <small className="k-num">{pct}%</small>
                  </span>
                </span>
              </Link>
            )
          })}
        </div>
      </Section>

      <Section title="怎么组队">
        <ol className="lb-steps k-card">
          {STEPS.map((s, i) => (
            <li key={s.t}>
              <b className="k-num">{i + 1}</b>
              <span>
                {s.t}
                <small>{s.d}</small>
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </Page>
  )
}
