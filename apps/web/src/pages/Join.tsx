import { UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import { Button, PaperCard, Screen } from '../components/ui'

type State = { kind: 'working' } | { kind: 'failed'; message: string }

/** 组队落地：凭邀请链接里的 token 拿到写权限，随后直接进游玩 */
export function Component() {
  const { sid = '' } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [state, setState] = useState<State>({ kind: 'working' })
  const token = params.get('t') ?? ''

  useEffect(() => {
    let alive = true
    if (!sid) {
      setState({ kind: 'failed', message: '这条邀请链接缺了会话编号，让发起的人重新发一次。' })
      return
    }
    api.joinSession(sid, token).then(
      () => {
        if (alive) nav(`/play/${sid}`, { replace: true })
      },
      (e: unknown) => {
        if (alive) setState({ kind: 'failed', message: e instanceof Error ? e.message : '加入失败，检查网络后重试。' })
      },
    )
    return () => {
      alive = false
    }
  }, [sid, token, nav])

  return (
    <Screen>
      <div className="u-page" style={{ justifyContent: 'center' }}>
        <PaperCard torn className="u-col" style={{ padding: 24, gap: 14, marginTop: 80 }}>
          <UsersThree size={32} weight="bold" style={{ color: 'var(--accent)' }} />
          <h1 className="u-title-2">{state.kind === 'working' ? '正在加入队伍' : '没加入进去'}</h1>
          <p className="u-label" style={{ margin: 0 }}>
            {state.kind === 'working'
              ? '队友的进度会直接同步过来，你已经站在同一张地图上了。'
              : state.message}
          </p>
          {state.kind === 'failed' ? (
            <Button block onClick={() => nav('/', { replace: true })}>
              先去看看别的探险
            </Button>
          ) : null}
        </PaperCard>
      </div>
    </Screen>
  )
}
