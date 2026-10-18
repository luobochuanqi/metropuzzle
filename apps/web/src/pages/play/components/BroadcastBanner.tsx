import { Megaphone } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Broadcast } from '../../../api/types'
import { ago } from '../../../lib/labels'
import './BroadcastBanner.css'

const SEEN_KEY = 'mp.broadcast.seen'

/** 组织方通知：随状态轮询到达，点「知道了」后同一条（按 at 去重）不再出现 */
export function BroadcastBanner({ broadcast }: { broadcast?: Broadcast }) {
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY))
  if (!broadcast || broadcast.at === seen) return null
  return (
    <div className="bc-banner" role="status">
      <Megaphone size={16} weight="fill" />
      <span>
        {broadcast.text}
        <small>组织方通知 · {ago(broadcast.at)}</small>
      </span>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(SEEN_KEY, broadcast.at)
          setSeen(broadcast.at)
        }}
      >
        知道了
      </button>
    </div>
  )
}
