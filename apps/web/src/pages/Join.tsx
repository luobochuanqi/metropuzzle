import { CircleNotch, UsersThree, WarningCircle } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client'
import { Button, NavBar, Page } from '../components/ui'
import './shell.css'

type State = { kind: 'working' } | { kind: 'failed'; message: string }

/** 组队落地：凭邀请链接里的 token 拿到写权限，随后直接进游玩 */
export function Component() {
  const { sid = '' } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [state, setState] = useState<State>({ kind: 'working' })
  const [nonce, setNonce] = useState(0)
  const token = params.get('t') ?? ''

  useEffect(() => {
    let alive = true
    if (!sid) {
      setState({ kind: 'failed', message: '这条邀请链接缺了会话编号，让发起的人重新发一次。' })
      return
    }
    setState({ kind: 'working' })
    api.joinSession(sid, token).then(
      () => {
        if (alive) nav(`/play/${sid}`, { replace: true })
      },
      (e: unknown) => {
        console.warn('加入队伍失败', e)
        if (alive) setState({ kind: 'failed', message: e instanceof Error && e.message ? e.message : '加入失败，检查网络后重试。' })
      },
    )
    return () => {
      alive = false
    }
  }, [sid, token, nav, nonce])

  const working = state.kind === 'working'
  return (
    <Page white>
      <NavBar title="加入队伍" onBack={() => nav('/', { replace: true })} />
      <div className="jn">
        <span className="jn-icon" data-failed={!working || undefined}>
          {working ? <UsersThree size={40} weight="duotone" /> : <WarningCircle size={40} weight="duotone" />}
        </span>
        <h1>{working ? '正在加入队伍' : '没加入进去'}</h1>
        <p>{working ? '队友的进度会直接同步过来，你们站在同一张地图上。' : state.message}</p>
        {working ? (
          <CircleNotch size={24} className="jn-spin" />
        ) : (
          <div className="jn-acts">
            <Button block onClick={() => setNonce((n) => n + 1)}>
              重试
            </Button>
            <Button block variant="secondary" onClick={() => nav('/', { replace: true })}>
              先去首页看看
            </Button>
          </div>
        )}
      </div>
    </Page>
  )
}
