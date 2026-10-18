import { DownloadSimple, ShareNetwork } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { renderPoster } from '../lib/poster'
import { Button, ErrorState, Sheet, toast } from './ui'
import './poster-sheet.css'

const CHANNELS = [
  { key: 'wechat', label: '微信', color: '#07C160', glyph: '微' },
  { key: 'moments', label: '朋友圈', color: '#2BAD5C', glyph: '圈' },
  { key: 'weibo', label: '微博', color: '#E6162D', glyph: '博' },
  { key: 'qq', label: 'QQ', color: '#12B7F5', glyph: 'Q' },
]

/** 纪念海报弹层：拉分享数据 → Canvas 绘制 → 预览 / 保存 / 系统分享 */
export function PosterSheet({ sessionId, open, onClose }: { sessionId: string; open: boolean; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob>()
  const [url, setUrl] = useState<string>()
  const [title, setTitle] = useState('城境探秘')
  const [error, setError] = useState<string>()
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!open) return
    let alive = true
    let made: string | undefined
    setError(undefined)
    api
      .share(sessionId)
      .then(async (card) => {
        const b = await renderPoster(card)
        if (!alive) return
        made = URL.createObjectURL(b)
        setTitle(card.adventure.title)
        setBlob(b)
        setUrl(made)
      })
      .catch((e: unknown) => {
        console.warn('海报生成失败', e)
        if (alive) setError(e instanceof Error ? e.message : '海报没生成出来')
      })
    // 关闭即释放预览图，避免长时间停留积累 Blob
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
      setUrl(undefined)
      setBlob(undefined)
    }
  }, [open, sessionId, nonce])

  const link = `${location.origin}/s/${sessionId}`
  const file = blob ? new File([blob], `城境探秘-${sessionId}.png`, { type: 'image/png' }) : undefined

  const share = async () => {
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title, text: `我完成了「${title}」，一起来解谜吧 ${link}` })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        console.warn('系统分享失败，改为复制链接', e)
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      toast('链接已复制，发给朋友吧')
    } catch (e) {
      console.warn('复制链接失败', e)
      toast(`请手动复制：${link}`)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="纪念海报"
      footer={
        <div className="k-row" style={{ gap: 10 }}>
          {url ? (
            <a className="k-btn k-btn--secondary k-btn--l" style={{ flex: 1, textDecoration: 'none' }} href={url} download={`城境探秘-${sessionId}.png`} onClick={() => toast('海报已保存')}>
              <DownloadSimple size={18} /> 保存图片
            </a>
          ) : (
            <Button variant="secondary" disabled style={{ flex: 1 }}>
              <DownloadSimple size={18} /> 保存图片
            </Button>
          )}
          <Button variant="warm" style={{ flex: 1 }} disabled={!url} onClick={() => void share()}>
            <ShareNetwork size={18} /> 分享
          </Button>
        </div>
      }
    >
      <div className="ps-preview">
        {url ? <img src={url} alt={`${title} 纪念海报`} /> : error ? null : <div className="ps-loading k-sk" aria-label="海报生成中" />}
        {error ? <ErrorState message={error} hint="成绩已保存，重试即可重新生成。" onRetry={() => setNonce((n) => n + 1)} /> : null}
      </div>
      <div className="ps-channels">
        {CHANNELS.map((c) => (
          <button key={c.key} type="button" onClick={() => toast('演示环境暂未开放')}>
            <i style={{ background: c.color }}>{c.glyph}</i>
            {c.label}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
