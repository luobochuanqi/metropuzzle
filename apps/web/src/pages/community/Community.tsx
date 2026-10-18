import { CaretRight, Fire, MapPin, PencilSimpleLine } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client'
import type { AdventureCard as Card, PostTab } from '../../api/types'
import { AdventureCard } from '../../components/AdventureCard'
import { Button, EmptyState, ErrorState, Img, OfflineBanner, Page, Section, Tabs } from '../../components/ui'
import { lastCity } from '../../lib/local'
import { useAsync } from '../../lib/useAsync'
import { useScrollTop } from '../TabLayout'
import { FallSkeleton, Waterfall } from './PostCard'

const TABS: { key: PostTab; label: string }[] = [
  { key: 'recommend', label: '推荐' },
  { key: 'latest', label: '最新' },
  { key: 'nearby', label: '同城' },
]

export function Component() {
  const [tab, setTab] = useState<PostTab>('recommend')
  const [city] = useState(lastCity.get)
  const posts = useAsync(() => api.posts(tab, tab === 'nearby' ? city : undefined), [tab])
  const shelf = useAsync(() => api.shelf(), [])
  const ranks = useAsync(() => api.rankings('popular'), [])
  useScrollTop(tab)

  const hot = useMemo(() => {
    const seen = new Set<string>()
    const out: Card[] = []
    for (const a of [...(shelf.data?.featured ?? []), ...(shelf.data?.sections.flatMap((s) => s.items) ?? [])]) {
      if (seen.has(a.id)) continue
      seen.add(a.id)
      out.push(a)
    }
    return out.slice(0, 8)
  }, [shelf.data])
  const top3 = ranks.data?.entries.slice(0, 3) ?? []

  return (
    <Page tab white className="cy-page">
      <header className="cy-head">
        <div className="cy-head__row">
          <h1 className="cy-head__title">社区</h1>
          <Link to="/post/new" className="cy-pub">
            <PencilSimpleLine size={18} weight="bold" aria-hidden="true" />
            发布
          </Link>
        </div>
        <div className="cy-head__tabs">
          <Tabs items={TABS} value={tab} onChange={setTab} />
        </div>
      </header>
      <OfflineBanner text="显示的是上次加载的笔记。" />

      {tab === 'recommend' ? (
        <>
          <Section title="热门路线" sub="大家都在走的线" to="/ranks" more="看榜单">
            <div className="cy-hscroll">
              {shelf.pending && !shelf.data
                ? [0, 1].map((i) => <div key={i} className="k-sk cy-route-skeleton" />)
                : hot.map((a) => <AdventureCard key={a.id} a={a} variant="wide" />)}
            </div>
            {shelf.error ? <ErrorState message={shelf.error} onRetry={shelf.reload} /> : null}
          </Section>

          {top3.length ? (
            <Link to="/ranks" className="cy-rankbar">
              <span className="cy-rankbar__main">
                <span className="cy-rankbar__badge">
                  <Fire size={15} weight="fill" aria-hidden="true" />
                  人气榜
                </span>
                <span className="cy-rankbar__text k-ellipsis">TOP1 {top3[0].adventure.title}</span>
              </span>
              <span className="cy-rankbar__covers">
                {top3.map((e, i) => (
                  <span key={e.adventure.id} className="cy-rankbar__cover" data-rank={i + 1}>
                    <Img src={e.adventure.cover} w={28} h={28} radius={14} />
                    <b>{i + 1}</b>
                  </span>
                ))}
              </span>
              <CaretRight size={16} weight="bold" className="k-muted" aria-hidden="true" />
            </Link>
          ) : null}
        </>
      ) : null}

      {tab === 'nearby' ? (
        <div className="cy-city">
          <MapPin size={16} weight="bold" aria-hidden="true" />
          {city} · 同城玩家的探险笔记
        </div>
      ) : null}

      <div className="cy-feed">
        {posts.pending && !posts.data ? <FallSkeleton /> : null}
        {posts.error ? <ErrorState message={posts.error} hint="笔记没加载出来，不影响你开局探险。" onRetry={posts.reload} /> : null}
        {posts.data && posts.data.length === 0 ? (
          <EmptyState
            title={tab === 'nearby' ? `${city}还没有人发笔记` : '还没有探险笔记'}
            hint="完赛后把路线和照片发出来，就是这里的第一篇。"
            action={
              <Link to="/post/new" style={{ textDecoration: 'none' }}>
                <Button size="m">发布第一篇</Button>
              </Link>
            }
          />
        ) : null}
        {posts.data && !posts.pending ? <Waterfall posts={posts.data} /> : null}
      </div>
    </Page>
  )
}
