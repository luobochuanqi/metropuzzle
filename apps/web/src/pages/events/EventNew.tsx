import { ArrowDown, ArrowUp, MagnifyingGlass, Plus, X } from '@phosphor-icons/react'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api, ApiError } from '../../api/client'
import type { EventKind, MapPOI } from '../../api/types'
import { CITIES } from '../../components/CityPicker'
import { BottomBar, Button, ErrorState, Img, NavBar, Page, toast } from '../../components/ui'
import { CityMap, type MapLine, type MapMarker } from '../../map/CityMap'
import { lastCity, myEvents } from '../../lib/local'
import { useAsync } from '../../lib/useAsync'
import { KIND } from './shared'

const KINDS = Object.keys(KIND) as EventKind[]
const TEAM = ['1-2 人', '2-4 人', '3-6 人', '不限']
const AGES = ['不限', '8 岁以上', '12 岁以上', '18 岁以上']
const INTENSITY = ['低', '中', '高']
const MIN_STOPS = 2
const MAX_STOPS = 8

type Field = 'title' | 'venue' | 'start' | 'end' | 'deadline' | 'price' | 'quota' | 'route' | 'summary' | 'organizer'

/** datetime-local 需要本地时区的 yyyy-MM-ddTHH:mm */
function localInput(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

/** 站点间直线距离之和（km），作为报名页的步行距离参考 */
function routeKm(stops: MapPOI[]): number {
  let m = 0
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [stops[i - 1], stops[i]]
    const rad = Math.PI / 180
    const dLat = (b.lat - a.lat) * rad
    const dLng = (b.lng - a.lng) * rad
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
    m += 2 * 6371000 * Math.asin(Math.sqrt(h))
  }
  return Math.round(m / 100) / 10
}

function nextSaturday(hour: number): Date {
  const d = new Date()
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7))
  d.setHours(hour, 0, 0, 0)
  return d
}

export function Component() {
  const nav = useNavigate()
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<EventKind>('citywalk')
  const [city, setCity] = useState(lastCity.get)
  const [region, setRegion] = useState('')
  const [venue, setVenue] = useState('')
  const [start, setStart] = useState(() => localInput(nextSaturday(14)))
  const [end, setEnd] = useState(() => localInput(nextSaturday(17)))
  const [deadline, setDeadline] = useState(() => localInput(nextSaturday(12)))
  const [price, setPrice] = useState('0')
  const [quota, setQuota] = useState('30')
  const [stops, setStops] = useState<MapPOI[]>([])
  const [kw, setKw] = useState('')
  const [summary, setSummary] = useState('')
  const [tags, setTags] = useState('')
  const [organizer, setOrganizer] = useState('')
  const [difficulty, setDifficulty] = useState(2)
  const [team, setTeam] = useState(TEAM[1])
  const [age, setAge] = useState(AGES[0])
  const [intensity, setIntensity] = useState(INTENSITY[0])
  const [err, setErr] = useState<Partial<Record<Field, string>>>({})
  const [busy, setBusy] = useState(false)
  const pois = useAsync(() => api.pois(city), [city])

  const pool = useMemo(() => {
    const k = kw.trim()
    return (pois.data ?? []).filter((p) => !stops.some((s) => s.id === p.id) && (!k || p.name.includes(k) || p.region.includes(k))).slice(0, 40)
  }, [pois.data, stops, kw])
  const regions = useMemo(() => [...new Set((pois.data ?? []).map((p) => p.region))], [pois.data])
  const preview = useMemo(() => {
    const markers: MapMarker[] = stops.map((s, i) => ({ id: s.id, lng: s.lng, lat: s.lat, index: i + 1, state: 'current' }))
    const lines: MapLine[] = stops.length >= 2 ? [{ id: 'draft', coords: stops.map((s) => [s.lng, s.lat]) }] : []
    return { markers, lines }
  }, [stops])

  const move = (i: number, d: -1 | 1) => {
    const next = [...stops]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    setStops(next)
  }

  const submit = async () => {
    const e: Partial<Record<Field, string>> = {}
    const t0 = new Date(start).getTime()
    const t1 = new Date(end).getTime()
    const td = new Date(deadline).getTime()
    if (title.trim().length < 4) e.title = '标题至少 4 个字'
    if (!venue.trim()) e.venue = '请填写集合地点'
    if (!(t0 > Date.now())) e.start = '开始时间需晚于现在'
    if (!(t1 > t0)) e.end = '结束时间需晚于开始时间'
    if (!(td <= t0)) e.deadline = '报名截止需早于开始时间'
    if (!(Number(price) >= 0)) e.price = '价格不能为负'
    if (!(Number.isInteger(Number(quota)) && Number(quota) >= 1 && Number(quota) <= 500)) e.quota = '名额 1-500'
    if (stops.length < MIN_STOPS) e.route = `至少选 ${MIN_STOPS} 个站点`
    if (summary.trim().length < 10) e.summary = '摘要至少 10 个字'
    if (!organizer.trim()) e.organizer = '请填写组织者名称'
    setErr(e)
    const n = Object.keys(e).length
    if (n) return toast(`还有 ${n} 项需要完善`)
    setBusy(true)
    try {
      const ev = await api.createEvent({
        title: title.trim(),
        kind,
        city,
        region: region.trim() || stops[0].region,
        venue: venue.trim(),
        lng: stops[0].lng,
        lat: stops[0].lat,
        start_at: new Date(t0).toISOString(),
        end_at: new Date(t1).toISOString(),
        signup_deadline: new Date(td).toISOString(),
        price: Math.round(Number(price)),
        quota: Number(quota),
        summary: summary.trim(),
        route: stops.map((s) => ({ name: s.name, lng: s.lng, lat: s.lat })),
        tags: tags.split(/[,，、\s]+/).filter(Boolean).slice(0, 5),
        attrs: {
          distance_km: routeKm(stops),
          duration_hours: Math.round(((t1 - t0) / 3600000) * 2) / 2,
          difficulty,
          team_size: team,
          age,
          intensity,
        },
        cover: stops.find((s) => s.image)?.image,
        organizer_name: organizer.trim(),
      })
      myEvents.set(ev.id)
      toast('发布成功')
      nav(`/events/${ev.id}`, { replace: true })
    } catch (ex) {
      console.warn('发布活动失败', ex)
      toast(ex instanceof ApiError && ex.message ? ex.message : '发布没成功，检查网络后重试')
    } finally {
      setBusy(false)
    }
  }

  // 用 div 而非 label：一个字段里可能有多个 chip 按钮，label 会把点击转给第一个
  const field = (key: Field | undefined, label: ReactNode, input: ReactNode) => (
    <div className="ev-field" data-err={key && err[key] ? '' : undefined}>
      <span>{label}</span>
      {input}
      {key && err[key] ? <span className="ev-field__err">{err[key]}</span> : null}
    </div>
  )
  const chips = <T extends string | number>(items: readonly T[], value: T, set: (v: T) => void, label?: (v: T) => ReactNode) => (
    <div className="ev-chips">
      {items.map((v) => (
        <button key={v} type="button" className={`k-chip${v === value ? ' k-chip--on' : ''}`} onClick={() => set(v)}>
          {label ? label(v) : v}
        </button>
      ))}
    </div>
  )

  return (
    <Page bar>
      <NavBar title="发布活动" />
      <div className="ev-form">
        <section className="ev-group">
          <h2>基本信息</h2>
          {field('title', '活动标题', <input value={title} maxLength={40} placeholder="如：外滩万国建筑夜间定向赛" onChange={(e) => setTitle(e.target.value)} />)}
          {field(undefined, '活动类型', chips(KINDS, kind, setKind, (k) => KIND[k]))}
          {field(
            undefined,
            '城市',
            chips(
              CITIES.map((c) => c.name),
              city,
              (c) => {
                setCity(c)
                setStops([])
                setRegion('')
              },
            ),
          )}
          {field(
            undefined,
            '片区（缺省取首站所在片区）',
            <>
              <input value={region} list="ev-regions" placeholder={stops[0]?.region ?? '如：外滩'} onChange={(e) => setRegion(e.target.value)} />
              <datalist id="ev-regions">
                {regions.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </>,
          )}
          {field('venue', '集合地点', <input value={venue} placeholder="如：外滩陈毅广场雕像下" onChange={(e) => setVenue(e.target.value)} />)}
        </section>

        <section className="ev-group">
          <h2>时间</h2>
          <div className="ev-two">
            {field('start', '开始', <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />)}
            {field('end', '结束', <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />)}
          </div>
          {field('deadline', '报名截止', <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />)}
        </section>

        <section className="ev-group">
          <h2>费用与名额</h2>
          <div className="ev-two">
            {field('price', '价格（元/人，0 为免费）', <input type="number" inputMode="numeric" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />)}
            {field('quota', '名额', <input type="number" inputMode="numeric" min={1} max={500} value={quota} onChange={(e) => setQuota(e.target.value)} />)}
          </div>
        </section>

        <section className="ev-group">
          <h2>
            路线<small>选 {MIN_STOPS}-{MAX_STOPS} 站，可调整顺序</small>
          </h2>
          {stops.length ? (
            <ol className="ev-picked">
              {stops.map((s, i) => (
                <li key={s.id}>
                  <b className="k-num">{i + 1}</b>
                  <span>{s.name}</span>
                  <button type="button" aria-label="上移" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={12} weight="bold" />
                  </button>
                  <button type="button" aria-label="下移" disabled={i === stops.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={12} weight="bold" />
                  </button>
                  <button type="button" aria-label="移除" onClick={() => setStops(stops.filter((x) => x.id !== s.id))}>
                    <X size={12} weight="bold" />
                  </button>
                </li>
              ))}
            </ol>
          ) : null}
          {stops.length ? (
            <div className="ev-preview">
              <CityMap city={city} markers={preview.markers} lines={preview.lines} interactive={false} padding={{ top: 40, bottom: 20, left: 30, right: 30 }} />
            </div>
          ) : null}
          {err.route ? <p className="ev-field__err" style={{ marginTop: 6 }}>{err.route}</p> : null}
          <label className="ev-search" style={{ marginTop: 10, boxShadow: 'inset 0 0 0 1px var(--line-strong)' }}>
            <MagnifyingGlass size={14} />
            <input value={kw} placeholder={`搜索${city}的地点`} onChange={(e) => setKw(e.target.value)} />
          </label>
          {pois.error ? (
            <ErrorState message={pois.error} onRetry={pois.reload} />
          ) : (
            <div className="ev-pool">
              {pois.pending && !pois.data ? <div className="k-sk" style={{ height: 120, margin: 8 }} /> : null}
              {pois.data && pool.length === 0 ? <p className="k-muted" style={{ padding: 12, fontSize: 12 }}>没有匹配的地点，换个关键词试试</p> : null}
              {pool.map((p) => (
                <div key={p.id}>
                  <Img src={p.image} w={36} h={36} radius={6} />
                  <span className="ev-pool__main">
                    <span className="k-ellipsis">{p.name}</span>
                    <small>
                      {p.region} · {p.tags.slice(0, 2).join(' / ')}
                    </small>
                  </span>
                  <button
                    type="button"
                    aria-label={`添加 ${p.name}`}
                    onClick={() => (stops.length >= MAX_STOPS ? toast(`最多 ${MAX_STOPS} 站`) : setStops([...stops, p]))}
                  >
                    <Plus size={12} weight="bold" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ev-group">
          <h2>活动属性</h2>
          {field(undefined, '难度', chips([1, 2, 3, 4, 5], difficulty, setDifficulty, (d) => '★'.repeat(d)))}
          {field(undefined, '建议人数', chips(TEAM, team, setTeam))}
          {field(undefined, '适合年龄', chips(AGES, age, setAge))}
          {field(undefined, '运动强度', chips(INTENSITY, intensity, setIntensity))}
        </section>

        <section className="ev-group">
          <h2>介绍</h2>
          {field('summary', '活动摘要', <textarea value={summary} maxLength={300} placeholder="一两句话说清楚玩法和亮点" onChange={(e) => setSummary(e.target.value)} />)}
          {field(undefined, '标签（逗号分隔，最多 5 个）', <input value={tags} placeholder="亲子友好, 夜景, 新手" onChange={(e) => setTags(e.target.value)} />)}
          {field('organizer', '组织者名称', <input value={organizer} maxLength={30} placeholder="你的社团 / 品牌 / 昵称" onChange={(e) => setOrganizer(e.target.value)} />)}
        </section>
        <p className="k-muted" style={{ textAlign: 'center', fontSize: 12 }}>
          发布即表示同意《活动发布规范》，活动将展示在{city}同城频道
        </p>
      </div>
      <BottomBar>
        <Button variant="warm" busy={busy} onClick={() => void submit()}>
          {busy ? '发布中…' : '发布活动'}
        </Button>
      </BottomBar>
    </Page>
  )
}
