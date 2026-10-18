// 答题页：实景预览、故事与现场任务分层呈现，底部统一答题。
// 预览图保留模糊，地点真名与碎片仍只在答对后揭晓。

import { ArrowRight, Camera, ChatCircleDots, Lightbulb, MapTrifold, SealCheck, Star } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../../api/client'
import type { AnswerResult, PlayState } from '../../api/types'
import { Button, ErrorState, NavBar, Page, Skeleton, Tag, toast } from '../../components/ui'
import { imgUrl } from '../../lib/img'
import { TASK_MODE } from '../../lib/labels'
import { useAsync } from '../../lib/useAsync'
import { AnswerCells, parseSpec } from './components/AnswerCells'
import { HintLadder } from './components/HintLadder'
import { NpcChat } from './components/NpcChat'
import { TaskModeBody } from './components/TaskModes'
import './play.css'

export function Component() {
  const { sid = '', nodeId = '' } = useParams()
  const nav = useNavigate()
  const state = useAsync(() => api.play(sid), [sid])
  const [live, setLive] = useState<PlayState>()
  const [answer, setAnswer] = useState('')
  const [photo, setPhoto] = useState<File>()
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<AnswerResult>()
  const [error, setError] = useState<string>()
  const [shake, setShake] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const [hintPending, setHintPending] = useState(false)
  const [hintError, setHintError] = useState<string>()
  const [memoryBusy, setMemoryBusy] = useState(false)
  const [npcOpen, setNpcOpen] = useState(false)
  const memoryInput = useRef<HTMLInputElement>(null)

  const data = live ?? state.data
  const node = useMemo(() => data?.adventure.nodes.find((n) => n.id === nodeId), [data, nodeId])
  const checkpoints = (data?.adventure.nodes ?? []).filter((n) => n.kind !== 'final')
  const solved = data?.session.solved_nodes ?? []
  const solvedCount = checkpoints.filter((n) => solved.includes(n.id)).length
  const spec = parseSpec(node?.answer_spec)
  const task = node?.task
  const isPhoto = task?.answer_type === 'photo'
  const isAction = task?.answer_type === 'action'

  // final 的谜题就是终局口令：直接进终局页，不要在这里撞 409
  useEffect(() => {
    if (node?.kind === 'final') nav(`/play/${sid}/finale`, { replace: true })
  }, [node, nav, sid])

  useEffect(() => {
    setAnswer('')
    setPhoto(undefined)
    setResult(undefined)
    setError(undefined)
    setWrong(false)
    setLive(undefined)
  }, [nodeId, sid])

  const hintTexts = data?.hints[nodeId] ?? []

  // 队友可能已在另一台设备领过提示：打开提示面板时拉一次最新状态，直接显示队友看过的正文
  const openHints = () => {
    setHintOpen(true)
    api
      .play(sid)
      .then((fresh) => setLive(fresh))
      .catch(() => {})
  }

  // override：自我声明类任务点按钮时直接把值传进来，setState 来不及反映到闭包
  const submit = async (override?: string) => {
    if (!task || !data) return
    setSubmitting(true)
    setError(undefined)
    setWrong(false)
    try {
      if (isPhoto && !photo) throw new Error('先拍一张或选一张照片。')
      const value = isAction ? override || answer || 'done' : (override ?? answer)
      if (!isPhoto && !value.trim()) throw new Error('答案还是空的，先填一格再提交。')
      const res = isPhoto && photo ? await api.uploadPhoto(sid, nodeId, photo) : await api.answer(sid, nodeId, value)
      setResult(res)
      setLive({ ...data, session: res.session, reveals: res.reveal ? { ...data.reveals, [nodeId]: res.reveal } : data.reveals })
      if (!res.correct) {
        setShake(true)
        setWrong(true)
        window.setTimeout(() => setShake(false), 600)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '没提交上去。答案还在，网络恢复后重试。')
    } finally {
      setSubmitting(false)
    }
  }

  const unlockHint = async () => {
    if (!data) return
    setHintPending(true)
    setHintError(undefined)
    try {
      const res = await api.hint(sid, nodeId)
      const texts = res.hints ?? [...hintTexts.slice(0, res.level - 1), res.text]
      setLive({ ...data, session: res.session, hints: { ...data.hints, [nodeId]: texts } })
    } catch (e) {
      setHintError(e instanceof Error ? e.message : '网络异常')
    } finally {
      setHintPending(false)
    }
  }

  const uploadMemory = async (file: File) => {
    if (!data) return
    setMemoryBusy(true)
    try {
      const s = await api.uploadMemory(sid, nodeId, file)
      setLive({ ...data, session: s })
      toast('已存入拍照记忆，会出现在纪念海报里')
    } catch (e) {
      toast(e instanceof Error ? e.message : '照片没传上去，稍后重试')
    } finally {
      setMemoryBusy(false)
    }
  }

  if (state.error)
    return (
      <Page>
        <NavBar title="线索" onBack={() => nav(`/play/${sid}`)} />
        <ErrorState message={state.error} hint="会话可能已过期。" onRetry={state.reload} />
      </Page>
    )
  if (!data || !node)
    return (
      <Page>
        <NavBar title="线索" onBack={() => nav(`/play/${sid}`)} />
        <div className="k-pad" style={{ paddingTop: 12 }}>
          <Skeleton count={2} height={160} />
        </div>
      </Page>
    )

  const index = Math.max(0, checkpoints.indexOf(node))
  const reveal = result?.reveal ?? data.reveals[nodeId]
  const success = result ? result.correct : solved.includes(node.id)
  const lastStop = Boolean(result?.finished || data.session.finished_at) || solvedCount >= checkpoints.length
  const memories = data.session.memories.filter((m) => m.node_id === nodeId)
  const bg = imgUrl(node.backdrop, 390, 844)
  const showCells = !success && task && !isAction && !isPhoto && task.mode !== 'quiz' && task.mode !== 'gamified'

  return (
    <Page className="tp">
      <div className="tp-bg" style={bg ? { backgroundImage: `url(${bg})` } : undefined} aria-hidden="true" />
      <NavBar
        title={`第 ${index + 1} 章 · 探索线索`}
        onBack={() => nav(`/play/${sid}`)}
        right={
          <>
            <button type="button" className="k-nav__btn" aria-label={data.adventure.npc.name} onClick={() => setNpcOpen(true)}>
              <ChatCircleDots size={20} />
            </button>
            <button type="button" className="k-nav__btn" aria-label="拍照记忆" disabled={memoryBusy} onClick={() => memoryInput.current?.click()}>
              <Camera size={20} />
            </button>
          </>
        }
      />

      <div className="tp-body" data-answer={showCells || undefined}>
        <article className="tp-clue">
          <div className="tp-clue__top">
            <span className="tp-clue__chapter">
              线索 <b className="k-num">{String(index + 1).padStart(2, '0')}</b>
              <small>/ {String(checkpoints.length).padStart(2, '0')}</small>
            </span>
            {task ? (
              <span className="tp-clue__diff" aria-label={`难度 ${task.difficulty}`}>
                {Array.from({ length: 5 }, (_, i) => (
                  <Star key={i} size={12} weight={i < task.difficulty ? 'fill' : 'regular'} />
                ))}
              </span>
            ) : null}
          </div>
          <h1 className="tp-clue__code">{node.title}</h1>
          <div className="tp-clue__tags">
            {task ? <Tag>{TASK_MODE[task.mode]}</Tag> : <Tag>剧情</Tag>}
            {node.zone ?? node.poi?.region ? <Tag tone="gray">{node.zone ?? node.poi?.region}</Tag> : null}
            {node.points ? <Tag tone="gray">+{node.points} 分</Tag> : null}
          </div>
          <div className="tp-clue__story-block">
            <h2 className="tp-section-title">故事线索</h2>
            <p className="tp-clue__story">{node.story}</p>
          </div>
          {memories.length ? (
            <div className="tp-mem">
              {memories.slice(-4).map((m) => (
                <img key={m.url} src={m.url} alt="拍照记忆" />
              ))}
            </div>
          ) : null}
        </article>

        {task && !success ? (
          <div className="tp-task">
            <h2 className="tp-section-title">现场任务</h2>
            <TaskModeBody key={node.id} task={task} node={node} spec={spec} value={answer} setValue={setAnswer} onFile={setPhoto} media={node.media ?? []} challenge={data.session.challenge} />
          </div>
        ) : null}

        {!task && !success ? <p className="tp-note">这一站只需要你到现场看一看，读完故事即可前往下一站。</p> : null}

        {success && reveal ? (
          <section className="tp-reveal" data-fresh={result ? '' : undefined}>
            <span className="tp-reveal__stamp">
              <SealCheck size={34} weight="fill" />
              已破解
            </span>
            <p className="tp-reveal__kicker">这里是</p>
            <h2 className="tp-reveal__name">{reveal.poi_name}</h2>
            {reveal.fragment ? (
              <div className="tp-reveal__frag">
                获得碎片 <b>{reveal.fragment}</b>
              </div>
            ) : null}
            {/* 揭晓故事讲给玩家；rationale 是出题说明，只在没有故事的旧活动里兜底 */}
            {reveal.story ? <p className="tp-reveal__story">{reveal.story}</p> : reveal.rationale ? <p className="tp-reveal__why">{reveal.rationale}</p> : null}
            {isPhoto && result ? (
              <p className="tp-reveal__more">{result.message}</p>
            ) : result?.newly_unlocked.length ? (
              <p className="tp-reveal__more">新解锁 {result.newly_unlocked.length} 站</p>
            ) : null}
          </section>
        ) : null}

        {success && isPhoto && !reveal ? (
          <section className="tp-reveal" data-fresh="">
            <span className="tp-reveal__stamp">
              <SealCheck size={34} weight="fill" />
              {result?.judged ? '已核验' : '已存档'}
            </span>
            <h2 className="tp-reveal__name">{result?.judged ? 'AI 核验通过' : '照片已提交'}</h2>
            <p className="tp-reveal__why">{result?.message ?? '照片进入人工核验队列，可以先去下一站。'}</p>
          </section>
        ) : null}
      </div>

      <div className="tp-dock" data-shake={shake || undefined}>
        {result && !result.correct ? (
          <p className="tp-msg" role="status">
            {result.message || '不对，再想想。'}
            <span>{isPhoto ? '照片还留着，对照这条补拍后再交。' : result.message.includes('未到场') ? '已记录，可以继续作答。' : '答案留在格子里，不用重打；卡住可以看提示。'}</span>
          </p>
        ) : null}
        {error ? (
          <p className="tp-msg" role="alert">
            {error}
          </p>
        ) : null}

        {showCells ? (
          <div className="tp-answer">
            <div className="tp-answer__head">
              <span className="tp-answer__title">你的发现</span>
              <span className="tp-answer__spec">{node.answer_spec ?? `${spec.length} 位`}</span>
            </div>
            <AnswerCells
              spec={spec}
              value={answer}
              onChange={setAnswer}
              onSubmit={() => void submit()}
              disabled={submitting}
              marks={wrong ? Object.fromEntries(Array.from({ length: spec.length }, (_, i) => [i, 'wrong' as const])) : undefined}
            />
          </div>
        ) : null}

        {task && !success ? (
          <div className="tp-dock__acts">
            <button type="button" className="tp-hint" onClick={openHints}>
              <Lightbulb size={18} weight="fill" />
              看提示 <small>{data.session.hints_used[node.id] ?? 0}/{task.hints_count || 4}</small>
            </button>
            {isAction ? (
              <Button
                block
                busy={submitting}
                onClick={() => {
                  setAnswer('done')
                  void submit('done')
                }}
              >
                {task.mode === 'social' ? '我完成了' : '完成声明'}
              </Button>
            ) : (
              <Button block busy={submitting} onClick={() => void submit()}>
                {submitting ? (isPhoto ? 'AI 核验中…' : '提交中…') : isPhoto ? (result && !result.correct ? '重新提交' : '提交照片') : '提交答案'}
              </Button>
            )}
          </div>
        ) : (
          <div className="tp-dock__acts">
            <Button variant="secondary" onClick={() => nav(`/play/${sid}`)}>
              <MapTrifold size={16} /> 地图
            </Button>
            <Button block onClick={() => nav(lastStop ? `/play/${sid}/finale` : `/play/${sid}`)}>
              {lastStop ? '前往终局' : '前往下一站'} <ArrowRight size={16} weight="bold" />
            </Button>
          </div>
        )}
      </div>

      <input
        ref={memoryInput}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void uploadMemory(f)
        }}
      />

      {task ? (
        <HintLadder
          open={hintOpen && !success}
          onClose={() => setHintOpen(false)}
          used={data.session.hints_used[node.id] ?? 0}
          texts={hintTexts}
          maxLevel={task.hints_count || 4}
          pending={hintPending}
          error={hintError}
          onUnlock={() => void unlockHint()}
        />
      ) : null}
      <NpcChat open={npcOpen} onClose={() => setNpcOpen(false)} sid={sid} nodeId={nodeId} npc={data.adventure.npc} />
    </Page>
  )
}
