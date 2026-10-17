import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  block?: boolean
  /** 进行中：按钮文案自己负责说清在做什么，这里只锁交互 */
  busy?: boolean
}

/** 主/次/幽灵三档。主按钮 = 火漆红 + 纸白字，全产品唯一强调色（design-system §1.2） */
export function Button({ variant = 'primary', block, busy, className = '', children, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={`u-btn u-btn--${variant}${block ? ' u-btn--block' : ''} ${className}`}
    >
      {children}
    </button>
  )
}
