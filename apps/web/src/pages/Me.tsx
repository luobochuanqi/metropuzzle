import {
  CalendarCheck, CaretRight, ChatCircleDots, Medal, NotePencil, PencilSimple, SealPercent, Star, Ticket, Megaphone,
} from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api, sessionTokens } from '../api/client'
import type { CityEvent, Enrollment, Profile } from '../api/types'
import { Timeline } from '../components/Timeline'
import { Avatar, Button, EmptyState, ErrorState, IconGrid, Img, OfflineBanner, Page, Section, Sheet, Skeleton, Stat, Tag, toast } from '../components/ui'
import { CityMap, type MapLine } from '../map/CityMap'
import { eventTime, wan } from '../lib/labels'
import { enrollments, myEvents, settings, type Settings } from '../lib/local'
import { useAsync } from '../lib/useAsync'
import { TicketCode } from './events/shared'
import './shell.css'

const TRACK_COLORS = ['#1677FF', '#FF6A1A', '#12B76A', '#7B61FF', '#F5483B', '#FFA51F']
const SETTING_ROWS: { key: keyof Settings; title: string; desc: string; invert?: boolean }[] = [
  { key: 'stronglight', title: '强光模式', desc: '户外阳光下改用描边与深色文字，更好读' },
  { key: 'skipUnfold', title: '跳过地图展开动画', desc: '签约后直接进入游玩地图' },
  { key: 'watermarkGps', title: '照片水印带坐标', desc: '打卡照片右下角印上经纬度' },
]

type Badge = Profile['badges'][number]

export function Component() {
  const me = useAsync(() => api.me(), [])
  const [set, setSet] = useState(settings.get)
  const [badge, setBadge] = useState<Badge>()
  const [showAll, setShowAll] = useState(false)
  const [list, setList] = useState<'events' | 'posts'>()
  const [ticket, setTicket] = useState<{ en: Enrollment; e?: CityEvent }>()
  const [enrolls] = useState(enrollments.get)
  const tickets = useAsync(
    () => Promise.all(enrolls.map((en) => api.event(en.event_id).then((e) => ({ en, e }), () => ({ en, e: undefined as CityEvent | undefined })))),
    [enrolls],
  )

  const u = me.data?.user
  const t = me.data?.totals
  const timeline = me.data?.timeline ?? []

  return (
    <Page tab>
      <OfflineBanner text="档案来自本机记录，离线也能看。" />
      <header className="me-head">
        <div className="me-head__row">
          <Avatar src={u?.avatar} name={u?.name ?? '探'} size={64} />
          <div className="me-head__main">
            <b className="me-head__name">{u?.name ?? '城市漫游家'}</b>
            <span className="me-head__tags">
              <Tag tone="gold" solid>
                Lv.{u?.level ?? 1}
              </Tag>
              {u?.title ? <Tag tone="glass">{u.title}</Tag> : null}
              {u?.city ? <Tag tone="glass">{u.city}</Tag> : null}
            </span>
          </div>
          <button type="button" className="me-edit" onClick={() => toast('演示环境暂未开放资料编辑')}>
            <PencilSimple size={12} weight="bold" />
            编辑资料
          </button>
        </div>
        <p className="me-bio">{u?.bio || '走过的街道都会留在这里。'}</p>
        <div className="me-social">
          <span>
            <b className="k-num">{wan(u?.following ?? 0)}</b>关注
          </span>
          <span>
            <b className="k-num">{wan(u?.followers ?? 0)}</b>粉丝
          </span>
          <span>
            <b className="k-num">{wan(u?.likes ?? 0)}</b>获赞
          </span>
        </div>
      </header>

      <div className="me-data k-card">
        <Stat value={t?.adventures ?? '-'} label="场次" />
        <Stat value={t?.finished ?? '-'} label="完赛" />
        <Stat value={t ? t.km.toFixed(1) : '-'} unit="km" label="里程" />
        <Stat value={t ? t.hours.toFixed(1) : '-'} unit="h" label="时长" />
        <Stat value={t?.points ?? '-'} label="积分" />
      </div>

      <div className="me-tools k-card">
        <IconGrid
          cols={3}
          items={[
            {
              icon: <Ticket size={22} weight="fill" />,
              label: '我的报名',
              badge: enrolls.length ? String(enrolls.length) : undefined,
              onClick: () => document.getElementById('me-enroll')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
            },
            { icon: <Megaphone size={22} weight="fill" />, label: '我发布的活动', color: 'var(--grad-warm)', onClick: () => setList('events') },
            { icon: <NotePencil size={22} weight="fill" />, label: '我的笔记', color: 'linear-gradient(135deg,#FF7AA8,#F5483B)', onClick: () => setList('posts') },
            { icon: <Star size={22} weight="fill" />, label: '收藏', color: 'var(--grad-gold)', onClick: () => toast('演示环境暂未开放收藏夹') },
            { icon: <SealPercent size={22} weight="fill" />, label: '优惠券', color: 'linear-gradient(135deg,#FF8A3D,#FF5A4E)', badge: '3张', onClick: () => toast('演示环境暂未开放优惠券') },
            { icon: <ChatCircleDots size={22} weight="fill" />, label: '客服', color: 'linear-gradient(135deg,#34D399,#12B76A)', onClick: () => toast('演示环境暂未开放在线客服') },
          ]}
        />
      </div>

      {me.error ? <ErrorState message={me.error} hint="档案存在本机，网络恢复后重试即可。" onRetry={me.reload} /> : null}

      <Section title="徽章墙" sub={me.data ? `已获得 ${me.data.badges.filter((b) => b.earned).length}/${me.data.badges.length}` : undefined}>
        {me.pending && !me.data ? (
          <Skeleton count={1} height={96} />
        ) : (
          <div className="me-badges k-card">
            {(me.data?.badges ?? []).map((b) => (
              <button key={b.key} type="button" className="me-badge" data-on={b.earned || undefined} onClick={() => setBadge(b)}>
                <span className="me-badge__icon">
                  <Medal size={24} weight={b.earned ? 'fill' : 'duotone'} />
                </span>
                <span className="k-ellipsis">{b.title}</span>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="足迹地图" sub={t?.cities.length ? t.cities.join(' · ') : undefined}>
        {me.data ? <Footprints tracks={me.data.footprints} /> : <div className="k-sk" style={{ height: 200 }} />}
      </Section>

      <Section title="最近探险">
        {me.pending && !me.data ? <Skeleton count={2} height={210} /> : null}
        {me.data && timeline.length === 0 ? (
          <EmptyState
            title="还没有探险记录"
            hint="开局后会自动记在这里。"
            action={
              <Link to="/create" style={{ textDecoration: 'none' }}>
                <Button size="m">创建探险</Button>
              </Link>
            }
          />
        ) : null}
        <Timeline items={showAll ? timeline : timeline.slice(0, 3)} />
        {timeline.length > 3 ? (
          <button type="button" className="me-more" onClick={() => setShowAll(!showAll)}>
            {showAll ? '收起' : `查看全部 ${timeline.length} 场`}
            <CaretRight size={12} style={{ transform: showAll ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
          </button>
        ) : null}
      </Section>

      <Section title="我的报名">
        <div id="me-enroll" />
        {enrolls.length === 0 ? (
          <div className="k-card">
            <EmptyState
              mark={<CalendarCheck size={36} weight="duotone" />}
              title="还没有报名活动"
              hint="同城的定向赛、Citywalk 都在活动频道。"
              action={
                <Link to="/events" style={{ textDecoration: 'none' }}>
                  <Button size="m" variant="warm">
                    去看看活动
                  </Button>
                </Link>
              }
            />
          </div>
        ) : tickets.pending && !tickets.data ? (
          <Skeleton count={enrolls.length} height={84} />
        ) : (
          <div className="me-list k-card">
            {(tickets.data ?? []).map(({ en, e }) => (
              <button key={en.id} type="button" className="me-ticket" onClick={() => setTicket({ en, e })}>
                <Img src={e?.cover} w={60} h={60} radius={8} />
                <span className="me-ticket__main">
                  <b className="k-ellipsis">{e?.title ?? '活动已下架'}</b>
                  <small>{e ? `${eventTime(e.start_at)} · ${e.venue}` : `报名于 ${eventTime(en.at)}`}</small>
                  <small>
                    {en.count} 人 · 核销码 <b className="k-num">{en.code}</b>
                  </small>
                </span>
                <Tag tone="orange">出示码</Tag>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="设置">
        <div className="me-list k-card">
          {SETTING_ROWS.map((r) => (
            <label key={r.key} className="k-cell">
              <span className="k-cell__main">
                <span className="k-cell__title">{r.title}</span>
                <span className="k-cell__desc">{r.desc}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="me-switch"
                checked={set[r.key]}
                onChange={(e) => setSet(settings.set({ [r.key]: e.target.checked }))}
              />
            </label>
          ))}
        </div>
        <p className="me-foot">
          无需注册：探险记录保存在本机浏览器，清除浏览器数据后无法找回
          <br />
          本机 {Object.keys(sessionTokens.all()).length} 场会话
        </p>
      </Section>

      <Sheet open={!!badge} onClose={() => setBadge(undefined)} title="徽章详情">
        {badge ? (
          <div className="me-badge-detail" data-on={badge.earned || undefined}>
            <span className="me-badge__icon">
              <Medal size={48} weight={badge.earned ? 'fill' : 'duotone'} />
            </span>
            <b>{badge.title}</b>
            <p>{badge.desc}</p>
            <Tag tone={badge.earned ? 'gold' : 'gray'} solid={badge.earned}>
              {badge.earned ? '已获得' : '未获得'}
            </Tag>
          </div>
        ) : null}
      </Sheet>
      <Sheet open={!!ticket} onClose={() => setTicket(undefined)} title="我的核销码">
        {ticket ? <TicketCode en={ticket.en} event={ticket.e} /> : null}
      </Sheet>
      {list ? <MineSheet kind={list} onClose={() => setList(undefined)} /> : null}
    </Page>
  )
}

/** 足迹按城市分图：两座城相距近百公里，画在一张图里每条线都只剩一个点 */
function Footprints({ tracks }: { tracks: [number, number][][] }) {
  // ponytail: 以 121°E 粗分沪苏两城，再加城市时需要服务端给出每条足迹的城市
  const byCity = useMemo(() => {
    const out: Record<string, [number, number][][]> = {}
    for (const f of tracks) if (f.length >= 2) (out[f[0][0] < 121 ? '苏州' : '上海'] ??= []).push(f)
    return out
  }, [tracks])
  const cities = Object.keys(byCity)
  const [city, setCity] = useState(cities[0])
  const cur = byCity[city] ? city : cities[0]
  const lines = useMemo<MapLine[]>(() => (byCity[cur] ?? []).map((coords, i) => ({ id: `f${i}`, coords, color: TRACK_COLORS[i % TRACK_COLORS.length], width: 4 })), [byCity, cur])

  if (!cur)
    return (
      <div className="k-card">
        <EmptyState
          title="还没有足迹"
          hint="完赛后走过的路线会画在这张地图上。"
          action={
            <Link to="/create" style={{ textDecoration: 'none' }}>
              <Button size="m">开始第一场</Button>
            </Link>
          }
        />
      </div>
    )
  return (
    <div className="me-map k-card">
      <CityMap city={cur} lines={lines} interactive={false} padding={{ top: 30, bottom: 30, left: 30, right: 30 }} />
      {cities.length > 1 ? (
        <div className="me-map__cities">
          {cities.map((c) => (
            <button key={c} type="button" data-on={c === cur || undefined} onClick={() => setCity(c)}>
              {c} · {byCity[c].length}
            </button>
          ))}
        </div>
      ) : null}
      <span className="me-map__count">{byCity[cur].length} 条路线</span>
    </div>
  )
}

/** 我发布的活动 / 我的笔记：无账号体系，按本机记录反查 */
function MineSheet({ kind, onClose }: { kind: 'events' | 'posts'; onClose: () => void }) {
  const data = useAsync<{ id: string; to: string; img?: string; title: string; sub: string }[]>(
    () =>
      kind === 'events'
        ? Promise.all(myEvents.get().map((id) => api.event(id).catch(() => undefined))).then((es) =>
            es.filter((e) => !!e).map((e) => ({ id: e.id, to: `/events/${e.id}/console`, img: e.cover, title: e.title, sub: `${eventTime(e.start_at)} · 已报 ${e.enrolled}/${e.quota} · 进入控制台` })),
          )
        : api.posts('latest').then((ps) => {
            const mine = sessionTokens.all()
            return ps
              .filter((p) => p.session_id && mine[p.session_id])
              .map((p) => ({ id: p.id, to: `/post/${p.id}`, img: p.images[0] ?? p.adventure.cover, title: p.title, sub: `${wan(p.likes)} 赞 · ${wan(p.remixes)} 人复刻` }))
          }),
    [kind],
  )
  return (
    <Sheet open onClose={onClose} title={kind === 'events' ? '我发布的活动' : '我的笔记'}>
      {data.pending && !data.data ? <Skeleton count={2} height={64} /> : null}
      {data.error ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.data && data.data.length === 0 ? (
        <EmptyState
          title={kind === 'events' ? '还没有发布过活动' : '还没有发布过笔记'}
          hint={kind === 'events' ? '组织一场同城定向赛，邀请玩家报名。' : '完赛后把路线与照片分享到社区。'}
          action={
            <Link to={kind === 'events' ? '/events/new' : '/post/new'} style={{ textDecoration: 'none' }} onClick={onClose}>
              <Button size="m">{kind === 'events' ? '发布活动' : '发布笔记'}</Button>
            </Link>
          }
        />
      ) : null}
      <div className="me-list">
        {(data.data ?? []).map((r) => (
          <Link key={r.id} to={r.to} className="me-ticket" onClick={onClose}>
            <Img src={r.img} w={60} h={60} radius={8} />
            <span className="me-ticket__main">
              <b className="k-ellipsis">{r.title}</b>
              <small>{r.sub}</small>
            </span>
            <CaretRight size={14} className="k-muted" />
          </Link>
        ))}
      </div>
    </Sheet>
  )
}
