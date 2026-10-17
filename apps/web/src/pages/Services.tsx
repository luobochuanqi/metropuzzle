import {
  AirplaneTilt, Bus, Buildings, CalendarDots, Car, ForkKnife, Signpost, Ticket, Train, UsersThree,
} from '@phosphor-icons/react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import type { Icon } from '@phosphor-icons/react'
import { api } from '../api/client'
import type { ServiceItem, ServiceKind, ServiceSection } from '../api/types'
import { Button, ErrorState, PaperCard, Screen, Skeleton, SourceTag, Stars, TopBar } from '../components/ui'
import { useAsync } from '../lib/useAsync'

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

// 每条线最多给这么多条：超过 5 条就不是推荐是货架（mcp-integration §4）
const CAP: Record<string, number> = { ticket: 3, restaurant: 5, hotel: 5, tour: 3, car: 4 }

export function Component() {
  const { id = '' } = useParams()
  const bundle = useAsync(() => api.services(id), [id])
  const adv = useAsync(() => api.adventure(id), [id])
  const [handoff, setHandoff] = useState<ServiceItem>()

  // 数据缺失的模块整块不渲染（mcp-integration §4）：不显示空卡片
  const live = (bundle.data?.sections ?? []).filter((s) => s.status !== 'empty' && s.items.length > 0)

  // 四处「这一站需要一张门票」必须能区分：把锚点节点解析成真实站点序号与标题
  const anchorLabel = (s: ServiceSection): string | undefined => {
    if (!s.anchor_node_id || !adv.data) return undefined
    const stops = adv.data.nodes.filter((n) => n.kind === 'checkpoint' || n.kind === 'final')
    const i = stops.findIndex((n) => n.id === s.anchor_node_id)
    if (i < 0) return undefined
    return `第 ${i + 1} 处 · ${stops[i].title}`
  }

  return (
    <Screen surface="blueprint">
      <TopBar title={adv.data?.title ?? '探险后勤'} right={<UsersThree size={20} weight="bold" />} />
      <div className="u-page u-page--bar">
        <div style={{ marginTop: 16 }}>
          <h1 className="u-h1">沿途要办的事</h1>
          <p className="u-label" style={{ margin: '6px 0 0' }}>
            只列出与这条路线真实相关的项。没有触发条件的模块不会出现。
          </p>
        </div>

        {bundle.slow && !bundle.data && !bundle.error ? (
          <div style={{ marginTop: 18 }}>
            <p className="u-label" style={{ margin: '0 0 12px' }}>
              正在向携程逐项取数，通常要 5 到 7 秒。
            </p>
            <Skeleton count={3} height={112} />
          </div>
        ) : null}
        {bundle.error ? (
          <div style={{ marginTop: 18 }}>
            <ErrorState
              message={bundle.error}
              hint="探险主链路不受影响，你可以继续走线，只是暂时看不到推荐。"
              onRetry={bundle.reload}
            />
          </div>
        ) : null}
        {bundle.data && live.length === 0 ? (
          <PaperCard flat className="u-empty" style={{ marginTop: 18 }}>
            <span className="u-hand u-muted">这条线不需要额外采买</span>
            <p className="u-label" style={{ margin: 0 }}>
              没有收费点位，站点之间也都在步行范围内。
            </p>
            <Link className="u-btn u-btn--secondary" to={`/a/${id}`} style={{ textDecoration: 'none' }}>
              回到契约
            </Link>
          </PaperCard>
        ) : null}

        <div className="u-col" style={{ gap: 22, marginTop: 18, paddingBottom: 24 }}>
          {live.map((s, i) => {
            const sameKindBefore = live.slice(0, i).filter((x) => x.kind === s.kind).length
            return (
              <SectionCard
                key={`${s.kind}-${s.anchor_node_id ?? i}`}
                section={s}
                anchor={anchorLabel(s)}
                // 同类模块第二个起折叠：四处门票同时展开会把页面拉到八千像素
                collapsed={sameKindBefore > 0}
                onPick={setHandoff}
                onRefresh={bundle.reload}
              />
            )
          })}
        </div>
      </div>

      {handoff ? <HandoffDialog item={handoff} onClose={() => setHandoff(undefined)} /> : null}
    </Screen>
  )
}

function SectionCard({
  section,
  anchor,
  collapsed,
  onPick,
  onRefresh,
}: {
  section: ServiceSection
  anchor?: string
  collapsed?: boolean
  onPick: (i: ServiceItem) => void
  onRefresh: () => void
}) {
  const [open, setOpen] = useState(!collapsed)
  const Icon = ICONS[section.kind] ?? Signpost
  const stale = section.status === 'error'
  const items = section.items.slice(0, CAP[section.kind] ?? 5)

  if (!open) {
    return (
      <button type="button" className="u-collapse" aria-expanded={false} onClick={() => setOpen(true)}>
        <Icon size={20} weight="bold" />
        <span style={{ flex: 1, textAlign: 'left' }}>{anchor ?? section.title}</span>
        <span className="u-micro">{section.items.length} 条 · 展开</span>
      </button>
    )
  }

  return (
    <section className="u-col" style={{ gap: 10 }}>
      <header className="u-row" style={{ gap: 10, alignItems: 'flex-start' }}>
        <Icon size={24} weight="bold" style={{ marginTop: 2 }} />
        <div className="u-col" style={{ gap: 4, flex: 1 }}>
          <h2 className="u-heading">{section.title}</h2>
          {anchor ? <p className="u-label" style={{ margin: 0, color: 'var(--bp-hot)' }}>{anchor}</p> : null}
          {/* 触发条件是服务端的真实判定，按图纸注记的样式标出来，不伪装成人话 */}
          <p className="u-micro" style={{ margin: 0 }}>触发 · {section.trigger}</p>
        </div>
        {collapsed ? (
          <button type="button" className="u-btn u-btn--ghost u-btn--sm" onClick={() => setOpen(false)}>
            收起
          </button>
        ) : null}
      </header>
      <p className="u-story" style={{ margin: 0, fontSize: 'var(--fs-body)', lineHeight: 1.75 }}>
        {section.narrative}
      </p>

      {stale ? (
        <p className="u-label" style={{ margin: 0, color: 'var(--warn)' }}>
          携程数据暂时取不到，下面是上一次取到的结果。
        </p>
      ) : null}

      <div className="u-col" style={{ gap: 10 }}>
        {items.map((it) => (
          <PaperCard key={it.url + it.title} elevation={1} className="u-col" style={{ padding: 14, gap: 8 }}>
            <div className="u-col" style={{ gap: 3 }}>
              <span style={{ fontWeight: 700 }}>{it.title}</span>
              {it.subtitle ? <span className="u-label">{it.subtitle}</span> : null}
            </div>
            <div className="u-row" style={{ gap: 10, flexWrap: 'wrap' }}>
              {/* 价格要么真实要么不显示（S12 规则 4） */}
              {it.price !== undefined ? (
                <span className="u-mono" style={{ fontWeight: 700, color: 'var(--bp-hot)' }}>
                  ¥{it.price}
                </span>
              ) : null}
              {/* 长说明（营业时间等）只出现一次：短注记跟在价格后，长文本落到下面的收起段落 */}
              {it.price_note && it.price_note.length <= 24 ? (
                <span className="u-label">· {it.price_note}</span>
              ) : null}
              {it.distance_m !== undefined ? <span className="u-mono u-label">距路线 {it.distance_m} m</span> : null}
              {it.rating !== undefined ? <Stars value={it.rating} /> : null}
            </div>
            {it.price_note && it.price_note.length > 24 ? (
              <p className="u-clamp" style={{ margin: 0 }}>{it.price_note}</p>
            ) : null}
            {it.tags?.length ? (
              <div className="u-wrap">
                {it.tags.slice(0, 4).map((t) => (
                  <span
                    key={t}
                    className="u-micro"
                    style={{ border: '1px solid var(--border-hairline)', borderRadius: 'var(--r-control)', padding: '1px 6px' }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            ) : null}
            <Button variant="secondary" className="u-btn--sm" onClick={() => onPick(it)}>
              {section.kind === 'restaurant' ? '看菜单' : section.kind === 'hotel' ? '查看房型' : section.kind === 'tour' ? '看这条' : '预订'}
            </Button>
          </PaperCard>
        ))}
        {section.items.length > items.length ? (
          <p className="u-micro" style={{ margin: 0 }}>
            共 {section.items.length} 条，只列前 {items.length} 条；其余请在携程页筛选
          </p>
        ) : null}
      </div>
      <SourceTag source={section.source} stale={stale} onRefresh={onRefresh} />
    </section>
  )
}

/** 交棒必须明确告知（S12.5）：模态一次，且给出回程路径 */
function HandoffDialog({ item, onClose }: { item: ServiceItem; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const open = () => {
    window.open(withUtm(item.url), '_blank', 'noopener')
    onClose()
  }
  return (
    <div className="u-modal" role="dialog" aria-modal="true" aria-label="前往携程">
      <div className="u-modal__sheet">
        <h2 className="u-heading">即将回到携程完成预订</h2>
        <p className="u-label" style={{ margin: 0 }}>
          你的探险进度已保存在本机，下单后回来会停在原位置。
        </p>
        <p className="u-label" style={{ margin: 0 }}>
          {item.title}
        </p>
        <div className="u-row" style={{ gap: 10 }}>
          <Button block variant="secondary" onClick={onClose}>
            留在这里
          </Button>
          <Button block onClick={open}>
            前往携程
          </Button>
        </div>
        <Button
          variant="ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(item.title)
            setCopied(true)
          }}
        >
          {copied ? '关键词已复制' : '只复制搜索关键词'}
        </Button>
      </div>
    </div>
  )
}

/** 让后端能归因：adventure_id / node_id 已在深链里，这里只补来源标记（S12.7） */
function withUtm(url: string): string {
  if (!url) return url
  try {
    const u = new URL(url, location.origin)
    u.searchParams.set('utm_source', 'metropuzzle')
    return u.toString()
  } catch {
    return url
  }
}
