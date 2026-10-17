import { Check, Compass, ImageSquare } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, ApiError } from '../../api/client'
import { BottomBar, Button, EmptyState, ErrorState, Img, NavBar, Page, Skeleton, toast } from '../../components/ui'
import { dateShort, dur } from '../../lib/labels'
import { useAsync } from '../../lib/useAsync'
import './community.css'

const MAX_PHOTOS = 9
const MAX_TITLE = 30
const MAX_BODY = 1000
const MAX_TOPICS = 5
const TOPICS = ['Citywalk', '城市解谜', '周末去哪儿', '拍照打卡', '建筑可阅读', '夜游', '亲子同行', '组队开黑']

export function Component() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const me = useAsync(() => api.me(), [])
  const done = useMemo(() => (me.data?.timeline ?? []).filter((t) => t.mine && t.finished_at), [me.data])
  const [sid, setSid] = useState(params.get('sid') ?? '')
  const current = done.find((d) => d.session_id === sid) ?? done[0]
  const play = useAsync(() => (current ? api.play(current.session_id) : Promise.resolve(undefined)), [current?.session_id])
  const photos = useMemo(() => {
    const s = play.data?.session
    return s ? [...new Set([...s.photos, ...s.memories].map((p) => p.url))] : []
  }, [play.data])

  // 换会话时勾选回到默认（前 9 张）
  const [picked, setPicked] = useState<{ sid: string; urls: string[] }>()
  const chosen = current && picked?.sid === current.session_id ? picked.urls : photos.slice(0, MAX_PHOTOS)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [topics, setTopics] = useState<string[]>([])
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({})
  const [busy, setBusy] = useState(false)

  const togglePhoto = (url: string) => {
    if (!current) return
    const has = chosen.includes(url)
    if (!has && chosen.length >= MAX_PHOTOS) return toast(`最多选 ${MAX_PHOTOS} 张`)
    setPicked({ sid: current.session_id, urls: has ? chosen.filter((u) => u !== url) : [...chosen, url] })
  }
  const toggleTopic = (t: string) => {
    if (topics.includes(t)) return setTopics(topics.filter((x) => x !== t))
    if (topics.length >= MAX_TOPICS) return toast(`最多选 ${MAX_TOPICS} 个话题`)
    setTopics([...topics, t])
  }

  const submit = async () => {
    if (!current) return
    const e: typeof errors = {}
    if (title.trim().length < 2) e.title = '标题至少 2 个字'
    else if (title.length > MAX_TITLE) e.title = `标题不超过 ${MAX_TITLE} 字`
    if (body.trim().length < 10) e.body = '再多写几句吧，至少 10 个字'
    else if (body.length > MAX_BODY) e.body = `正文不超过 ${MAX_BODY} 字`
    setErrors(e)
    if (e.title || e.body) return
    setBusy(true)
    try {
      const p = await api.createPost({ session_id: current.session_id, title: title.trim(), content: body.trim(), images: chosen, tags: topics })
      toast('发布成功')
      nav(`/post/${p.id}`, { replace: true })
    } catch (err) {
      console.warn('发布笔记失败', err)
      toast(err instanceof ApiError && err.message ? err.message : '发布没成功，检查网络后重试')
    } finally {
      setBusy(false)
    }
  }

  const header = <NavBar title="发布探险笔记" />
  if (me.error)
    return (
      <Page>
        {header}
        <ErrorState message={me.error} hint="需要读取你的完赛记录才能发布。" onRetry={me.reload} />
      </Page>
    )
  if (!me.data)
    return (
      <Page>
        {header}
        <div style={{ padding: 16 }}>
          <Skeleton count={3} height={120} />
        </div>
      </Page>
    )
  if (!current)
    return (
      <Page>
        {header}
        <EmptyState
          mark={<Compass size={36} weight="duotone" />}
          title="还没有可以分享的完赛记录"
          hint="笔记要挂在一场真实走完的探险上：完赛后路线、用时和照片会自动带进来。"
          action={
            <Link to="/create" style={{ textDecoration: 'none' }}>
              <Button size="m">去创建一场探险</Button>
            </Link>
          }
        />
      </Page>
    )

  const tags = [...new Set([...(current.adventure.tags ?? []), ...TOPICS])]
  return (
    <Page bar>
      {header}
      <div className="cy-form">
        <section className="cy-block">
          <h2 className="cy-block__title">
            选择一场探险 <small>只能分享本机完赛的场次</small>
          </h2>
          <div className="cy-pick">
            {done.map((d) => (
              <button key={d.session_id} type="button" className="cy-pick__item" aria-pressed={d.session_id === current.session_id} onClick={() => setSid(d.session_id)}>
                <Img src={d.photos[0] ?? d.adventure.cover} w={140} h={80} />
                <span className="cy-pick__body">
                  <b className="k-ellipsis">{d.adventure.title}</b>
                  <span className="k-muted">
                    {dateShort(d.finished_at)} · {dur(d.elapsed_sec)} · {d.score} 分
                  </span>
                </span>
                {d.session_id === current.session_id ? (
                  <span className="cy-pick__check">
                    <Check size={12} weight="bold" />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </section>

        <section className="cy-block">
          <h2 className="cy-block__title">
            选择照片
            <small>
              已选 {chosen.length}/{Math.min(MAX_PHOTOS, photos.length) || MAX_PHOTOS}
            </small>
          </h2>
          {play.pending && !play.data ? (
            <div className="cy-photos">
              {[0, 1, 2].map((i) => (
                <div key={i} className="k-sk" style={{ aspectRatio: '1' }} />
              ))}
            </div>
          ) : play.error ? (
            <ErrorState message={play.error} onRetry={play.reload} />
          ) : photos.length === 0 ? (
            <p className="cy-note">
              <ImageSquare size={14} /> 这场探险没有拍照记录，发布后会用路线封面作为首图。
            </p>
          ) : (
            <div className="cy-photos">
              {photos.map((url) => {
                const n = chosen.indexOf(url)
                return (
                  <button key={url} type="button" className="cy-photo" aria-pressed={n >= 0} onClick={() => togglePhoto(url)}>
                    <Img src={url} w={120} h={120} />
                    <span className="cy-photo__n">{n >= 0 ? n + 1 : ''}</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="cy-block">
          <input className="cy-input" value={title} maxLength={MAX_TITLE + 10} placeholder="填写标题，会有更多人看到哦" onChange={(e) => setTitle(e.target.value)} />
          <div className="cy-count" data-over={title.length > MAX_TITLE || undefined}>
            {title.length}/{MAX_TITLE}
          </div>
          {errors.title ? <p className="cy-err">{errors.title}</p> : null}
          <div className="cy-sep" />
          <textarea
            className="cy-textarea"
            value={body}
            placeholder={`说说这条「${current.adventure.title}」：哪一关最难、哪里最出片、给后来人的建议……`}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="cy-count" data-over={body.length > MAX_BODY || undefined}>
            {body.length}/{MAX_BODY}
          </div>
          {errors.body ? <p className="cy-err">{errors.body}</p> : null}
        </section>

        <section className="cy-block">
          <h2 className="cy-block__title">
            添加话题 <small>最多 {MAX_TOPICS} 个</small>
          </h2>
          <div className="cy-topic-list">
            {tags.map((t) => (
              <button key={t} type="button" className={`k-chip${topics.includes(t) ? ' k-chip--on' : ''}`} aria-pressed={topics.includes(t)} onClick={() => toggleTopic(t)}>
                #{t}
              </button>
            ))}
          </div>
        </section>
        <p className="cy-note" style={{ textAlign: 'center' }}>
          发布后，你的路线、用时与得分会以「行程档案」展示，其他人可一键开启同款
        </p>
      </div>
      <BottomBar>
        <Button busy={busy} onClick={() => void submit()}>
          {busy ? '发布中…' : '发布笔记'}
        </Button>
      </BottomBar>
    </Page>
  )
}
