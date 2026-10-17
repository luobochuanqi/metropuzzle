import { CompassRose } from '@phosphor-icons/react'
import { Link } from 'react-router'
import { Button, PaperCard, Screen } from '../components/ui'

export function Component() {
  return (
    <Screen>
      <div className="u-page" style={{ justifyContent: 'center' }}>
        <PaperCard torn className="u-col" style={{ padding: 24, gap: 16, marginTop: 64 }}>
          <CompassRose size={32} weight="bold" style={{ color: 'var(--accent)' }} />
          <h1 className="u-title-2">这条路走岔了</h1>
          <p className="u-label" style={{ margin: 0 }}>
            这个地址不对应任何一条探险。可能是链接被截断了，或者活动已经下架。
          </p>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <Button block>回到货架</Button>
          </Link>
        </PaperCard>
      </div>
    </Screen>
  )
}
