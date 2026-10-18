import { CalendarStar, ChatsCircle, House, Plus, UserCircle } from '@phosphor-icons/react'
import { useEffect } from 'react'
import { Link, NavLink, Outlet } from 'react-router'

const TABS = [
  { to: '/', label: '首页', icon: House, end: true },
  { to: '/community', label: '社区', icon: ChatsCircle, end: false },
  { to: '/events', label: '活动', icon: CalendarStar, end: false },
  { to: '/me', label: '我的', icon: UserCircle, end: false },
]

/** 一级导航：四个 tab + 居中的「创建探险」悬浮键（与吸底行动条互斥） */
export function Component() {
  const [a, b, c, d] = TABS
  return (
    <>
      <Outlet />
      <nav className="k-tabbar" aria-label="主导航">
        {[a, b].map((t) => (
          <Tab key={t.to} {...t} />
        ))}
        <Link to="/create" className="k-tabbar__fab" aria-label="创建新探险" title="创建新探险">
          <Plus size={28} weight="bold" aria-hidden="true" />
        </Link>
        {[c, d].map((t) => (
          <Tab key={t.to} {...t} />
        ))}
      </nav>
    </>
  )
}

function Tab({ to, label, icon: Icon, end }: (typeof TABS)[number]) {
  return (
    <NavLink to={to} end={end} className="k-tabbar__item" aria-label={label} title={label}>
      {({ isActive }) => (
        <Icon size={28} weight={isActive ? 'fill' : 'bold'} aria-hidden="true" />
      )}
    </NavLink>
  )
}

/** 滚动回顶部：切 tab 时不该保留上一条列表的滚动位置 */
export function useScrollTop(dep: unknown) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [dep])
}
