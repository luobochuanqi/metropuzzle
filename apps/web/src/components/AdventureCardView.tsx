import { ArrowUpRight, CompassRose } from '@phosphor-icons/react'
import { Link } from 'react-router'
import type { AdventureCard } from '../api/types'
import { Button, PaperCard, RouteSketch, Stars } from './ui'
import { difficultyMark, formatLabel } from '../lib/labels'

interface Props {
  card: AdventureCard
  /** 进行中的本地会话：CTA 变成「继续」 */
  resume?: { sid: string; label: string }
  /** 官方席位的角标 */
  featured?: boolean
}

const tag: React.CSSProperties = {
  border: '1px solid var(--border-hairline)',
  borderRadius: 'var(--r-control)',
  padding: '1px 6px',
  fontSize: 'var(--fs-micro)',
  letterSpacing: '0.06em',
  color: 'var(--text-secondary)',
}

/** 契约封面卡：卡片不展示点位数与答案类型，hero 用路线缩略代替实景照（screens S1 决策 2） */
export function AdventureCardView({ card, resume, featured }: Props) {
  const enough = card.stats.completions >= 20
  return (
    <PaperCard className="u-col" style={{ overflow: 'hidden' }}>
      <Link to={`/a/${card.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
        <RouteSketch route={card.outline} height={124} progress={1} frame />
      </Link>
      <div className="u-col" style={{ padding: '14px 16px 16px', gap: 8 }}>
        <div className="u-row" style={{ gap: 8, alignItems: 'flex-start' }}>
          <h3 className="u-title-2" style={{ flex: 1, fontSize: 'var(--fs-display-2)' }}>
            <Link to={`/a/${card.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              {card.title}
            </Link>
          </h3>
          <span style={tag}>{card.theme}</span>
        </div>
        <p className="u-label" style={{ margin: 0 }}>
          {card.subtitle}
        </p>
        <p className="u-label u-row" style={{ margin: 0, gap: 8, flexWrap: 'wrap' }}>
          <span>{formatLabel(card.format)}</span>
          <span aria-hidden="true">·</span>
          <span className="u-mono">{card.duration_hours}h</span>
          <span aria-hidden="true">·</span>
          <span>{card.team_size}</span>
          <span className="u-seal-text" style={{ marginLeft: 'auto' }} aria-label={`难度 ${card.difficulty} 级`}>
            {difficultyMark(card.difficulty)}
          </span>
        </p>
        {enough ? (
          <p className="u-label u-row" style={{ margin: 0, gap: 8 }}>
            <span className="u-mono">已完成 {card.stats.completions} 次</span>
            <Stars value={card.stats.rating} count={card.stats.rating_count} />
          </p>
        ) : (
          <p className="u-micro" style={{ margin: 0 }}>
            样本不足 20 次，暂不显示战绩
          </p>
        )}
        {featured ? (
          <p className="u-micro" style={{ margin: 0 }}>
            运营精调 · 官方席位
          </p>
        ) : null}
        <div style={{ marginTop: 6 }}>
          {resume ? (
            <Link to={`/play/${resume.sid}`} style={{ textDecoration: 'none' }}>
              <Button block variant="secondary">
                {resume.label}
              </Button>
            </Link>
          ) : (
            <Link to={`/a/${card.id}`} style={{ textDecoration: 'none' }}>
              <Button block variant="secondary">
                <CompassRose size={20} weight="bold" />
                展开地图
              </Button>
            </Link>
          )}
        </div>
      </div>
    </PaperCard>
  )
}

/** 榜单/档案里的一行：同一份数据换密度（screens §S2 条目） */
export function AdventureRow({ card, value, label, rank }: { card: AdventureCard; value?: number; label?: string; rank?: number }) {
  return (
    <Link to={`/a/${card.id}`} className="u-listitem">
      {rank !== undefined ? <span className="u-mono u-label" style={{ width: 22 }}>{rank}</span> : null}
      <span className="u-col" style={{ flex: 1, gap: 2 }}>
        <span className="u-heading" style={{ fontSize: 'var(--fs-body)', fontWeight: 700 }}>{card.title}</span>
        <span className="u-label">{card.theme} · {card.region} · {formatLabel(card.format)}</span>
      </span>
      {value !== undefined ? (
        <span className="u-col" style={{ alignItems: 'flex-end', gap: 2 }}>
          <span className="u-mono" style={{ fontWeight: 700 }}>{value}</span>
          {label ? <span className="u-micro">{label} <ArrowUpRight size={12} weight="bold" /></span> : null}
        </span>
      ) : null}
    </Link>
  )
}
