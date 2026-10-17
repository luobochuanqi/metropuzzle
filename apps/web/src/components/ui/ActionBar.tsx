import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** 印章下方的一行说明，如「盖章后条件不可修改」 */
  note?: ReactNode
}

/** 吸底行动条：72px + safe-area。有行动条的屏不出现 tab bar（screens §0.2） */
export function ActionBar({ children, note }: Props) {
  return (
    <div className="u-actionbar">
      <div className="u-actionbar__inner">{children}</div>
      {note ? <div className="u-actionbar__note u-label">{note}</div> : null}
    </div>
  )
}
