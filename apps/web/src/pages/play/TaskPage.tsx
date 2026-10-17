// S7 任务交互页 + S8 提示阶梯抽屉。
//
// 跨域规则（screens §7.0）：读题在纸境，用户第一次触碰输入区时纸面压上蓝图台面，
// 一次转场后不再来回切。转场不阻断输入 —— 切的时候键盘直接起来。

import { ArrowRight, CaretDown, Lightbulb, Question } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api } from '../../api/client'
import type { AnswerResult, PlayState, Reveal } from '../../api/types'
import { ActionBar } from '../../components/ui/ActionBar'
import { Button } from '../../components/ui/Button'
import { Screen } from '../../components/ui/Screen'
import { ErrorState, Skeleton } from '../../components/ui/States'
import { TopBar } from '../../components/ui/TopBar'
import { useAsync } from '../../lib/useAsync'
import { AnswerCells, parseSpec } from './components/AnswerCells'
import { HintLadder } from './components/HintLadder'
import { TaskModeBody } from './components/TaskModes'
import { ProgressCompass } from './components/ProgressCompass'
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
  const [marks, setMarks] = useState<Record<number, 'wrong' | 'doubt'>>()
  const [crossed, setCrossed] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const [hintPending, setHintPending] = useState(false)
  const [hintError, setHintError] = useState<string>()
  const [hintTexts, setHintTexts] = useState<string[]>([])

  const data = live ?? state.data
  const isFinalNode = data?.adventure.nodes.find((n) => n.id === nodeId)?.kind === 'final'
  const node = useMemo(() => data?.adventure.nodes.find((n) => n.id === nodeId), [data, nodeId])
  const checkpoints = (data?.adventure.nodes ?? []).filter((n) => n.kind !== 'final')
  const solved = data?.session.solved_nodes ?? []
  const solvedIndex = checkpoints.filter((n) => solved.includes(n.id)).length
  const spec = parseSpec(node?.answer_spec)
  const task = node?.task
  const isPhoto = task?.answer_type === 'photo'
  const isAction = task?.answer_type === 'action'
  const reveal: Reveal | undefined = data?.reveals[nodeId]

  // final 的谜题就是终局口令：直接进 S9，不要在任务页撞 409
  useEffect(() => {
    if (isFinalNode) nav(`/play/${sid}/finale`, { replace: true })
  }, [isFinalNode, nav, sid])

  useEffect(() => {
    setAnswer('')
    setPhoto(undefined)
    setResult(undefined)
    setError(undefined)
    setMarks(undefined)
    setCrossed(false)
    setLive(undefined)
  }, [nodeId, sid])

  // 队友在同会话里可能已经答过这一处：进入时回显已有揭示
  useEffect(() => {
    setHintTexts(data?.hints[nodeId] ?? [])
  }, [data, nodeId])

  const onEnterSubmit = useCallback(() => setCrossed(true), [])

  // override：自我声明类任务（social / experience）点按钮时先要落到 'done'，
  // 而 setState 不会立刻反映到闭包里，所以调用方直接把值传进来
  const submit = useCallback(async (override?: string) => {
    if (!task) return
    setSubmitting(true)
    setError(undefined)
    setMarks(undefined)
    try {
      if (isPhoto) {
        if (!photo) throw new Error('先拍一张或选一张照片。')
        const res = await api.uploadPhoto(sid, nodeId, photo)
        setResult(res)
        setLive((prev) => (prev ? { ...prev, session: res.session } : prev))
        return
      }
      const value = isAction ? override || answer || 'done' : (override ?? answer)
      if (!value.trim()) throw new Error('答案还是空的。先填一格再提交。')
      const res = await api.answer(sid, nodeId, value)
      setResult(res)
      setLive((prev) => (prev ? { ...prev, session: res.session } : prev))
      if (!res.correct) {
        setShake(true)
        window.setTimeout(() => setShake(false), 600)
        setMarks(Object.fromEntries(spec.length > 0 ? Array.from({ length: spec.length }, (_, i) => [i, 'wrong' as const]) : []))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '没提交上去。答案还在，网络恢复后重试。')
    } finally {
      setSubmitting(false)
    }
  }, [answer, isAction, isPhoto, nodeId, photo, sid, spec.length, task])

  const unlockHint = useCallback(async () => {
    setHintPending(true)
    setHintError(undefined)
    try {
      const res = await api.hint(sid, nodeId)
      setHintTexts((prev) => {
        const next = [...prev]
        next[res.level - 1] = res.text
        return next
      })
      setLive((prev) => (prev ? { ...prev, session: res.session } : prev))
    } catch (e) {
      setHintError(e instanceof Error ? e.message : '')
    } finally {
      setHintPending(false)
    }
  }, [nodeId, sid])

  if (state.error) {
    return (
      <Screen surface="paper">
        <TopBar title="任务" onBack={() => nav(`/play/${sid}`)} />
        <div className="u-page" style={{ paddingTop: 20 }}>
          <ErrorState message={state.error} hint="会话可能已过期。" onRetry={state.reload} />
        </div>
      </Screen>
    )
  }

  if (!data || !node) {
    return (
      <Screen surface="paper">
        <TopBar title="任务" onBack={() => nav(`/play/${sid}`)} />
        <div className="u-page" style={{ paddingTop: 20 }}>
          <Skeleton count={2} height={120} />
        </div>
      </Screen>
    )
  }

  const already = solved.includes(node.id)
  const shown = result ?? (already && reveal ? { correct: true, message: '', newly_unlocked: [], finished: false, session: data.session, reveal } : undefined)
  const success = shown?.correct === true

  return (
    <Screen surface={crossed || success ? 'blueprint' : 'paper'}>
      <TopBar
        title={`第 ${Math.max(1, checkpoints.indexOf(node) + 1)} 处 · ${node.title}`}
        onBack={() => nav(`/play/${sid}`)}
        right={<ProgressCompass total={checkpoints.length} done={solvedIndex} mode="compact" />}
      />

      <div className="u-page play-task__page">
        {task ? (
          <TaskModeBody
            task={task}
            node={node}
            spec={spec}
            value={answer}
            setValue={setAnswer}
            onEnterSubmit={onEnterSubmit}
            onFile={setPhoto}
            media={node.media ?? []}
          />
        ) : (
          <>
            <p className="u-note">这一处只需要你看，不需要作答。</p>
            <p className="u-story">{node.story}</p>
          </>
        )}

        {task ? (
          <>
            <div>
              <p className="play-answer-spec">
                需要交：{node.answer_spec ?? (isPhoto ? '1 张照片' : isAction ? '完成声明' : `${spec.length} 位`)}
                {task.difficulty ? ` · 难度 ${task.difficulty}` : ''}
              </p>
              {/* 故事前置：先读故事再读题（PRD 5.1.3），折叠起来不占版面 */}
              <details className="play-story" open>
                <summary>
                  点位故事
                  <CaretDown size={14} weight="bold" />
                </summary>
                <p className="u-story">{node.story}</p>
              </details>
            </div>

            {success && shown?.reveal ? (
              <div className="play-reveal" data-fresh={result ? '1' : undefined}>
                <span className="play-reveal__stamp" aria-hidden="true" />
                <p className="u-micro">红线在这里收了一个结</p>
                <h2 className="play-reveal__name">{shown.reveal.poi_name}</h2>
                <p className="u-story" style={{ margin: 0 }}>
                  {shown.reveal.rationale}
                </p>
                {shown.reveal.fragment ? (
                  <span className="play-reveal__frag">
                    碎片 · {shown.reveal.fragment}
                  </span>
                ) : null}
              </div>
            ) : null}

            {shown && !shown.correct ? (
              <div className={`play-result play-result--${shown.message.includes('未到场') ? 'note' : 'bad'}`} role="status">
                <strong>{shown.message || '不对，再想想。'}</strong>
                <span className="u-label">{shown.message.includes('未到场') ? '已记录。可以继续作答其他点位。' : '想不起来可以看提示。答案留在格子里，不用重打。'}</span>
              </div>
            ) : null}

            {shown?.correct && isPhoto ? (
              <div className="play-result play-result--note" role="status">
                <strong>已存档 · 待人审</strong>
                <span className="u-label">照片进了核验队列。现在看不到「已验证」这种字，我们看到就不写。</span>
              </div>
            ) : null}

            {error ? (
              <div className="play-result play-result--bad" role="alert">
                <strong>{error}</strong>
                <button className="play-linkbtn" onClick={() => void submit()}>
                  重试
                </button>
              </div>
            ) : null}

            {/* 答案格与提交只出现在需要交东西的模式；读题与提交是两个材质域（§7.0） */}
            {!success && !isAction && !isPhoto && task.mode !== 'quiz' && task.mode !== 'gamified' ? (
              <div className="play-submit" data-shake={shake ? '1' : undefined}>
                <AnswerCells
                  spec={spec}
                  value={answer}
                  onChange={setAnswer}
                  onSubmit={() => void submit()}
                  onFocus={onEnterSubmit}
                  disabled={submitting}
                  marks={marks}
                  autoFocus
                />
              </div>
            ) : null}

            {!success ? (
              <div className="play-sheet__acts">
                <button className="u-chip" onClick={() => setHintOpen(true)}>
                  <Lightbulb size={15} weight="bold" />
                  提示
                </button>
                <button className="u-chip" onClick={() => setHintOpen(true)}>
                  <Question size={15} weight="bold" />
                  我怎么找？
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {success ? (
          <p className="u-note">
            答对了。{result?.newly_unlocked.length ? `新解锁了 ${result.newly_unlocked.length} 处。` : ''}
            {result?.finished ? '整趟走完了。' : ''}
          </p>
        ) : null}
      </div>

      {task && !success ? (
        <ActionBar>
          {isAction ? (
            <Button
              busy={submitting}
              onClick={() => {
                setAnswer('done')
                onEnterSubmit()
                void submit('done')
              }}
            >
              {task.mode === 'social' ? '我完成了' : '完成声明'}
            </Button>
          ) : (
            <Button busy={submitting} onClick={() => void submit()}>
              {submitting ? '提交中' : isPhoto ? '提交照片' : '提交'}
            </Button>
          )}
        </ActionBar>
      ) : (
        <ActionBar>
          <Button variant="secondary" onClick={() => nav(`/play/${sid}`)}>
            看地图
          </Button>
          <Button
            onClick={() =>
              nav(
                data.session.finished_at || solvedIndex >= checkpoints.length
                  ? `/play/${sid}/finale`
                  : `/play/${sid}`,
              )
            }
          >
            去下一处
            <ArrowRight size={16} weight="bold" style={{ marginLeft: 6, verticalAlign: -3 }} />
          </Button>
        </ActionBar>
      )}

      {task && !success ? (
        <HintLadder
          open={hintOpen}
          onClose={() => setHintOpen(false)}
          nodeId={node.id}
          used={(data.session.hints_used[node.id] ?? 0)}
          texts={hintTexts}
          maxLevel={task.hints_count || 4}
          pending={hintPending}
          error={hintError}
          onUnlock={() => void unlockHint()}
          onRetry={() => void unlockHint()}
        />
      ) : null}
    </Screen>
  )
}
