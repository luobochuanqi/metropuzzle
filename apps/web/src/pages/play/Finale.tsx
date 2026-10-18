// 终局：碎片打乱展示 → 玩家按终局规则拼回口令。答错不阻断：直接给真相与答案，未解出者也能拿到完整揭晓。

import { ArrowRight, SealCheck } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../../api/client'
import { Button, ErrorState, NavBar, Page, Skeleton } from '../../components/ui'
import { useAsync } from '../../lib/useAsync'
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
  /** 服务端返回的终局尾声（一段散文），不是口令本身 */
  const [epilogue, setEpilogue] = useState<string>()
  const [solvedNow, setSolvedNow] = useState(false)
  const [finished, setFinished] = useState(false)

  const data = state.data
  const finale = data?.adventure.finale
  const spec = parseSpec(finale?.answer_spec)
  const done = Boolean(data?.session.finale_done) || finished

  // 解开前按会话固定打乱（刷新不变）；解开后按口令排，口令不一定是路线顺序（金融都市按落成年份排）
  const fragments = useMemo(
    () =>
      (data?.adventure.nodes ?? [])
        .filter((n) => n.kind !== 'final')
        .map((n) => ({ nodeId: n.id, text: data?.reveals[n.id]?.fragment ?? '' })),
    [data],
  )
  const key = finale?.answer || (solvedNow ? answer : '')
  const shown = useMemo(() => (done ? byKey(fragments, key) : shuffled(fragments, sid)), [fragments, done, key, sid])

  useEffect(() => {
    setEpilogue(undefined)
    setFinished(false)
    setAnswer('')
  }, [sid])

  const submit = async () => {
    if (!answer.trim()) {
      setMessage('口令还是空的。先把碎片对应的字填进去。')
      return
    }
    setSubmitting(true)
    setMessage(undefined)
    try {
      const res = await api.finale(sid, answer)
      setFinished(Boolean(res.session.finished_at))
      setEpilogue(res.reveal)
      if (res.correct) setSolvedNow(true)
      else {
        setWrong(true)
        setMessage(res.message || '这次没自己解出来。')
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '没提交上去，网络恢复后重试。')
    } finally {
      setSubmitting(false)
    }
  }

  if (state.error)
    return (
      <Page dark>
        <NavBar title="终局" onBack={() => nav(`/play/${sid}`)} />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Page>
    )
  if (!data)
    return (
      <Page dark>
        <NavBar title="终局" />
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={2} height={160} />
        </div>
      </Page>
    )

  const world = data.adventure.worldview ?? ''
  const truth = epilogue || (world.split(/\n+/).filter(Boolean).pop() ?? world)
  const askInput = Boolean(finale) && !done
  const got = fragments.filter((f) => f.text).length
  const phrase = key || fragments.map((f) => f.text).join('')

  return (
    <Page dark className="fn">
      <div className="fn-glow" aria-hidden="true" />
      <NavBar clear title="终局揭晓" onBack={() => nav(`/play/${sid}`)} />
      <div className="fn-body">
        <p className="fn-kicker">FINALE · {data.adventure.title}</p>
        <h1 className="fn-title">{askInput ? '最后一道门' : '真相大白'}</h1>
        <p className="fn-sub">
          你走过的 {fragments.length} 站留下了 {got} 枚碎片{done ? '。' : '，顺序已经打乱，按终局卡片上的规则把它们拼回去。'}
        </p>

        <div className="fn-frags" data-done={done || undefined}>
          {shown.map((f, i) => (
            <span key={f.nodeId} className="fn-frag" data-missing={f.text ? undefined : ''} style={{ animationDelay: `${i * 120}ms` }}>
              {done ? <small>{i + 1}</small> : null}
              {f.text || '？'}
            </span>
          ))}
        </div>

        {askInput ? (
          <section className="fn-ask">
            <p className="fn-prompt">{finale?.prompt}</p>
            <span className="tp-answer__spec">口令格式 · {finale?.answer_spec || `${spec.length} 位`}</span>
            <div data-shake={wrong || undefined}>
              <AnswerCells
                spec={spec}
                value={answer}
                onChange={setAnswer}
                onSubmit={() => void submit()}
                disabled={submitting}
                marks={wrong ? Object.fromEntries(Array.from({ length: spec.length }, (_, i) => [i, 'wrong' as const])) : undefined}
                autoFocus
              />
            </div>
          </section>
        ) : null}

        {message ? (
          <p className="tp-msg" role="status">
            {message}
          </p>
        ) : null}

        {solvedNow ? (
          <section className="tp-reveal" data-fresh="">
            <span className="tp-reveal__stamp">
              <SealCheck size={34} weight="fill" />
              封存
            </span>
            <p className="tp-reveal__kicker">口令</p>
            <h2 className="tp-reveal__name">{phrase}</h2>
            <p className="tp-reveal__why">这条线不是随便画的，你是自己把它读出来的。</p>
          </section>
        ) : null}

        {!askInput ? (
          <section className="fn-truth">
            <h2>这条线的故事</h2>
            <p>{truth || '这条线的故事正在整理。'}</p>
            {world !== truth ? <details><summary>阅读完整世界观</summary><p>{world}</p></details> : null}
          </section>
        ) : null}
        {!finale ? <p className="tp-note">这次没有隐藏终点，真相就是上面这段，走过的人都看到了。</p> : null}
      </div>

      <div className="tp-dock">
        {askInput ? (
          <Button block variant="warm" busy={submitting} onClick={() => void submit()}>
            {submitting ? '验证中…' : '提交口令'}
          </Button>
        ) : (
          <Button block variant="warm" onClick={() => nav(`/play/${sid}/result`)}>
            查看成绩 <ArrowRight size={16} weight="bold" />
          </Button>
        )}
      </div>
    </Page>
  )
}

/** 按种子确定性洗牌；恰好洗回原序时整体轮转一位，保证不会原样展示 */
function shuffled<T>(xs: T[], seed: string): T[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    const j = h % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out.length > 1 && out.every((x, i) => x === xs[i]) ? [...out.slice(1), out[0]] : out
}

/** 按碎片在口令里出现的位置排序；口令缺失或找不到的碎片保持路线顺序排在后面 */
function byKey<T extends { text: string }>(xs: T[], key: string): T[] {
  const at = (f: T) => {
    const i = f.text ? key.indexOf(f.text) : -1
    return i < 0 ? Infinity : i
  }
  return key ? [...xs].sort((a, b) => at(a) - at(b)) : xs
}
