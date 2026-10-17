// S8 提示阶梯抽屉（screens §8 / design-system §6.5）。
//
// 四级固定（方向 → 特征 → 接近 → 答案与设计原理）。代价必须常显 —— 这是
// design-philosophy §3.2 的硬规则：看过就是看过，不给用户「不知不觉花了分」的机会。
// 第 ④ 级是唯一需要二次确认的动作，因为不可逆。

import { WarningCircle, X } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'

export interface HintLadderProps {
  open: boolean
  onClose: () => void
  nodeId: string
  /** hints_used[nodeId]：已领取到第几级 */
  used: number
  /** PlayState.hints[nodeId]：已领取的正文，回显用 */
  texts: string[]
  maxLevel: number
  pending: boolean
  error?: string
  onUnlock: (level: number) => void
  onRetry: () => void
}

const LEVEL_LABEL = ['方向', '特征', '接近', '答案与设计原理']
const LEVEL_HINT = ['看哪儿', '看什么', '哪几个字', '答案 + 这道题考什么']
const COST = ['完整度 A → A', '完整度 A → B', '完整度 B → C', '完整度记为 C，不可逆']

export function HintLadder({
  open,
  onClose,
  nodeId,
  used,
  texts,
  maxLevel,
  pending,
  error,
  onUnlock,
  onRetry,
}: HintLadderProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null)
  const touchY = useRef(0)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <div className="play-hint-scrim" onClick={onClose} />
      <div
        className="play-hint"
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${nodeId} 的提示阶梯`}
        onTouchStart={(e) => {
          touchY.current = e.touches[0].clientY
        }}
        onTouchMove={(e) => {
          // 下滑关闭，保留点亮状态（screens §8 关键交互）
          if (e.touches[0].clientY - touchY.current > 70) onClose()
        }}
      >
        <div className="play-hint__inner">
          <div className="play-hint__grip" />
          <div className="play-hint__head">
            <span className="u-heading">提示</span>
            <button className="u-iconbtn" aria-label="关闭" onClick={onClose}>
              <X size={20} weight="bold" />
            </button>
          </div>

          {error ? (
            <p className="u-banner u-banner--err">
              <WarningCircle size={16} weight="bold" />
              <span>提示没加载出来，可能是网络问题。{error}</span>
              <button className="play-linkbtn" onClick={onRetry}>
                重试
              </button>
            </p>
          ) : null}

          {LEVEL_LABEL.slice(0, Math.max(1, maxLevel || 4)).map((label, i) => {
            const level = i + 1
            const lit = used >= level
            const text = texts[i]
            const confirmNeeded = level === 4
            return (
              <div className="play-hint__rung" key={label}>
                <span className="play-hint__dot" data-lit={lit ? '1' : '0'} />
                <span className="play-hint__label">
                  {label}
                  <span className="u-micro" style={{ marginLeft: 8 }}>
                    {LEVEL_HINT[i]}
                  </span>
                </span>
                <span className="play-hint__cost">{COST[i]}</span>
                {lit && text ? (
                  <p className="play-hint__text" data-last={confirmNeeded ? '1' : undefined}>
                    {text}
                  </p>
                ) : lit ? (
                  <p className="play-hint__text" data-last={confirmNeeded ? '1' : undefined}>
                    这一级已经点亮，正文在另一台设备上领取过。下拉刷新看看。
                  </p>
                ) : (
                  <button
                    className="u-btn u-btn--secondary u-btn--sm"
                    disabled={pending || used !== level - 1}
                    onClick={() => {
                      if (confirmNeeded && !window.confirm('看了答案，本次完整度会记为 C。确定要看吗？')) return
                      onUnlock(level)
                    }}
                  >
                    {used !== level - 1 ? `先点亮第 ${used + 1} 级` : '点亮'}
                  </button>
                )}
              </div>
            )
          })}

          <div className="play-hint__foot">
            <p className="u-note">
              提示按级领取，越往后代价越大。已点亮的档位不能取消 —— 看过就是看过。
            </p>
            <a className="u-btn u-btn--ghost u-btn--block" href="tel:12345">
              卡住了？联系工作人员
            </a>
          </div>
        </div>
      </div>
    </>
  )
}
