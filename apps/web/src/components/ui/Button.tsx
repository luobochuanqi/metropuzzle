import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'warm' | 'secondary' | 'ghost' | 'text'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary 品牌渐变；warm 橙色转化（报名/下单）；secondary 描边；ghost 浅底；text 纯文字 */
  variant?: Variant
  size?: 'l' | 'm' | 's'
  block?: boolean
  /** 进行中：按钮文案自己负责说清在做什么，这里只锁交互 */
  busy?: boolean
}

export function Button({ variant = 'primary', size = 'l', block, busy, className = '', children, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      data-busy={busy || undefined}
      className={`k-btn k-btn--${variant} k-btn--${size}${block ? ' k-btn--block' : ''} ${className}`}
    >
      {children}
    </button>
  )
}
