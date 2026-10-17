import { CompassRose, MapTrifold, Trophy, UsersThree } from '@phosphor-icons/react'
import { NavLink, Outlet } from 'react-router'
import { useEffect } from 'react'

const TABS = [
  { to: '/', label: '货架', icon: MapTrifold, end: true },
  { to: '/ranks', label: '榜单', icon: Trophy, end: false },
  { to: '/lobby', label: '大厅', icon: UsersThree, end: false },
  { to: '/me', label: '我的', icon: CompassRose, end: false },
]

/** 一级导航骨架：四个 tab，与吸底行动条互斥（screens §0.2） */
export function Component() {
  return (
    <>
      <Outlet />
      <nav className="u-tabbar" aria-label="主导航">
        <div className="u-tabbar__inner">
          {TABS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="u-tab">
              <Icon size={24} weight="regular" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </>
  )
}

export function PageTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div className="u-spread" style={{ marginTop: 18 }}>
      <h1 className="u-h1">{title}</h1>
      {right}
    </div>
  )
}

/** 滚动回顶部：切 tab 时不该保留上一条列表的滚动位置 */
export function useScrollTop(dep: unknown) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [dep])
}
