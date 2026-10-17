// S9 终局揭晓（screens S9）。
//
// 三件事按顺序发生：红线从终点回接起点（反向绘制，视觉上说「这条线是闭合的」）→
// 所有点位名称一次性全部揭示 → 输入口令。答错**不阻断**：直接给真相与答案，
// 未解出者依然得到完整揭晓（design-philosophy §2 第④拍）。
//
// 有 final 节点时本屏是必经之路；无 final 时直接给真相 + 封存。

import { FloppyDisk, LockSimple } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../../api/client'
import { ActionBar } from '../../components/ui/ActionBar'
import { Button } from '../../components/ui/Button'
import { Screen } from '../../components/ui/Screen'
import { ErrorState, Skeleton } from '../../components/ui/States'
import { TopBar } from '../../components/ui/TopBar'
import { useAsync } from '../../lib/useAsync'
import { ExplorationMap } from '../../map/ExplorationMap'
import { AnswerCells, parseSpec } from './components/AnswerCells'
import './play.css'

export function Component() {
  const { sid = '' } = useParams()
  const nav = useNavigate()
  const state = useAsync(() => api.play(sid), [sid])
  const [answer, setAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState<string>()
  const [wrong, setWrong] = useState(false)
  const [revealed, setRevealed] = useState<string>()
  const [sealed, setSealed] = useState(false)
  const [finished, setFinished] = useState(false)

  const data = state.data
  const finale = data?.adventure.finale
  const spec = parseSpec(finale?.answer_spec)
  const done = Boolean(data?.session.finale_done) || finished

  // 碎片按节点路线顺序排，缺口一眼可见（screens S9）
  const fragments = useMemo(
    () =>
      (data?.adventure.nodes ?? [])
        .filter((n) => n.kind !== 'final')
        .map((n) => ({ nodeId: n.id, text: data?.reveals[n.id]?.fragment ?? '' })),
    [data],
  )

  useEffect(() => {
    setRevealed(undefined)
    setFinished(false)
    setAnswer('')
  }, [sid])

  const submit = useCallback(async () => {
    if (!answer.trim()) {
      setMessage('口令还是空的。先把碎片对应的字填进去。')
      return
    }
    setSubmitting(true)
    setMessage(undefined)
    try {
      const res = await api.finale(sid, answer)
      setFinished(Boolean(res.session.finished_at))
      setRevealed(res.reveal)
      if (res.correct) {
        setSealed(true)
      } else {
        // 不设失败态：答错就把真相与答案一起给出来（screens S9）
        setWrong(true)
        setMessage(res.message || '这次没自己解出来。')
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '没提交上去，网络恢复后重试。')
    } finally {
      setSubmitting(false)
    }
  }, [answer, sid])

  if (state.error) {
    return (
      <Screen surface="paper">
        <TopBar title="终局" onBack={() => nav(`/play/${sid}`)} />
        <div className="u-page" style={{ paddingTop: 20 }}>
          <ErrorState message={state.error} onRetry={state.reload} />
        </div>
      </Screen>
    )
  }

  if (!data) {
    return (
      <Screen surface="paper">
        <TopBar title="终局" noBack />
        <div className="u-page" style={{ paddingTop: 20 }}>
          <Skeleton count={2} height={140} />
        </div>
      </Screen>
    )
  }

  const world = data.adventure.worldview ?? ''
  const truth = world.split(/\n+/).filter(Boolean).pop() ?? world
  const askInput = Boolean(finale) && !done

  return (
    <Screen surface="paper">
      <div className="play-finale">
        <div className="play-finale__map">
          {/* 终局态：点位名称全部揭示，红线走到终点收束；答对后整屏被火漆压住 */}
          <ExplorationMap adventure={data.adventure} mode="unfolded" session={data.session} />
        </div>
        <div className="play-finale__topbar">
          <TopBar title="终局揭晓" onBack={() => nav(`/play/${sid}`)} />
        </div>

        <div className="play-finale__body">
          <h1 className="play-finale__truth">{truth || '这条线的故事正在整理。'}</h1>
          {world !== truth ? (
            <details className="play-story play-finale__world">
              <summary>这条线的故事</summary>
              <p className="u-story">{world}</p>
            </details>
          ) : null}
          <p className="u-label">
            你走过的 {fragments.length} 处，把这条线串成了一个闭合的形状。下面是每一处留下的碎片。
          </p>

          <div className="play-finale__frags">
            {fragments.map((f) => (
              <span className="play-frag" key={f.nodeId} data-missing={f.text ? undefined : '1'}>
                {f.text || '？'}
              </span>
            ))}
          </div>

          {askInput ? (
            <>
              <p className="u-story">{finale?.prompt}</p>
              <p className="play-answer-spec">
                需要交：{finale?.answer_spec || `${spec.length} 位口令`}
              </p>
              <div className="play-submit">
                <AnswerCells
                  spec={spec}
                  value={answer}
                  onChange={setAnswer}
                  onSubmit={() => void submit()}
                  disabled={submitting}
                  marks={
                    wrong
                      ? Object.fromEntries(Array.from({ length: spec.length }, (_, i) => [i, 'wrong' as const]))
                      : undefined
                  }
                  autoFocus
                />
              </div>
            </>
          ) : null}

          {message ? (
            <div className="play-result play-result--note" role="status">
              <strong>{message}</strong>
              {revealed ? (
                <span className="u-label">
                  口令是「{revealed}」。出题思路就在这条线上：每一处各给你一个字，最后拼成它。
                </span>
              ) : null}
            </div>
          ) : null}

          {revealed && !message ? (
            <div className="play-reveal" data-fresh="1">
              <span className="play-reveal__stamp" aria-hidden="true" />
              <p className="u-micro">火漆封存</p>
              <h2 className="play-reveal__name">{revealed}</h2>
              <p className="u-story" style={{ margin: 0 }}>
                这条线不是随便画的。你是自己把它读出来的。
              </p>
            </div>
          ) : null}

          {!finale ? <p className="u-note">这次没有隐藏终点。真相就是上面这段，走过的人都看到了。</p> : null}
        </div>
      </div>

      {sealed ? (
        <button className="play-wax" aria-label="揭晓" onClick={() => setSealed(false)}>
          <span className="play-wax__seal">
            <span className="play-wax__glyph">封</span>
          </span>
          <span className="play-wax__tip">点任意处揭晓</span>
        </button>
      ) : null}

      <ActionBar note={askInput ? '答错也不阻断：真相与答案会一并给你。' : undefined}>
        {askInput ? (
          <Button busy={submitting} onClick={() => void submit()}>
            {submitting ? '提交中' : '提交口令'}
          </Button>
        ) : (
          <>
            <Button variant="secondary" disabled={!revealed} onClick={() => nav(`/play/${sid}`)}>
              <LockSimple size={16} weight="bold" style={{ marginRight: 6, verticalAlign: -3 }} />
              再看一眼地图
            </Button>
            <Button onClick={() => nav(`/play/${sid}/result`)}>
              <FloppyDisk size={16} weight="bold" style={{ marginRight: 6, verticalAlign: -3 }} />
              封存我的探险
            </Button>
          </>
        )}
      </ActionBar>
    </Screen>
  )
}
