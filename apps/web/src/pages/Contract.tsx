import { Clock, DiceFive, MapPin, PersonSimpleWalk, ShieldCheck } from '@phosphor-icons/react'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import type { Session } from '../api/types'
import { Button, ErrorState, Img, NavBar, Page, Skeleton, Stepper, Tag } from '../components/ui'
import { formatLabel, randomTeamName } from '../lib/labels'
import { settings } from '../lib/local'
import { useAsync } from '../lib/useAsync'
import { Unfold } from '../map/Unfold'
import './contract.css'

const TERMS = [
  '遵守交通规则，过街走斑马线，夜间结伴而行。',
  '尊重场所秩序：不攀爬、不打扰正常营业，拍照不入私宅。',
  '线索只在本队内流通，不在社区剧透答案。',
  '答案只在现场：所有谜底都来自实地可见的物件。',
]

/** 签约：队名 + 人数 + 条款 → 火漆盖章开局 → 地图展开 → 进入游玩 */
export function Component() {
  const { id = '' } = useParams()
  const [search] = useSearchParams()
  const fromPost = search.get('from_post') ?? undefined
  const eventId = search.get('event') ?? undefined
  const nav = useNavigate()
  const adv = useAsync(() => api.adventure(id), [id])
  const [team, setTeam] = useState(randomTeamName)
  const [size, setSize] = useState(2)
  const [agreed, setAgreed] = useState(true)
  const [stamping, setStamping] = useState(false)
  const [error, setError] = useState<string>()
  const [session, setSession] = useState<Session>()

  const a = adv.data

  const sign = async () => {
    if (!a || stamping) return
    if (!agreed) {
      setError('请先勾选同意探险条款。')
      return
    }
    setStamping(true)
    setError(undefined)
    try {
      // 印章落下的动效与开局请求并行：至少压满 900ms，请求快也不吞掉仪式感
      const [s] = await Promise.all([
        api.createSession(a.id, team.trim() || randomTeamName(), size, fromPost, eventId),
        new Promise((r) => window.setTimeout(r, 900)),
      ])
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (settings.get().skipUnfold || reduced) nav(`/play/${s.id}`, { replace: true })
      else setSession(s)
    } catch (e) {
      setStamping(false)
      setError(e instanceof Error ? e.message : '签约没成功，检查网络后重试。')
    }
  }

  if (session && a) return <Unfold adventure={a} session={session} onDone={() => nav(`/play/${session.id}`, { replace: true })} />

  const stops = a?.nodes.filter((n) => n.kind === 'checkpoint').length ?? 0

  return (
    <Page bar className="ct">
      <NavBar title="签署探险契约" />
      {adv.error ? <ErrorState message={adv.error} hint="活动仍在，重试一次即可。" onRetry={adv.reload} /> : null}
      {!a && !adv.error ? (
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={2} height={160} />
        </div>
      ) : null}
      {a ? (
        <>
          <div className="ct-head k-card">
            <Img src={a.cover} w={96} h={96} radius={10} className="ct-head__img" />
            <div className="ct-head__main">
              <div className="ct-head__title k-clamp2">{a.title}</div>
              <div className="k-row" style={{ gap: 4, flexWrap: 'wrap' }}>
                <Tag tone="brand">{formatLabel(a.format)}</Tag>
                <Tag tone="gray">{a.region}</Tag>
              </div>
              <div className="ct-head__meta">
                <span>
                  <Clock size={13} /> {a.duration_hours}h
                </span>
                <span>
                  <PersonSimpleWalk size={13} /> {a.distance_km} km
                </span>
                <span>
                  <MapPin size={13} /> {stops} 站
                </span>
              </div>
            </div>
          </div>

          <div className="ct-paper">
            <div className="ct-paper__title">探险契约</div>
            <div className="ct-paper__sub">No. {a.id.slice(-6).toUpperCase()} · 城境探秘</div>
            <p className="ct-paper__lead">
              立约人自愿踏上「{a.title}」之路，按线索寻访 {stops} 处城市角落，于终点解开最后的口令。
            </p>

            <label className="ct-field">
              <span>队伍名称</span>
              <span className="ct-input">
                <input value={team} maxLength={16} onChange={(e) => setTeam(e.target.value)} placeholder="给你的队伍起个名字" />
                <button type="button" aria-label="随机队名" onClick={() => setTeam(randomTeamName())}>
                  <DiceFive size={20} />
                </button>
              </span>
            </label>
            <div className="ct-field ct-field--row">
              <span>出发人数</span>
              <Stepper value={size} min={1} max={8} unit="人" onChange={setSize} />
            </div>

            <ol className="ct-terms">
              {TERMS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
            <label className="ct-agree">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <ShieldCheck size={16} weight="fill" />
              我已阅读并同意以上探险条款
            </label>
            {error ? <p className="ct-error">{error}</p> : null}
          </div>
          <p className="ct-foot k-muted">盖章后生成你的专属地图；队友可在游玩页通过邀请链接加入同一份契约。</p>
        </>
      ) : null}

      <div className="k-bar ct-bar">
        <button type="button" className="ct-seal" data-press={stamping || undefined} disabled={!a || stamping} onClick={() => void sign()} aria-label="盖章签约">
          <span className="ct-seal__wax">约</span>
        </button>
        <div className="k-bar__main">
          <Button variant="warm" busy={stamping} disabled={!a} onClick={() => void sign()}>
            {stamping ? '正在压制火漆…' : '按下火漆 · 签约出发'}
          </Button>
        </div>
      </div>
      {stamping ? <div className="ct-stamp" aria-hidden="true"><span>约</span></div> : null}
    </Page>
  )
}
