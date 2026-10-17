import { ImageSquare, Play } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import type { TimelineItem } from '../api/types'
import { dateTime, dur } from '../lib/labels'
import { PosterSheet } from './PosterSheet'
import { Button, Img, Tag } from './ui'
import './timeline.css'

/** 探险足迹时间线：左侧日期节点 + 竖线，右侧拼图封面卡；首页与「我的」共用 */
export function Timeline({ items }: { items: TimelineItem[] }) {
  const [poster, setPoster] = useState<string>()
  return (
    <>
      <ol className="tl">
        {items.map((it) => {
          const d = new Date(it.started_at)
          const done = !!it.finished_at
          const pics = (it.photos.length ? it.photos : [it.adventure.cover ?? '']).slice(0, 3)
          return (
            <li key={it.session_id} className="tl-item" data-done={done || undefined}>
              <div className="tl-date">
                <b className="k-num">{d.getDate()}</b>
                <small>{d.getMonth() + 1}月</small>
              </div>
              <article className="tl-card">
                <Link to={done && it.mine ? `/play/${it.session_id}/result` : `/a/${it.adventure.id}`} className="tl-cover" data-n={pics.length}>
                  {pics.map((p, i) => (
                    <Img key={`${p}-${i}`} src={p} w={i === 0 ? 220 : 110} h={i === 0 ? 140 : 70} />
                  ))}
                  {!done ? (
                    <Tag tone="green" solid className="tl-state">
                      进行中
                    </Tag>
                  ) : null}
                </Link>
                <div className="tl-body">
                  <h3 className="tl-title k-ellipsis">{it.adventure.title}</h3>
                  <div className="tl-tags">
                    <Tag tone="gray">{it.adventure.city}</Tag>
                    <Tag tone="brand">用时 {dur(it.elapsed_sec)}</Tag>
                    <Tag tone="orange">{it.score} 分</Tag>
                    {it.rank ? (
                      <Tag tone="gold" solid>
                        疾风榜第 {it.rank} 名
                      </Tag>
                    ) : null}
                  </div>
                  <div className="tl-foot">
                    <span className="tl-team k-ellipsis">
                      {it.team_name} · {dateTime(it.started_at)}
                    </span>
                    {done ? (
                      <Button size="s" variant="ghost" onClick={() => setPoster(it.session_id)}>
                        <ImageSquare size={14} weight="bold" />
                        纪念海报
                      </Button>
                    ) : it.mine ? (
                      <Link to={`/play/${it.session_id}`} className="k-btn k-btn--s k-btn--warm" style={{ textDecoration: 'none' }}>
                        <Play size={12} weight="fill" />
                        继续
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            </li>
          )
        })}
      </ol>
      {poster ? <PosterSheet sessionId={poster} open onClose={() => setPoster(undefined)} /> : null}
    </>
  )
}
