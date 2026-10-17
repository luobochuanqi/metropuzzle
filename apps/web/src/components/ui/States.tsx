import { CloudSlash, MapPinLine, WarningCircle } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from './Button'

/** 加载：骨架形状 = 最终内容的形状 */
export function Skeleton({ count = 3, height = 96 }: { count?: number; height?: number }) {
  return (
    <div className="k-col" style={{ gap: 10 }} aria-busy="true" aria-label="加载中">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="k-sk" style={{ height }} />
      ))}
    </div>
  )
}

export function RowSkeleton({ count = 6 }: { count?: number }) {
  return <Skeleton count={count} height={64} />
}

/** 空态永远包含一个动作 */
export function EmptyState({ title, hint, action, mark }: { title: string; hint?: string; action?: ReactNode; mark?: ReactNode }) {
  return (
    <div className="k-empty">
      <div className="k-empty__mark">{mark ?? <MapPinLine size={36} weight="duotone" />}</div>
      <p className="k-empty__title">{title}</p>
      {hint ? <p className="k-empty__hint">{hint}</p> : null}
      {action}
    </div>
  )
}

/** 错误三段式：发生了什么 + 数据还在不在 + 怎么办 */
export function ErrorState({ message, hint, onRetry, retryLabel = '重试' }: { message: string; hint?: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div className="k-empty">
      <div className="k-empty__mark" style={{ color: 'var(--red)', background: 'var(--red-soft)' }}>
        <WarningCircle size={36} weight="duotone" />
      </div>
      <p className="k-empty__title">{message}</p>
      {hint ? <p className="k-empty__hint">{hint}</p> : null}
      {onRetry ? (
        <Button variant="secondary" size="m" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}

/** 离线：只提示，不阻断 */
export function OfflineBanner({ text = '显示的是上次加载的内容。' }: { text?: string }) {
  const online = useOnline()
  if (online) return null
  return (
    <div className="k-offline">
      <CloudSlash size={14} /> 网络已断开 · {text}
    </div>
  )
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
