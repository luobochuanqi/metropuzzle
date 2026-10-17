import { HandsClapping, ImageSquare, ShareNetwork } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import type { ShareCard } from '../api/types'
import { AdventureCard } from '../components/AdventureCard'
import { PosterSheet } from '../components/PosterSheet'
import { BottomBar, Button, ErrorState, Img, NavBar, Page, Section, Skeleton, Tag } from '../components/ui'
import { CityMap, type MapLine, type MapMarker } from '../map/CityMap'
import { dur } from '../lib/labels'
import { shareLink } from '../lib/share'
import { useAsync } from '../lib/useAsync'
import './shell.css'

/** 分享落地：先看他的战绩，再看这条线本身，最后才是入口 */
export function Component() {
  const { sid = '' } = useParams()
  const card = useAsync(() => api.share(sid), [sid])
  if (card.data) return <Landing card={card.data} />
  return (
    <Page>
      <NavBar title="探险战绩" />
      {card.error ? (
        <ErrorState message={card.error} hint="这条分享可能已失效，或者链接不完整。" onRetry={card.reload} />
      ) : (
        <>
          <div className="k-sk" style={{ height: 320, borderRadius: 0 }} />
          <div style={{ padding: 16 }}>
            <Skeleton count={2} height={120} />
          </div>
        </>
      )}
    </Page>
  )
}

function Landing({ card }: { card: ShareCard }) {
  const nav = useNavigate()
  const [poster, setPoster] = useState(false)
  const { session: s, adventure: a } = card
  const hints = Object.values(s.hints_used).reduce((x, y) => x + y, 0)
  const { markers, lines } = useMemo(() => {
    const markers: MapMarker[] = card.stops.map((p, i) => ({ id: `${i}`, lng: p.lng, lat: p.lat, index: i + 1, label: p.name, state: 'done' }))
    const coords = card.footprint.length >= 2 ? card.footprint : card.stops.map((p) => [p.lng, p.lat] as [number, number])
    const lines: MapLine[] = coords.length >= 2 ? [{ id: 'fp', coords, color: '#FF6A1A' }] : []
    return { markers, lines }
  }, [card])
  const photos = card.photos.length ? card.photos : card.stops.flatMap((p) => (p.image ? [p.image] : []))

  return (
    <Page bar>
      <NavBar clear title={`${s.team_name} 的探险战绩`} />
      <Img src={photos[0] ?? a.cover} w={390} h={340} className="sh-hero">
        <div className="sh-hero__cap">
          <Tag tone="glass">{s.team_name} 的探险战绩</Tag>
          <h1>{a.title}</h1>
          <span>
            {a.city} · {a.region} · {a.theme}
          </span>
        </div>
      </Img>

      <div className="sh-body">
        <div className="sh-stats">
          <div>
            <b className="k-num">{dur(s.elapsed_sec)}</b>
            <small>用时</small>
          </div>
          <div>
            <b className="k-num">
              {s.solved_nodes.length}/{a.node_count}
            </b>
            <small>解开谜题</small>
          </div>
          <div>
            <b className="k-num">{s.score}</b>
            <small>得分</small>
          </div>
          <div>
            <b className="k-num">{card.rank ? `#${card.rank}` : hints}</b>
            <small>{card.rank ? '疾风榜' : '用提示'}</small>
          </div>
        </div>

        {markers.length || lines.length ? (
          <Section title="TA 走过的路线" sub={`${card.stops.length} 站 · ${a.distance_km} km`}>
            <div className="sh-map">
              <CityMap city={a.city} markers={markers} lines={lines} interactive={false} padding={{ top: 50, bottom: 24, left: 36, right: 36 }} />
            </div>
          </Section>
        ) : null}

        {photos.length > 1 ? (
          <Section title="途中实拍">
            <div className="sh-photos">
              {photos.slice(0, 9).map((p, i) => (
                <Img key={`${p}-${i}`} src={p} w={120} h={150} radius={10} />
              ))}
            </div>
          </Section>
        ) : null}

        <Section title="这条探险本身" sub="同一张地图，等你来破">
          <AdventureCard a={a} variant="row" />
        </Section>
      </div>

      <BottomBar
        side={
          <>
            <button type="button" className="sh-act" onClick={() => setPoster(true)}>
              <ImageSquare size={22} />
              <span>海报</span>
            </button>
            <button type="button" className="sh-act" onClick={() => void shareLink(`${s.team_name} 走完了「${a.title}」`)}>
              <ShareNetwork size={22} />
              <span>分享</span>
            </button>
          </>
        }
      >
        <Button variant="warm" onClick={() => nav(`/a/${a.id}`)}>
          <HandsClapping size={18} weight="bold" />
          我也要玩
        </Button>
      </BottomBar>
      {poster ? <PosterSheet sessionId={s.id} open onClose={() => setPoster(false)} /> : null}
    </Page>
  )
}
