import { CaretLeft, CaretRight, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router'
import { imgUrl } from '../../lib/img'
import './kit.css'

type Tone = 'brand' | 'orange' | 'red' | 'gold' | 'green' | 'purple' | 'gray' | 'glass' | 'dark'

/** 页面根：灰底 + 为 tab bar / 吸底行动条预留安全区 */
export function Page({
  children,
  tab,
  bar,
  white,
  dark,
  className = '',
}: {
  children: ReactNode
  tab?: boolean
  bar?: boolean
  white?: boolean
  dark?: boolean
  className?: string
}) {
  return (
    <div className={`k-page${tab ? ' k-page--tab' : ''}${bar ? ' k-page--bar' : ''}${white ? ' k-page--white' : ''}${dark ? ' k-page--dark' : ''} ${className}`}>
      {children}
    </div>
  )
}

/** 顶栏。clear 用于沉浸式头图：滚动超过 120px 后自动转为白底 */
export function NavBar({
  title,
  right,
  clear,
  back = true,
  onBack,
}: {
  title?: ReactNode
  right?: ReactNode
  clear?: boolean
  back?: boolean
  onBack?: () => void
}) {
  const nav = useNavigate()
  const [solid, setSolid] = useState(!clear)
  useEffect(() => {
    if (!clear) return
    const on = () => setSolid(window.scrollY > 120)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [clear])
  const goBack = onBack ?? (() => (window.history.length > 1 ? nav(-1) : nav('/')))
  return (
    <header className={`k-nav${solid ? ' k-nav--solid' : ' k-nav--clear'}`}>
      <div className="k-nav__side">
        {back ? (
          <button type="button" className="k-nav__btn" aria-label="返回" onClick={goBack}>
            <CaretLeft size={20} weight="bold" />
          </button>
        ) : null}
      </div>
      <div className="k-nav__title">{solid || !clear ? title : null}</div>
      <div className="k-nav__side k-nav__side--r">{right}</div>
    </header>
  )
}

export function Section({
  title,
  sub,
  more,
  to,
  children,
  className = '',
}: {
  title?: ReactNode
  sub?: ReactNode
  more?: string
  to?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`k-sec ${className}`}>
      {title ? (
        <div className="k-sec__head">
          <h2 className="k-sec__title">{title}</h2>
          {sub ? <span className="k-sec__sub">{sub}</span> : null}
          {to ? (
            <Link to={to} className="k-sec__more">
              {more ?? '更多'}
              <CaretRight size={12} weight="bold" />
            </Link>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/** 图片：按显示尺寸向图床取图；加载前是品牌渐变占位，不是灰块 */
export function Img({
  src,
  w,
  h,
  alt = '',
  radius,
  className = '',
  style,
  children,
}: {
  src?: string
  w: number
  h: number
  alt?: string
  radius?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  const [ok, setOk] = useState(false)
  const url = imgUrl(src, w, h)
  return (
    <div className={`k-img ${className}`} style={{ borderRadius: radius, ...style }}>
      {url ? (
        <img src={url} alt={alt} loading="lazy" decoding="async" onLoad={() => setOk(true)} data-ok={ok || undefined} />
      ) : null}
      {children}
    </div>
  )
}

export function Tag({ tone = 'brand', solid, children, className = '' }: { tone?: Tone; solid?: boolean; children: ReactNode; className?: string }) {
  return <span className={`k-tag k-tag--${tone}${solid ? ' k-tag--solid' : ''} ${className}`}>{children}</span>
}

export function Avatar({ src, name, size = 32 }: { src?: string; name?: string; size?: number }) {
  const hue = [...(name ?? '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
  return (
    <span className="k-avatar" style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 70% 58%)` }}>
      {src ? <img src={imgUrl(src, size, size)} alt="" loading="lazy" /> : (name ?? '?').slice(0, 1)}
    </span>
  )
}

/** 胶囊筛选，横向可滚 */
export function Chips<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: ReactNode }[]
  value: K
  onChange: (k: K) => void
}) {
  return (
    <div className="k-chips" role="tablist">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          role="tab"
          aria-selected={it.key === value}
          className={`k-chip${it.key === value ? ' k-chip--on' : ''}`}
          onClick={() => onChange(it.key)}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

/** 下划线 Tab；sticky 时吸在顶栏下方 */
export function Tabs<K extends string>({
  items,
  value,
  onChange,
  sticky,
}: {
  items: { key: K; label: ReactNode }[]
  value: K
  onChange: (k: K) => void
  sticky?: boolean
}) {
  return (
    <div className={`k-tabs${sticky ? ' k-tabs--sticky' : ''}`} role="tablist">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          role="tab"
          aria-selected={it.key === value}
          className={`k-tabs__item${it.key === value ? ' k-tabs__item--on' : ''}`}
          onClick={() => onChange(it.key)}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

/** 金刚区：图标宫格 */
export function IconGrid({
  items,
  cols = 5,
}: {
  items: { icon: ReactNode; label: string; to?: string; onClick?: () => void; badge?: string; color?: string }[]
  cols?: number
}) {
  return (
    <div className="k-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
      {items.map((it) => {
        const body = (
          <>
            <span className="k-grid__icon" style={{ background: it.color }}>
              {it.icon}
              {it.badge ? <span className="k-grid__badge">{it.badge}</span> : null}
            </span>
            <span className="k-grid__label">{it.label}</span>
          </>
        )
        return it.to ? (
          <Link key={it.label} to={it.to} className="k-grid__item">
            {body}
          </Link>
        ) : (
          <button key={it.label} type="button" className="k-grid__item" onClick={it.onClick}>
            {body}
          </button>
        )
      })}
    </div>
  )
}

/** 轮播 Banner：scroll-snap 原生滑动 + 4 秒自动翻页 */
export function Carousel({
  items,
  height = 150,
}: {
  items: { img?: string; title: ReactNode; sub?: ReactNode; to?: string; tag?: ReactNode }[]
  height?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || items.length < 2) return
    const t = window.setInterval(() => {
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % items.length
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
    }, 4000)
    return () => window.clearInterval(t)
  }, [items.length])
  return (
    <div className="k-carousel" style={{ height }}>
      <div ref={ref} className="k-carousel__track" onScroll={(e) => setIdx(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {items.map((it, i) => {
          const body = (
            <Img src={it.img} w={360} h={height} className="k-carousel__img">
              <div className="k-carousel__cap">
                {it.tag ? <div style={{ marginBottom: 6 }}>{it.tag}</div> : null}
                <div className="k-carousel__title">{it.title}</div>
                {it.sub ? <div className="k-carousel__sub">{it.sub}</div> : null}
              </div>
            </Img>
          )
          return it.to ? (
            <Link key={i} to={it.to} className="k-carousel__slide">
              {body}
            </Link>
          ) : (
            <div key={i} className="k-carousel__slide">
              {body}
            </div>
          )
        })}
      </div>
      {items.length > 1 ? (
        <div className="k-carousel__dots">
          {items.map((_, i) => (
            <i key={i} data-on={i === idx || undefined} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function Stat({ value, unit, label }: { value: ReactNode; unit?: string; label: string }) {
  return (
    <div className="k-stat">
      <div className="k-stat__v">
        {value}
        {unit ? <small>{unit}</small> : null}
      </div>
      <div className="k-stat__l">{label}</div>
    </div>
  )
}

/** 列表行 */
export function Cell({
  icon,
  title,
  desc,
  right,
  to,
  onClick,
}: {
  icon?: ReactNode
  title: ReactNode
  desc?: ReactNode
  right?: ReactNode
  to?: string
  onClick?: () => void
}) {
  const body = (
    <>
      {icon ? <span className="k-cell__icon">{icon}</span> : null}
      <span className="k-cell__main">
        <span className="k-cell__title">{title}</span>
        {desc ? <span className="k-cell__desc">{desc}</span> : null}
      </span>
      <span className="k-cell__right">{right}</span>
      {to || onClick ? <CaretRight size={14} className="k-cell__arrow" /> : null}
    </>
  )
  if (to)
    return (
      <Link to={to} className="k-cell">
        {body}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" className="k-cell" onClick={onClick}>
        {body}
      </button>
    )
  return <div className="k-cell">{body}</div>
}

/** 底部弹层 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="k-sheet" role="dialog" aria-modal="true">
      <div className="k-sheet__scrim" onClick={onClose} />
      <div className="k-sheet__panel">
        <div className="k-sheet__head">
          <span className="k-sheet__title">{title}</span>
          <button type="button" className="k-sheet__x" aria-label="关闭" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="k-sheet__body">{children}</div>
        {footer ? <div className="k-sheet__foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

/** 吸底行动条：主按钮 + 左侧附属信息（价格/收藏等） */
export function BottomBar({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="k-bar">
      {side ? <div className="k-bar__side">{side}</div> : null}
      <div className="k-bar__main">{children}</div>
    </div>
  )
}

/** 数量步进器：人数、份数 */
export function Stepper({ value, min = 1, max = 99, onChange, unit }: { value: number; min?: number; max?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <span className="k-stepper">
      <button type="button" aria-label="减少" disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b className="k-num">
        {value}
        {unit ? <small>{unit}</small> : null}
      </b>
      <button type="button" aria-label="增加" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  )
}

let toastTimer = 0
/** 轻提示：全局单例，后一条覆盖前一条 */
export function toast(text: string) {
  let el = document.getElementById('k-toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'k-toast'
    el.className = 'k-toast'
    document.body.appendChild(el)
  }
  el.textContent = text
  el.dataset.on = 'true'
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    if (el) el.dataset.on = 'false'
  }, 2200)
}
