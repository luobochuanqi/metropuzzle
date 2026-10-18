import {
  Barbell, CalendarBlank, CaretRight, Clock, Gauge, GameController, Heart, MapPin, Path, PresentationChart, SealCheck, ShareNetwork, Timer, UserCircle,
  UsersThree,
} from '@phosphor-icons/react'
import { useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, ApiError } from '../../api/client'
import type { CityEvent, Enrollment } from '../../api/types'
import { Avatar, BottomBar, Button, Cell, ErrorState, Img, NavBar, Page, Sheet, Skeleton, Stepper, Tabs, Tag, toast } from '../../components/ui'
import { CityMap, type MapLine, type MapMarker } from '../../map/CityMap'
import { eventTime, wan } from '../../lib/labels'
import { enrollments } from '../../lib/local'
import { shareLink } from '../../lib/share'
import { useAsync } from '../../lib/useAsync'
import { useScrollTop } from '../TabLayout'
import { KIND, statusOf, TicketCode } from './shared'

type Pane = 'route' | 'detail' | 'attrs'
const PANES: { key: Pane; label: string }[] = [
  { key: 'route', label: '地点路线' },
  { key: 'detail', label: '活动详情' },
  { key: 'attrs', label: '属性数据' },
]
/** 报名者头像：契约不下发报名名单，只用昵称首字做头像堆叠 */
const CROWD = ['鹿', '柚', '阿', '木', '橙']
const PHONE = /^1[3-9]\d{9}$/

export function Component() {
  const { id = '' } = useParams()
  const res = useAsync(() => api.event(id), [id])
  useScrollTop(id)
  if (res.data) return <Detail key={id} initial={res.data} />
  return (
    <Page>
      <NavBar title="活动详情" />
      {res.error ? (
        <ErrorState message={res.error} hint="活动可能已下架。" onRetry={res.reload} />
      ) : (
        <>
          <div className="k-sk" style={{ height: 260, borderRadius: 0 }} />
          <div style={{ padding: 16 }}>
            <Skeleton count={3} height={72} />
          </div>
        </>
      )}
    </Page>
  )
}

function Detail({ initial }: { initial: CityEvent }) {
  const [e, setE] = useState(initial)
  const [pane, setPane] = useState<Pane>('route')
  const [saved, setSaved] = useState(false)
  const [form, setForm] = useState(false)
  const [ticket, setTicket] = useState<Enrollment | undefined>()
  const [mine, setMine] = useState(() => enrollments.get().find((x) => x.event_id === initial.id))
  const anchor = useRef<HTMLDivElement>(null)
  const st = statusOf(e)
  const left = Math.max(0, e.quota - e.enrolled)
  const pct = Math.min(100, Math.round((e.enrolled / Math.max(1, e.quota)) * 100))
  const closed = new Date(e.signup_deadline).getTime() < Date.now()
  const end = new Date(e.end_at)

  const switchPane = (p: Pane) => {
    setPane(p)
    // 吸顶状态下切换，让新内容从 Tab 下方开始而不是停在半截
    const el = anchor.current
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - 44
    if (window.scrollY > top) window.scrollTo({ top })
  }

  const cta =
    mine ? (
      <Button variant="warm" onClick={() => setTicket(mine)}>
        查看核销码
      </Button>
    ) : st?.text === '已结束' ? (
      <Button variant="warm" disabled>
        活动已结束
      </Button>
    ) : st?.text === '已满员' ? (
      <Button variant="warm" disabled>
        名额已满
      </Button>
    ) : closed ? (
      <Button variant="warm" disabled>
        报名已截止
      </Button>
    ) : (
      <Button variant="warm" onClick={() => setForm(true)}>
        {e.price ? `¥${e.price} 立即报名` : '免费报名'}
      </Button>
    )

  return (
    <Page bar>
      <NavBar
        clear
        title={e.title}
        right={
          <button type="button" className="k-nav__btn" aria-label="分享" onClick={() => void shareLink(e.title)}>
            <ShareNetwork size={20} />
          </button>
        }
      />
      <Img src={e.cover} w={390} h={300} className="ev-hero">
        <span className="ev-hero__tags">
          {e.official ? (
            <Tag tone="gold" solid>
              官方活动
            </Tag>
          ) : null}
          {st ? (
            <Tag tone={st.tone === 'gray' ? 'dark' : st.tone} solid>
              {st.text}
            </Tag>
          ) : null}
        </span>
      </Img>

      <section className="ev-info">
        <h1 className="ev-info__title">{e.title}</h1>
        <div className="ev-info__tags">
          <Tag tone="brand">{KIND[e.kind]}</Tag>
          {e.tags.map((t) => (
            <Tag key={t} tone="gray">
              {t}
            </Tag>
          ))}
        </div>
        <div className="ev-info__price">
          {e.price === 0 ? (
            <b className="ev-free" style={{ fontSize: 24 }}>
              免费
            </b>
          ) : (
            <span className="ev-price">
              <small>¥</small>
              <b className="k-num">{e.price}</b>
              <small>/人</small>
              {e.original_price ? <s>¥{e.original_price}</s> : null}
            </span>
          )}
          <span className="k-muted" style={{ fontSize: 12 }}>
            剩余 {left} 席
          </span>
        </div>
        {e.summary ? <p style={{ marginTop: 8, fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>{e.summary}</p> : null}

        <div className="ev-rows">
          <div>
            <CalendarBlank size={16} />
            <span>
              {eventTime(e.start_at)} - {String(end.getHours()).padStart(2, '0')}:{String(end.getMinutes()).padStart(2, '0')}
              <small>报名截止 {eventTime(e.signup_deadline)}</small>
            </span>
          </div>
          <div>
            <MapPin size={16} />
            <span>
              {e.venue}
              <small>
                {e.city} · {e.region} · 全程约 {e.attrs.distance_km} km
              </small>
            </span>
          </div>
        </div>

        <div className="ev-crowd">
          <span className="ev-crowd__stack">
            {CROWD.slice(0, Math.min(5, e.enrolled)).map((n) => (
              <Avatar key={n} name={n} size={26} />
            ))}
          </span>
          <span className="ev-crowd__text">
            <b className="k-num">{e.enrolled}</b> 人已报名
          </span>
          <span className="ev-prog">
            <span>
              {e.enrolled}/{e.quota}
            </span>
            <i>
              <em style={{ width: `${pct}%` }} />
            </i>
          </span>
        </div>
        {e.adventure_id ? (
          <div className="ev-console">
            <Cell
              icon={<PresentationChart size={22} weight="duotone" />}
              title="组织方控制台"
              desc="报名名单 · 实时看板 · 一键广播"
              to={`/events/${e.id}/console`}
            />
          </div>
        ) : null}
      </section>

      <div ref={anchor} />
      <Tabs items={PANES} value={pane} onChange={switchPane} sticky />
      <div className="ev-pane">
        {pane === 'route' ? <RoutePane e={e} /> : null}
        {pane === 'detail' ? <DetailPane e={e} /> : null}
        {pane === 'attrs' ? <AttrsPane e={e} /> : null}
      </div>

      <BottomBar
        side={
          <>
            <button
              type="button"
              className="ev-act"
              onClick={() => {
                setSaved(!saved)
                toast(saved ? '已取消收藏' : '已收藏，开赛前会提醒你')
              }}
            >
              <Heart size={22} weight={saved ? 'fill' : 'regular'} color={saved ? 'var(--red)' : undefined} />
              <span>{saved ? '已收藏' : '收藏'}</span>
            </button>
            <button type="button" className="ev-act" onClick={() => void shareLink(e.title)}>
              <ShareNetwork size={22} />
              <span>分享</span>
            </button>
          </>
        }
      >
        {cta}
      </BottomBar>

      {form ? (
        <EnrollSheet
          e={e}
          onClose={() => setForm(false)}
          onDone={(en, next) => {
            enrollments.set(en)
            setMine(en)
            setE(next)
            setForm(false)
            setTicket(en)
          }}
        />
      ) : null}
      <Sheet open={!!ticket} onClose={() => setTicket(undefined)} title="我的核销码">
        {ticket ? <TicketCode en={ticket} event={e} /> : null}
      </Sheet>
    </Page>
  )
}

function RoutePane({ e }: { e: CityEvent }) {
  const { markers, lines } = useMemo(() => {
    const markers: MapMarker[] = e.route.map((s, i) => ({ id: `${i}`, lng: s.lng, lat: s.lat, index: i + 1, label: s.name, state: i === 0 ? 'current' : 'done' }))
    const lines: MapLine[] = [{ id: 'route', coords: e.route.map((s) => [s.lng, s.lat]) }]
    return { markers, lines }
  }, [e.route])
  return (
    <>
      <div className="ev-map">
        <CityMap city={e.city} markers={markers} lines={lines} padding={{ top: 50, bottom: 30, left: 40, right: 40 }} />
      </div>
      <ol className="ev-stops">
        {e.route.map((s, i) => (
          <li key={`${s.name}-${i}`}>
            <b className="k-num">{i + 1}</b>
            <span>
              {s.name}
              <small>{s.note ?? (i === 0 ? '集合出发' : i === e.route.length - 1 ? '终点' : '途经站点')}</small>
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}

function DetailPane({ e }: { e: CityEvent }) {
  const o = e.organizer
  return (
    <>
      {e.details.map((d) => (
        <div key={d.title}>
          <h3>{d.title}</h3>
          <p>{d.body}</p>
        </div>
      ))}
      {e.images.length ? (
        <div className="ev-imgs">
          {e.images.map((src) => (
            <Img key={src} src={src} w={358} h={224} />
          ))}
        </div>
      ) : null}
      {e.notices.length ? (
        <>
          <h3>报名须知</h3>
          <ul className="ev-notice">
            {e.notices.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="ev-org">
        <Avatar src={o.avatar} name={o.name} size={44} />
        <div className="ev-org__main">
          <b>
            {o.name}
            {o.verified ? <SealCheck size={14} weight="fill" color="var(--brand)" /> : null}
            {o.verified ? <Tag tone="brand">认证组织</Tag> : null}
          </b>
          {o.desc ? <span className="k-clamp2">{o.desc}</span> : null}
          <span>
            举办 {o.events_count} 场 · 粉丝 {wan(o.followers)}
          </span>
        </div>
        <Button size="s" variant="secondary" onClick={() => toast(`已关注 ${o.name}`)}>
          关注
        </Button>
      </div>
    </>
  )
}

function AttrsPane({ e }: { e: CityEvent }) {
  const a = e.attrs
  const adv = useAsync(() => (e.adventure_id ? api.adventure(e.adventure_id) : Promise.resolve(undefined)), [e.adventure_id])
  const cells = [
    { icon: Path, v: `${a.distance_km} km`, l: '全程距离' },
    { icon: Timer, v: `${a.duration_hours} 小时`, l: '预计时长' },
    { icon: Gauge, v: '★'.repeat(Math.max(1, Math.min(5, a.difficulty))), l: '难度' },
    { icon: UsersThree, v: a.team_size, l: '建议人数' },
    { icon: UserCircle, v: a.age, l: '适合年龄' },
    { icon: Barbell, v: a.intensity, l: '运动强度' },
  ]
  return (
    <>
      <div className="ev-attrs">
        {cells.map((c) => (
          <div key={c.l} className="ev-attr">
            <c.icon size={22} weight="duotone" />
            <b className={c.l === '难度' ? undefined : 'k-num'} style={c.l === '难度' ? { color: 'var(--gold)' } : undefined}>
              {c.v}
            </b>
            <small>{c.l}</small>
          </div>
        ))}
      </div>
      {e.adventure_id ? (
        <Link to={`/a/${e.adventure_id}?event=${e.id}`} className="ev-online">
          <Img src={adv.data?.cover} w={64} h={64} radius={8} />
          <span className="ev-online__main">
            <Tag tone="purple" solid>
              <GameController size={10} weight="fill" /> 线上玩法
            </Tag>
            <b className="k-ellipsis">{adv.data?.title ?? '配套实景解谜路线'}</b>
            <small>报名后可在 App 内同步解谜、打卡计分</small>
          </span>
          <CaretRight size={16} className="k-muted" />
        </Link>
      ) : null}
      <p className="k-muted" style={{ marginTop: 14, fontSize: 12 }}>
        <Clock size={12} /> 数据由组织者提供，仅供参考，以现场为准
      </p>
    </>
  )
}

function EnrollSheet({ e, onClose, onDone }: { e: CityEvent; onClose: () => void; onDone: (en: Enrollment, next: CityEvent) => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [count, setCount] = useState(1)
  const [agree, setAgree] = useState(false)
  const [err, setErr] = useState<{ name?: string; phone?: string; agree?: string }>({})
  const [busy, setBusy] = useState(false)
  const max = Math.max(1, Math.min(5, e.quota - e.enrolled))

  const submit = async () => {
    const x: typeof err = {}
    if (name.trim().length < 2) x.name = '请填写真实姓名（至少 2 个字）'
    if (!PHONE.test(phone)) x.phone = '请填写 11 位手机号'
    if (!agree) x.agree = '请阅读并同意报名须知'
    setErr(x)
    if (x.name || x.phone || x.agree) return
    setBusy(true)
    try {
      const r = await api.enroll(e.id, { name: name.trim(), phone, count })
      onDone(r.enrollment, r.event)
      toast('报名成功，凭核销码现场签到')
    } catch (ex) {
      console.warn('报名失败', ex)
      toast(ex instanceof ApiError && ex.message ? ex.message : '报名没成功，检查网络后重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="填写报名信息"
      footer={
        <div className="k-spread">
          <span className="ev-total">
            合计
            {e.price ? (
              <span className="ev-price">
                <small>¥</small>
                <b className="k-num">{e.price * count}</b>
              </span>
            ) : (
              <b className="ev-free">免费</b>
            )}
          </span>
          <Button variant="warm" busy={busy} onClick={() => void submit()} style={{ minWidth: 150 }}>
            {busy ? '提交中…' : '确认报名'}
          </Button>
        </div>
      }
    >
      <div className="ev-field" data-err={err.name ? '' : undefined}>
        <span>姓名</span>
        <input value={name} autoComplete="name" placeholder="与证件一致，现场核对" onChange={(ev) => setName(ev.target.value)} />
        {err.name ? <span className="ev-field__err">{err.name}</span> : null}
      </div>
      <div className="ev-field" data-err={err.phone ? '' : undefined}>
        <span>手机号</span>
        <input value={phone} inputMode="numeric" autoComplete="tel" maxLength={11} placeholder="用于接收活动通知" onChange={(ev) => setPhone(ev.target.value.replace(/\D/g, ''))} />
        {err.phone ? <span className="ev-field__err">{err.phone}</span> : null}
      </div>
      <div className="ev-field ev-field--row">
        <span>
          报名人数 <small className="k-muted">（每单最多 {max} 人）</small>
        </span>
        <Stepper value={count} min={1} max={max} onChange={setCount} unit="人" />
      </div>
      <label className="ev-agree">
        <input type="checkbox" checked={agree} onChange={(ev) => setAgree(ev.target.checked)} />
        <span>
          我已阅读并同意《活动报名须知》与《安全免责声明》，了解活动需步行约 {e.attrs.distance_km} km
          {err.agree ? <span className="ev-field__err" style={{ display: 'block' }}>{err.agree}</span> : null}
        </span>
      </label>
    </Sheet>
  )
}
