import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'

interface State<T> {
  data?: T
  error?: string
  pending: boolean
  /** 超过 600ms 才值得显示骨架，否则闪烁比等待更显慢（screens §14.1） */
  slow: boolean
  reload: () => void
}

/** 中文可读是错误文案的底线：网关/HTTP 状态文本（Bad Gateway 之类）不能直接给用户看 */
function messageOf(e: unknown): string {
  if (e instanceof ApiError) {
    const m = e.message?.trim()
    if (m && /[\u4e00-\u9fa5]/.test(m)) return m
    if (e.status >= 500) return '服务端暂时没有响应。稍后重试通常就能好。'
    if (e.status === 404) return '这条内容不存在了，可能已经下架。'
    return '请求没成功，检查网络后重试。'
  }
  return '网络请求没成功，检查网络后重试。'
}

/** 页面数据加载的唯一入口：统一错误文案、统一骨架阈值、统一过期请求丢弃 */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): State<T> {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(true)
  const [slow, setSlow] = useState(false)
  const [nonce, setNonce] = useState(0)
  const fn = useRef(load)
  fn.current = load

  useEffect(() => {
    let alive = true
    const timer = window.setTimeout(() => setSlow(true), 600)
    setPending(true)
    setError(undefined)
    fn.current().then(
      (d) => {
        if (!alive) return
        setData(d)
        setPending(false)
        setSlow(false)
      },
      (e: unknown) => {
        if (!alive) return
        setError(messageOf(e))
        setPending(false)
        setSlow(false)
      },
    )
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [...deps, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { data, error, pending, slow, reload }
}
