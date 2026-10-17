interface Props {
  /** 服务端给的来源串，形如「携程 · query_ticket · 实时」；原样呈现，不二次加工 */
  source?: string
  stale?: boolean
  onRefresh?: () => void
}

/** 有携程数据的界面都必须能标出来源与时间，没有它就是违规（design-system §6.9） */
export function SourceTag({ source, stale, onRefresh }: Props) {
  return (
    <div className={`u-src${stale ? ' u-src--stale' : ''}`}>
      <span>{source || '携程 · 缓存'}</span>
      {stale ? <span>· 数据可能已变化</span> : null}
      {onRefresh ? (
        <button
          type="button"
          className="u-btn u-btn--ghost u-btn--sm"
          style={{ minHeight: 24, padding: '0 6px' }}
          onClick={onRefresh}
        >
          刷新
        </button>
      ) : null}
    </div>
  )
}
