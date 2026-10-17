import { Star } from '@phosphor-icons/react'

interface Props {
  /** 只读展示用的分值（可为小数，四舍五入到半颗） */
  value?: number
  count?: number
  size?: number
}

export function Stars({ value, count, size = 16 }: Props) {
  if (value === undefined || value <= 0) return null
  const half = Math.round(value * 2) / 2
  return (
    <span className="k-row" style={{ gap: 4 }} aria-label={`评分 ${value.toFixed(1)}`}>
      <span className="k-row" style={{ gap: 0, color: 'var(--gold)' }} aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} size={size} weight={i <= half ? 'fill' : i - 0.5 === half ? 'duotone' : 'regular'} />
        ))}
      </span>
      <span className="k-num" style={{ fontSize: 12, color: 'var(--text-2)' }}>
        {value.toFixed(1)}
        {count !== undefined ? ` · ${count} 人评` : ''}
      </span>
    </span>
  )
}

interface RaterProps {
  value?: number
  onRate: (stars: number) => void
  disabled?: boolean
}

/** 结算页专用：点即提交，提交后不可修改（BR-B2） */
export function StarRater({ value, onRate, disabled }: RaterProps) {
  return (
    <span className="k-stars" role="radiogroup" aria-label="评分">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={(value ?? 0) === i}
          aria-label={`${i} 星`}
          disabled={disabled}
          onClick={() => onRate(i)}
        >
          <Star size={32} weight={value !== undefined && i <= value ? 'fill' : 'regular'} />
        </button>
      ))}
    </span>
  )
}
