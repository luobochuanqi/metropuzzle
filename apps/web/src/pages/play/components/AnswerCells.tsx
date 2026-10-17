// <AnswerCell> 答案格（design-system §6.4）：全部谜题的统一提交面。
// 不做正则实时拦截 —— 汉字/字母混合的题面会让正则误伤，改为提交后校验并标格。
//
// 格数由 answer_spec 决定，而 answer_spec 本身就是最重要的一条可用性设计：
// 玩家第一眼就知道要交什么（screens §7.1）。
//
// 实现上只有**一个**真实输入框盖在格子上，格子只是 value 的投影。
// 每格一个 input 的做法在 Windows 拼音输入法下不可用：组字期间拼音字母会先写进格子触发 change，
// 焦点随之跳到下一格，组字被打断。单输入框让组字始终留在同一个元素里，粘贴、退格也交给原生行为。

import { useEffect, useRef, useState } from 'react'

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
  disabled?: boolean
  /** 提交后的标记：格子索引 → 状态 */
  marks?: Record<number, 'wrong' | 'doubt' | 'ok'>
  autoFocus?: boolean
}

export function AnswerCells({ spec, value, onChange, onSubmit, disabled, marks, autoFocus }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  // 输入框自己的缓冲：组字期间 DOM 里是拼音，必须原样回显，否则 React 会把受控值改回去、打断输入法
  const [raw, setRaw] = useState(value)
  const [ime, setIme] = useState('')
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!composing.current) setRaw(value)
  }, [value])

  // 未声明 autoFocus 时不抢焦点：输入区在答题页是弱化的，键盘不该一进页就弹
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true })
  }, [autoFocus])

  const commit = (v: string) => {
    const clipped = [...v.replace(/\s+/g, '')].slice(0, spec.length).join('')
    setRaw(clipped)
    onChange(clipped)
  }

  // 光标钉在末尾：格子按顺序投影，中间插字会让后面的字整体错位
  const pinCaret = (el: HTMLInputElement) => {
    const n = el.value.length
    if (!composing.current && (el.selectionStart !== n || el.selectionEnd !== n)) el.setSelectionRange(n, n)
  }

  // React 的 onSelect 靠 document 级 selectionchange 模拟，捕捉不到 input 内部的光标移动；
  // 现代浏览器会在 input 元素上直接派发 selectionchange，点击、触摸拖动、方向键都覆盖
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onSel = () => pinCaret(el)
    el.addEventListener('selectionchange', onSel)
    return () => el.removeEventListener('selectionchange', onSel)
  }, [])

  const chars = [...value]
  const active = Math.min(chars.length, spec.length - 1)

  return (
    <div className="play-cells" style={{ gridTemplateColumns: `repeat(${Math.min(spec.length, 10)}, minmax(0, 42px))` }}>
      {Array.from({ length: spec.length }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`play-cell${spec.kind === 'alpha' || spec.kind === 'digit' ? ' play-cell--alpha' : ''}`}
          data-active={focused && i === active ? '1' : undefined}
          data-wrong={marks?.[i] === 'wrong' ? '1' : undefined}
          data-doubt={marks?.[i] === 'doubt' ? '1' : undefined}
        >
          {chars[i] ?? ''}
        </span>
      ))}
      {ime ? <span className="play-cells__ime">{ime}</span> : null}
      <input
        ref={ref}
        className="play-cells__input"
        value={raw}
        disabled={disabled}
        inputMode={spec.kind === 'digit' ? 'numeric' : 'text'}
        autoComplete="off"
        autoCapitalize={spec.kind === 'alpha' ? 'characters' : 'off'}
        spellCheck={false}
        aria-label={`${spec.length} 格答案输入`}
        onChange={(e) => (composing.current ? setRaw(e.target.value) : commit(e.target.value))}
        onCompositionStart={(e) => {
          pinCaret(e.currentTarget)
          composing.current = true
        }}
        onCompositionUpdate={(e) => setIme(e.data)}
        onCompositionEnd={(e) => {
          composing.current = false
          setIme('')
          commit(e.currentTarget.value)
        }}
        onKeyDown={(e) => {
          // 组字中的回车是输入法确认上屏，不是提交
          if (e.key === 'Enter' && !composing.current && !e.nativeEvent.isComposing) onSubmit?.()
        }}
        onPointerUp={(e) => pinCaret(e.currentTarget)}
        onSelect={(e) => pinCaret(e.currentTarget)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
    </div>
  )
}
