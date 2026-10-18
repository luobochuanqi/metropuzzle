import { ArrowsClockwise, Heart, Images, Path } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client'
import type { Post } from '../../api/types'
import { Avatar, Img, Tag, toast } from '../../components/ui'
import { wan } from '../../lib/labels'
import { likedPosts } from '../../lib/local'
import './community.css'

/** 首图高宽比档位：按帖子 id 固定取一档，刷新后错落不跳 */
const RATIOS = [1.33, 1, 1.25, 0.8, 1.15]

/** 点赞：本机记忆 + 乐观更新，服务端失败时回滚 */
export function useLike(id: string, likes: number) {
  const [on, setOn] = useState(() => !!likedPosts.get()[id])
  const [count, setCount] = useState(likes)
  const toggle = () => {
    const next = !on
    const step = next ? 1 : -1
    setOn(next)
    setCount((c) => c + step)
    likedPosts.set(id, next)
    api.likePost(id, next).then(
      (r) => setCount(r.likes),
      (e: unknown) => {
        console.warn('点赞失败', e)
        setOn(!next)
        setCount((c) => c - step)
        likedPosts.set(id, !next)
        toast('操作没成功，稍后再试')
      },
    )
  }
  return { on, count, toggle }
}

/** 双列瀑布流：按估算高度往矮的一列放，比 CSS columns 的竖向填充更符合阅读顺序 */
export function Waterfall({ posts }: { posts: Post[] }) {
  const cols = useMemo(() => {
    const out: { p: Post; r: number }[][] = [[], []]
    const h = [0, 0]
    for (const p of posts) {
      const hash = [...p.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 0)
      const r = RATIOS[Math.abs(hash) % RATIOS.length]
      const i = h[0] <= h[1] ? 0 : 1
      out[i].push({ p, r })
      // 文字区约等于 0.42 个卡宽
      h[i] += r + 0.42
    }
    return out
  }, [posts])
  return (
    <div className="cy-fall">
      {cols.map((col, i) => (
        <div key={i} className="cy-fall__col">
          {col.map(({ p, r }) => (
            <PostCard key={p.id} p={p} ratio={r} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function FallSkeleton() {
  return (
    <div className="cy-fall" aria-busy="true" aria-label="加载中">
      {[
        [230, 190, 250],
        [180, 240, 210],
      ].map((col, i) => (
        <div key={i} className="cy-fall__col">
          {col.map((h, j) => (
            <div key={j} className="k-sk" style={{ height: h }} />
          ))}
        </div>
      ))}
    </div>
  )
}

function PostCard({ p, ratio }: { p: Post; ratio: number }) {
  const like = useLike(p.id, p.likes)
  return (
    <Link to={`/post/${p.id}`} className="cy-card">
      <Img src={p.images[0] ?? p.adventure.cover} w={320} h={Math.round(320 * ratio)} className="cy-card__img" style={{ aspectRatio: `1 / ${ratio}` }}>
        {p.featured ? (
          <Tag tone="brand" solid className="cy-card__corner">
            精选
          </Tag>
        ) : p.remixes > 0 ? (
          <Tag tone="glass" className="cy-card__corner">
            <ArrowsClockwise size={12} weight="bold" aria-hidden="true" />
            复刻 {wan(p.remixes)}
          </Tag>
        ) : null}
        {p.images.length > 1 ? (
          <span className="cy-card__count">
            <Images size={13} weight="bold" aria-hidden="true" />
            {p.images.length}
          </span>
        ) : null}
      </Img>
      <div className="cy-card__body">
        <p className="cy-card__title k-clamp2">{p.title}</p>
        <span className="cy-card__route k-ellipsis">
          <Path size={13} weight="bold" aria-hidden="true" />
          <span>{p.adventure.title}</span>
        </span>
        <div className="cy-card__foot">
          <Avatar src={p.author.avatar} name={p.author.name} size={20} />
          <span className="cy-card__name k-ellipsis">{p.author.name}</span>
          <button
            type="button"
            className="cy-like"
            data-on={like.on || undefined}
            aria-label={like.on ? '取消点赞' : '点赞'}
            aria-pressed={like.on}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              like.toggle()
            }}
          >
            <Heart size={16} weight={like.on ? 'fill' : 'bold'} aria-hidden="true" />
            <span className="k-num">{wan(like.count)}</span>
          </button>
        </div>
      </div>
    </Link>
  )
}
