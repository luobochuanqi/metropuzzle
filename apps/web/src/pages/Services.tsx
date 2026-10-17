import type { Icon } from '@phosphor-icons/react'
import {
  AirplaneTilt, ArrowClockwise, Bus, Buildings, CalendarDots, Car, CaretDown, ForkKnife, MapPin, Signpost, Ticket, Train,
} from '@phosphor-icons/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api/client'
import type { ServiceItem, ServiceKind, ServiceSection } from '../api/types'
import { Button, EmptyState, ErrorState, Img, NavBar, Page, Sheet, Skeleton, Stars, Tag, toast } from '../components/ui'
import { SERVICE } from '../lib/labels'
import { useAsync } from '../lib/useAsync'
import './services.css'

const ICONS: Record<ServiceKind, Icon> = {
  ticket: Ticket,
  car: Car,
  restaurant: ForkKnife,
  hotel: Buildings,
  train: Train,
  flight: AirplaneTilt,
  bus: Bus,
  calendar: CalendarDots,
  tour: Signpost,
}
const COLORS: Record<ServiceKind, string> = {
  ticket: 'var(--orange)',
  car: '#0EA5E9',
  restaurant: 'var(--red)',
  hotel: 'var(--purple)',
  train: 'var(--brand)',
  flight: '#0EA5E9',
  bus: 'var(--green)',
  calendar: 'var(--gold)',
  tour: 'var(--green)',
}
const CTA: Partial<Record<ServiceKind, string>> = { restaurant: '去订座', hotel: '查房型', tour: '看行程', train: '去购票', flight: '去购票', bus: '去购票' }

// 每类最多给这么多条：超过 5 条就不是推荐是货架
const CAP: Partial<Record<ServiceKind, number>> = { ticket: 3, restaurant: 5, hotel: 5, tour: 3, car: 4 }

/** 让后端能归因：adventure_id / node_id 已在深链里，这里只补来源标记 */
function withUtm(url: string): string {
  try {
    const u = new URL(url, location.origin)
    u.searchParams.set('utm_source', 'metropuzzle')
    return u.toString()
  } catch {
    return url
  }
}

export function Component() {
  const { id = '' } = useParams()
  const bundle = useAsync(() => api.services(id), [id])
  const adv = useAsync(() => api.adventure(id), [id])
  const [handoff, setHandoff] = useState<ServiceItem>()

  // 空分区整块不渲染；取数失败的分区保留，提示稍后再试
  const live = (bundle.data?.sections ?? []).filter((s) => s.status === 'error' || (s.status !== 'empty' && s.items.length > 0))
  const kinds = [...new Set(live.map((s) => s.kind))]

  // 多处「这一站需要门票」必须能区分：锚点节点解析成站点序号与代号（不含地名）
  const anchorLabel = (s: ServiceSection): string | undefined => {
    if (!s.anchor_node_id || !adv.data) return undefined
    const stops = adv.data.nodes.filter((n) => n.kind === 'checkpoint' || n.kind === 'final')
    const i = stops.findIndex((n) => n.id === s.anchor_node_id)
    return i < 0 ? undefined : `第 ${i + 1} 站 · ${stops[i].title}`
  }

  return (
    <Page className="sv">
      <NavBar title="探险后勤" />
      <div className="sv-hero">
        <Img src={adv.data?.cover} w={390} h={150} className="sv-hero__img">
          <div className="sv-hero__cap">
            <Tag tone="glass">携程官方数据</Tag>
            <div className="sv-hero__title k-ellipsis">{adv.data?.title ?? '沿途补给'}</div>
            <div className="sv-hero__sub">门票 · 餐饮 · 住宿 · 交通，按路线真实触发</div>
          </div>
        </Img>
      </div>

      {kinds.length ? (
        <div className="sv-kinds k-card">
          {kinds.map((k) => {
            const I = ICONS[k] ?? Signpost
            return (
              <a key={k} href={`#sv-${k}`} className="sv-kinds__item">
                <i style={{ background: COLORS[k] }}>
                  <I size={20} weight="fill" />
                </i>
                {SERVICE[k]?.label ?? k}
              </a>
            )
          })}
        </div>
      ) : null}

      <div className="sv-list">
        {bundle.slow && !bundle.data && !bundle.error ? (
          <>
            <p className="sv-tip">正在向携程逐项取数，通常要 5 到 7 秒…</p>
            <Skeleton count={3} height={150} />
          </>
        ) : null}
        {bundle.error ? (
          <div className="k-card">
            <ErrorState message={bundle.error} hint="探险主链路不受影响，你可以继续走线，只是暂时看不到推荐。" onRetry={bundle.reload} />
          </div>
        ) : null}
        {bundle.data && live.length === 0 ? (
          <div className="k-card">
            <EmptyState
              title="这条线不需要额外采买"
              hint="没有收费点位，站点之间也都在步行范围内。"
              action={
                <Link to={`/a/${id}`} className="k-btn k-btn--secondary k-btn--m" style={{ textDecoration: 'none' }}>
                  回到路线详情
                </Link>
              }
            />
          </div>
        ) : null}
        {live.map((s, i) => (
          <SectionCard
            key={`${s.kind}-${s.anchor_node_id ?? i}`}
            section={s}
            anchor={anchorLabel(s)}
            first={live.findIndex((x) => x.kind === s.kind) === i}
            onPick={setHandoff}
            onRefresh={bundle.reload}
          />
        ))}
      </div>

      <Sheet
        open={Boolean(handoff)}
        onClose={() => setHandoff(undefined)}
        title="即将前往携程预订"
        footer={
          <div className="k-row" style={{ gap: 10 }}>
            <Button variant="secondary" block onClick={() => setHandoff(undefined)}>留在这里</Button>
            <Button
              variant="warm"
              block
              onClick={() => {
                if (handoff) window.open(withUtm(handoff.url), '_blank', 'noopener')
                setHandoff(undefined)
              }}
            >
              前往携程
            </Button>
          </div>
        }
      >
        {handoff ? (
          <div className="sv-handoff">
            <Img src={handoff.image} w={72} h={72} radius={10} className="sv-handoff__img" />
            <div>
              <b>{handoff.title}</b>
              <p>你的探险进度已保存在本机，下单后回来会停在原位置。</p>
              <button
                type="button"
                className="sv-copy"
                onClick={() =>
                  navigator.clipboard?.writeText(handoff.title).then(
                    () => toast('搜索关键词已复制'),
                    () => toast('复制失败，请手动输入'),
                  )
                }
              >
                只复制搜索关键词
              </button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </Page>
  )
}

function SectionCard({
  section,
  anchor,
  first,
  onPick,
  onRefresh,
}: {
  section: ServiceSection
  anchor?: string
  first: boolean
  onPick: (i: ServiceItem) => void
  onRefresh: () => void
}) {
  // 同类模块第二个起折叠：四处门票同时展开会把页面拉得很长
  const [open, setOpen] = useState(first)
  const I = ICONS[section.kind] ?? Signpost
  const stale = section.status === 'error'
  const items = section.items.slice(0, CAP[section.kind] ?? 5)

  return (
    <section id={first ? `sv-${section.kind}` : undefined} className="sv-sec k-card">
      <button type="button" className="sv-sec__head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i style={{ background: COLORS[section.kind] }}>
          <I size={18} weight="fill" />
        </i>
        <span className="sv-sec__title">
          <b>{section.title}</b>
          {anchor ? <small className="k-ellipsis">{anchor}</small> : null}
        </span>
        <span className="sv-sec__count">{section.items.length} 条</span>
        <CaretDown size={14} style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform var(--dur-2)' }} />
      </button>
      {open ? (
        <>
          {section.narrative ? <p className="sv-sec__narr">{section.narrative}</p> : null}
          {stale ? (
            <div className="sv-stale">
              <span>{items.length ? '携程数据暂时取不到，下面是上一次的结果。' : '携程数据暂时取不到，稍后再试。'}</span>
              <button type="button" onClick={onRefresh}>
                <ArrowClockwise size={13} /> 刷新
              </button>
            </div>
          ) : null}
          {items.map((it) => (
            <div key={it.url + it.title} className="sv-item">
              <Img src={it.image} w={88} h={88} radius={8} className="sv-item__img" />
              <div className="sv-item__main">
                <div className="sv-item__title k-clamp2">{it.title}</div>
                {it.subtitle ? <div className="sv-item__sub k-ellipsis">{it.subtitle}</div> : null}
                <div className="sv-item__meta">
                  {it.rating !== undefined ? <Stars value={it.rating} size={11} /> : null}
                  {it.distance_m !== undefined ? (
                    <span>
                      <MapPin size={11} /> 距路线 {it.distance_m < 1000 ? `${it.distance_m}m` : `${(it.distance_m / 1000).toFixed(1)}km`}
                    </span>
                  ) : null}
                </div>
                {it.tags?.length ? (
                  <div className="sv-item__tags">
                    {it.tags.slice(0, 3).map((t) => (
                      <Tag key={t} tone="orange">{t}</Tag>
                    ))}
                  </div>
                ) : null}
                <div className="sv-item__foot">
                  {/* 价格要么真实要么不显示 */}
                  {it.price !== undefined ? (
                    <span className="sv-price">
                      <small>¥</small>
                      <b className="k-num">{it.price}</b>
                      <small>起</small>
                    </span>
                  ) : (
                    <span className="sv-item__note k-ellipsis">{it.price_note ?? '以携程实时价为准'}</span>
                  )}
                  <Button variant="warm" size="s" onClick={() => onPick(it)}>
                    {CTA[section.kind] ?? '去预订'}
                  </Button>
                </div>
                {it.price !== undefined && it.price_note ? <div className="sv-item__note k-clamp2">{it.price_note}</div> : null}
              </div>
            </div>
          ))}
          {section.items.length > items.length ? <p className="sv-more">共 {section.items.length} 条，其余请在携程页筛选</p> : null}
          <p className="sv-src">数据来源：{section.source || '携程 · 缓存'}</p>
        </>
      ) : null}
    </section>
  )
}
