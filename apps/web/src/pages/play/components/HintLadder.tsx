// 提示阶梯：四级固定（方向 → 特征 → 接近 → 答案与设计原理），代价领取前常显。
// 第④级不可逆，在弹层内二次确认，不用系统 confirm。

import { LockSimpleOpen, WarningCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Button, Sheet } from '../../../components/ui'

export interface HintLadderProps {
  open: boolean
  onClose: () => void
  /** hints_used[nodeId]：已领取到第几级 */
  used: number
  /** PlayState.hints[nodeId]：已领取的正文，回显用 */
  texts: string[]
  maxLevel: number
  pending: boolean
  error?: string
  onUnlock: () => void
}

const LEVEL_LABEL = ['方向', '特征', '接近', '答案与设计原理']
const LEVEL_HINT = ['该往哪儿看', '要找什么特征', '具体到哪几个字', '直接给出答案 + 这道题考什么']
const COST = ['不影响完整度', '完整度 A → B', '完整度 B → C', '完整度记为 C，不可逆']

export function HintLadder({ open, onClose, used, texts, maxLevel, pending, error, onUnlock }: HintLadderProps) {
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!open) setConfirming(false)
  }, [open])

  return (
    <Sheet open={open} onClose={onClose} title="线索提示">
      <p className="hl-intro">提示按级领取，越往后代价越大。已领取的不能撤回——看过就是看过。</p>
      {error ? (
        <p className="hl-err">
          <WarningCircle size={15} weight="fill" /> 提示没加载出来：{error}
        </p>
      ) : null}
      <ol className="hl">
        {LEVEL_LABEL.slice(0, Math.max(1, maxLevel || 4)).map((label, i) => {
          const level = i + 1
          const lit = used >= level
          const next = used === level - 1
          const last = level === 4
          return (
            <li key={label} className="hl-rung" data-lit={lit || undefined} data-next={next || undefined}>
              <span className="hl-rung__no k-num">{level}</span>
              <div className="hl-rung__main">
                <div className="hl-rung__head">
                  <b>{label}</b>
                  <span className="hl-rung__cost" data-hard={last || undefined}>
                    {COST[i]}
                  </span>
                </div>
                {lit ? (
                  <p className="hl-rung__text" data-last={last || undefined}>
                    {texts[i] ?? '这一级已在队友的设备上领取过，刷新页面即可看到正文。'}
                  </p>
                ) : (
                  <>
                    <span className="hl-rung__sub">{LEVEL_HINT[i]}</span>
                    {next && last && confirming ? (
                      <div className="hl-confirm">
                        <span>查看答案后本站完整度记为 C，且无法撤回。</span>
                        <div className="k-row">
                          <Button variant="secondary" size="s" onClick={() => setConfirming(false)}>
                            再想想
                          </Button>
                          <Button variant="warm" size="s" busy={pending} onClick={onUnlock}>
                            确认查看答案
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        variant={next ? (last ? 'warm' : 'primary') : 'secondary'}
                        size="s"
                        busy={pending && next}
                        disabled={!next}
                        onClick={() => (last ? setConfirming(true) : onUnlock())}
                      >
                        <LockSimpleOpen size={13} weight="bold" /> {next ? `领取第 ${level} 级` : `先领取第 ${used + 1} 级`}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <a className="hl-help" href="tel:12345">
        卡住了？联系现场工作人员
      </a>
    </Sheet>
  )
}
