// 委托方的 AI 助理：它看不见城市，玩家描述或拍照给它看；它只知道已解锁的内容，提示经由它讲出来。

import { Camera, PaperPlaneRight, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../../../api/client'
import type { NpcTurn } from '../../../api/types'
import { Button, Sheet } from '../../../components/ui'
import { shrink } from '../../../lib/shrink'
import './NpcChat.css'

interface Line extends NpcTurn {
  image?: string
}

export function NpcChat({ open, onClose, sid, nodeId, npc }: { open: boolean; onClose: () => void; sid: string; nodeId?: string; npc: { name: string; greeting: string } }) {
  const key = `npc:${sid}`
  // 对话存 sessionStorage：地图页与答题页之间来回切换不丢上下文
  const [lines, setLines] = useState<Line[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? '[]')
    } catch {
      return []
    }
  })
  const [text, setText] = useState('')
  const [image, setImage] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // 照片不进存储，免得撑爆配额
    sessionStorage.setItem(key, JSON.stringify(lines.map(({ role, content }) => ({ role, content }))))
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [lines, key, open])

  const send = async () => {
    const message = text.trim()
    if ((!message && !image) || busy) return
    const history = lines.slice(-12).map(({ role, content }) => ({ role, content }))
    const mine: Line = { role: 'user', content: message || '（发来一张照片）', image }
    setLines((l) => [...l, mine])
    setText('')
    setImage(undefined)
    setError(undefined)
    setBusy(true)
    try {
      const r = await api.npc(sid, { message, history, image, node_id: nodeId })
      setLines((l) => [...l, { role: 'assistant', content: r.reply }])
    } catch (e) {
      setError(e instanceof Error ? e.message : '发送失败')
    } finally {
      setBusy(false)
    }
  }

  // 照片随消息内联成 data URI，长边 1024 够模型看清
  const pick = async (f: File) => {
    const r = new FileReader()
    r.onload = () => setImage(r.result as string)
    r.onerror = () => setError('这张照片读不出来，换一张试试')
    r.readAsDataURL(await shrink(f, 1024))
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={npc.name}
      footer={
        <div className="npc-in">
          {image ? (
            <span className="npc-in__thumb">
              <img src={image} alt="待发送的照片" />
              <button type="button" aria-label="移除照片" onClick={() => setImage(undefined)}>
                <X size={12} weight="bold" />
              </button>
            </span>
          ) : null}
          <button type="button" className="npc-in__cam" aria-label="拍给它看" onClick={() => fileRef.current?.click()}>
            <Camera size={22} />
          </button>
          <input
            className="npc-in__text"
            value={text}
            maxLength={300}
            placeholder="告诉它你看到了什么…"
            enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void send()
            }}
          />
          <Button size="s" busy={busy} disabled={!text.trim() && !image} onClick={() => void send()} aria-label="发送">
            <PaperPlaneRight size={16} weight="fill" />
          </Button>
          <input
            ref={fileRef}
            hidden
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void pick(f)
            }}
          />
        </div>
      }
    >
      <div className="npc-log" aria-live="polite">
        <p className="npc-msg" data-role="assistant">
          {npc.greeting}
        </p>
        {lines.map((m, i) => (
          <div key={i} className="npc-msg" data-role={m.role}>
            {m.image ? <img src={m.image} alt="发给它的照片" /> : null}
            <p>{m.content}</p>
          </div>
        ))}
        {busy ? (
          <p className="npc-msg npc-msg--typing" data-role="assistant">
            它在想…
          </p>
        ) : null}
        {error ? (
          <p className="npc-err" role="alert">
            {error}
          </p>
        ) : null}
        <div ref={endRef} />
      </div>
    </Sheet>
  )
}
