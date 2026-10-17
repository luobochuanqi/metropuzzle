// <AnswerCell> 答案格（design-system §6.4）：全部谜题的统一提交面。
// 自动前进焦点、退格回退、粘贴整串自动分配、Enter 提交。
// 不做正则实时拦截 —— 汉字/字母混合的题面会让正则误伤，改为提交后校验并标格。
//
// 格数由 answer_spec 决定，而 answer_spec 本身就是最重要的一条可用性设计：
// 玩家第一眼就知道要交什么（screens §7.1）。
//
// 设计上刻意**不保留本地字符副本**：字符只有一个来源（父组件的 value），格子是它的投影。
// 两份状态在「输入法一次提交一个词」「快速连打」这类批量输入下必然互相覆盖：
// 焦点推进、setState、父级回写三者时序交错，就会丢字。

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export type CellKind = 'hanzi' | 'alpha' | 'digit' | 'mixed'

export interface Spec {
  length: number
  kind: CellKind
}

const CN_NUM: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/**
 * 从 answer_spec 解析格数与字符类。语料里真实出现两种写法：
 * 「6 个汉字」「2 个汉字」（seed 数据主流）与「4 位 · 汉字」（设计文档）；数字也可能是中文。
 * 解析失败才回退 4 格 —— 格数少一格比少一格更糟：用户会把后面的字挤掉。
 */
export function parseSpec(spec?: string): Spec {
  const s = spec ?? ''
  const digits = Number(s.match(/(\d+)\s*(?:位|个|格)/)?.[1] ?? 0)
  const cn = s.match(/([一二两三四五六七八九十])\s*(?:位|个|格)/)?.[1]
  const len = digits || (cn ? (CN_NUM[cn] ?? 0) : 0)
  const kind: CellKind = /字母|英文|letter|[Aa]lpha/.test(s)
    ? 'alpha'
    : /数字|年|号|[0-9]/.test(s)
      ? 'digit'
      : /混合/.test(s)
        ? 'mixed'
        : 'hanzi'
  // 解析不出来时给 4 格：比给 1 格更可能让用户明白「这是要填一串」，且不冒充确切位数
  const length = len > 0 && len <= 12 ? len : 4
  return { length, kind }
}

interface Props {
  spec: Spec
  value: string
  onChange: (v: string) => void
  onSubmit?: () => void
  /** 第一次触碰输入区：由调用方切材质域（screens §7.0） */
  onFocus?: () => void
  disabled?: boolean
  /** 提交后的标记：格子索引 → 状态 */
  marks?: Record<number, 'wrong' | 'doubt' | 'ok'>
  autoFocus?: boolean
}

/** 把 value 铺进 n 个格子；格子是 value 的投影，多出的补空 */
function cellsOf(value: string, n: number): string[] {
  const chars = [...(value ?? '')]
  const out: string[] = []
  for (let i = 0; i < n; i++) out.push(chars[i] ?? '')
  return out
}

export function AnswerCells({ spec, value, onChange, onSubmit, onFocus, disabled, marks, autoFocus }: Props) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const [active, setActive] = useState(0)
  // 焦点推进一律走 effect：在 onChange 里直接 focus 会在 React 提交前移动焦点，
  // 下一击就落在还没更新的格子上，字符会丢
  useLayoutEffect(() => {
    refs.current[Math.min(spec.length - 1, active)]?.focus()
  }, [active, spec.length])

  useEffect(() => {
    if (autoFocus) setActive(0)
  }, [autoFocus])

  const cells = cellsOf(value, spec.length)

  const write = (next: string[]) => onChange(next.join(''))

  /** 一次输入可能带多个字符：输入法提交一个词、或浏览器合并按键都会这样。
   *  以当前格内容开头 = 只是又敲了一个字符（取新的那个，前移一格）；
   *  否则是整串提交（从当前格起逐格分配，前面的格子保留）。 */
  const onInput = (i: number, raw: string) => {
    if (!raw) {
      const next = [...cells]
      next[i] = ''
      write(next)
      return
    }
    const cur = cells[i]
    if (raw.length > 1 && !(cur && raw.startsWith(cur))) {
      const next = [...cells]
      const chars = [...raw]
      for (let k = 0; k < chars.length && i + k < spec.length; k++) next[i + k] = chars[k]
      write(next)
      setActive(Math.min(spec.length - 1, i + chars.length))
      return
    }
    const ch = raw.length > 1 ? raw.slice(-1) : raw
    const next = [...cells]
    next[i] = ch
    write(next)
    setActive(i + 1)
  }

  const onPaste = (i: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    e.preventDefault()
    const next = [...cells]
    const chars = [...text.replace(/\s+/g, '')]
    for (let k = 0; k < chars.length && i + k < spec.length; k++) next[i + k] = chars[k]
    write(next)
    setActive(Math.min(spec.length - 1, i + chars.length))
  }

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !cells[i] && i > 0) {
      e.preventDefault()
      const next = [...cells]
      next[i - 1] = ''
      write(next)
      setActive(i - 1)
    } else if (e.key === 'ArrowLeft' && i > 0) {
      setActive(i - 1)
    } else if (e.key === 'ArrowRight' && i < spec.length - 1) {
      setActive(i + 1)
    } else if (e.key === 'Enter') {
      onSubmit?.()
    }
  }

  return (
    <div className="play-cells" role="group" aria-label={`${spec.length} 格答案输入`}>
      {cells.map((c, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          className={`play-cell${spec.kind === 'alpha' || spec.kind === 'digit' ? ' play-cell--alpha' : ''}`}
          value={c}
          disabled={disabled}
          data-wrong={marks?.[i] === 'wrong' ? '1' : undefined}
          data-doubt={marks?.[i] === 'doubt' ? '1' : undefined}
          inputMode={spec.kind === 'digit' ? 'numeric' : 'text'}
          autoComplete="off"
          autoCapitalize={spec.kind === 'alpha' ? 'characters' : 'off'}
          spellCheck={false}
          aria-label={`第 ${i + 1} 格`}
          onChange={(e) => onInput(i, e.target.value)}
          onPaste={(e) => onPaste(i, e)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onFocus={(e) => {
            e.currentTarget.select()
            if (active !== i) setActive(i)
            onFocus?.()
          }}
        />
      ))}
    </div>
  )
}

/** 单行自由文本（social 的「对方怎么回答的」用这个，不占答案格） */
export function FreeLine({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  label: string
}) {
  return (
    <label className="play-free">
      <span className="u-label">{label}</span>
      <input className="u-input" value={value} placeholder={placeholder} maxLength={60} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
