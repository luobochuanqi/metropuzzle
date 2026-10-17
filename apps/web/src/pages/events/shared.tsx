import { renderSVG } from 'uqr'
import type { CityEvent, Enrollment, EventKind } from '../../api/types'
import { eventTime } from '../../lib/labels'
import './events.css'

export const KIND: Record<EventKind, string> = {
  orienteering: '城市定向',
  citywalk: 'Citywalk',
  puzzle: '实景解谜',
  night: '夜游',
}

/** 列表与详情共用的状态角标；报名过半算火热，八成以上提示即将满员 */
export function statusOf(e: CityEvent): { text: string; tone: 'gray' | 'red' | 'orange' } | undefined {
  if (e.status === 'ended' || new Date(e.end_at).getTime() < Date.now()) return { text: '已结束', tone: 'gray' }
  if (e.status === 'full' || e.enrolled >= e.quota) return { text: '已满员', tone: 'gray' }
  const r = e.enrolled / Math.max(1, e.quota)
  if (r >= 0.8) return { text: '即将满员', tone: 'red' }
  if (r >= 0.5 || e.enrolled >= 30) return { text: '火热报名', tone: 'orange' }
  return undefined
}

/** 核销码卡：大号 6 位码 + 二维码，现场出示签到 */
export function TicketCode({ en, event }: { en: Enrollment; event?: CityEvent }) {
  const qr = renderSVG(`metropuzzle:enroll:${en.event_id}:${en.code}`, { pixelSize: 6, blackColor: '#111827' })
  return (
    <div className="ev-ticket">
      <div className="ev-ticket__head">
        <b className="k-ellipsis">{event?.title ?? '活动报名凭证'}</b>
        {event ? (
          <span>
            {eventTime(event.start_at)} · {event.venue}
          </span>
        ) : null}
      </div>
      <div className="ev-ticket__body">
        <span className="ev-ticket__label">核销码</span>
        <b className="ev-ticket__code k-num">{en.code}</b>
        <div className="ev-ticket__qr" dangerouslySetInnerHTML={{ __html: qr }} />
        <span className="ev-ticket__who">
          {en.name} · {en.count} 人 · 报名于 {eventTime(en.at)}
        </span>
      </div>
      <p className="ev-ticket__tip">请在活动开始前 15 分钟到集合点，向工作人员出示此码签到</p>
    </div>
  )
}
