import { CompassRose } from '@phosphor-icons/react'
import { useNavigate } from 'react-router'
import { Button, NavBar, Page } from '../components/ui'
import './shell.css'

export function Component() {
  const nav = useNavigate()
  return (
    <Page white>
      <NavBar title="" />
      <div className="nf">
        <span className="nf-mark">
          <CompassRose size={56} weight="duotone" />
          <b className="k-num">404</b>
        </span>
        <h1>这条路走岔了</h1>
        <p>页面不存在。可能是链接被截断，或者内容已经下架。</p>
        <div className="nf-acts">
          <Button block onClick={() => nav('/', { replace: true })}>
            回到首页
          </Button>
          <Button block variant="secondary" onClick={() => nav('/community', { replace: true })}>
            去社区逛逛
          </Button>
        </div>
      </div>
    </Page>
  )
}
