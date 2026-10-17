import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'

interface Props extends HTMLAttributes<HTMLDivElement> {
  elevation?: 1 | 2
  /** 撕下来的纸边：点位卡、存根用 */
  torn?: boolean
  /** 平铺卡片：同一屏内平级条目用（design-system §6.11 禁止「万物皆卡片」） */
  flat?: boolean
  children?: ReactNode
  style?: CSSProperties
}

export function PaperCard({ elevation = 1, torn, flat, className = '', children, ...rest }: Props) {
  return (
    <div
      {...rest}
      className={`u-card u-card--e${elevation}${torn ? ' u-card--torn' : ''}${flat ? ' u-card--flat' : ''} ${className}`}
    >
      {children}
    </div>
  )
}
