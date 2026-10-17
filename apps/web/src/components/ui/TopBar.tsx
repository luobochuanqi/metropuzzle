import { ArrowLeft } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'

interface Props {
  title?: ReactNode
  /** 返回动作：默认回上一页；给了 onClick 就听调用方的 */
  onBack?: () => void
  /** 不给返回键（一级 tab 屏） */
  noBack?: boolean
  right?: ReactNode
}

/** 顶栏只承载状态，不可逆操作一律在底部（design-philosophy §6.1），高度 ≤56px */
export function TopBar({ title, onBack, noBack, right }: Props) {
  const nav = useNavigate()
  return (
    <header className="u-topbar">
      {noBack ? null : (
        <button className="u-iconbtn" aria-label="返回" onClick={() => (onBack ? onBack() : nav(-1))}>
          <ArrowLeft size={24} weight="bold" />
        </button>
      )}
      <div className="u-topbar__title">{title}</div>
      {right}
    </header>
  )
}
