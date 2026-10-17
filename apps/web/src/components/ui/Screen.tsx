import type { ReactNode } from 'react'
import './ui.css'

interface Props {
  /** 一屏一个材质域，在屏根设一次（design-system §0） */
  surface?: 'paper' | 'blueprint'
  /** 强光模式：关纸纹与阴影（design-philosophy §6.3） */
  stronglight?: boolean
  children: ReactNode
}

/** 所有页面的外壳：材质域、全宽底、纸纹覆盖层、居中限宽的内容列 */
export function Screen({ surface = 'paper', stronglight, children }: Props) {
  return (
    <div className="u-screen" data-surface={surface} data-stronglight={stronglight ? 'true' : undefined}>
      <div className="u-grain" />
      {children}
    </div>
  )
}
