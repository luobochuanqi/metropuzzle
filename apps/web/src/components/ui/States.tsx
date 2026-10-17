import { WarningCircle } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from './Button'
import { PaperCard } from './PaperCard'

/** 加载：骨架形状 = 最终内容的形状，且必须是纸色/蓝图色，不是灰块 */
export function Skeleton({ count = 3, height = 96 }: { count?: number; height?: number }) {
  return (
    <div className="u-col" style={{ gap: 12 }} aria-busy="true" aria-label="加载中">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="u-sk" style={{ height, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="u-sk__bar" style={{ width: '38%' }} />
          <div className="u-sk__bar" style={{ width: '72%', marginTop: 'auto' }} />
          <div className="u-sk__bar" style={{ width: '52%' }} />
        </div>
      ))}
    </div>
  )
}

export function RowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="u-col" aria-busy="true" aria-label="加载中">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="u-sk" style={{ height: 64, borderRadius: 0, boxShadow: 'none', padding: '14px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="u-sk__bar" style={{ width: `${58 - (i % 3) * 8}%` }} />
          <div className="u-sk__bar" style={{ width: '32%', height: 8 }} />
        </div>
      ))}
    </div>
  )
}

/** 空态永远包含一个动作，且不用「暂无数据」（screens §14.2） */
export function EmptyState({
  title,
  hint,
  action,
  mark,
}: {
  title: string
  hint?: string
  action?: ReactNode
  mark?: ReactNode
}) {
  return (
    <PaperCard className="u-empty" flat>
      <div className="u-empty__mark">{mark ?? <span className="u-hand u-muted">这里会有一条你的红线</span>}</div>
      <div className="u-col" style={{ gap: 6 }}>
        <p className="u-heading">{title}</p>
        {hint ? <p className="u-label" style={{ margin: 0 }}>{hint}</p> : null}
      </div>
      {action}
    </PaperCard>
  )
}

/** 错误三段式：发生了什么 + 数据还在不在 + 怎么办。文案纯工具语气 */
export function ErrorState({ message, hint, onRetry, retryLabel = '重试' }: { message: string; hint?: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <PaperCard className="u-empty" flat>
      <div className="u-empty__mark" style={{ borderStyle: 'solid', borderColor: 'color-mix(in srgb, var(--err) 40%, transparent)', color: 'var(--err)' }}>
        <WarningCircle size={32} weight="bold" />
      </div>
      <div className="u-col" style={{ gap: 6 }}>
        <p className="u-heading">{message}</p>
        {hint ? <p className="u-label" style={{ margin: 0 }}>{hint}</p> : null}
      </div>
      {onRetry ? <Button variant="secondary" onClick={onRetry}>{retryLabel}</Button> : null}
    </PaperCard>
  )
}

/** 离线：只提示，不阻断（screens §14.4） */
export function OfflineBanner({ text = '离线中，显示的是上次加载的内容。' }: { text?: string }) {
  const online = useOnline()
  if (online) return null
  return <div className="u-banner">离线中 · {text}</div>
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}
