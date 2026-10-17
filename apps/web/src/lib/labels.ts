import type { Format, ServiceKind, TaskMode } from '../api/types'

const FORMAT: Record<Format, string> = {
  sequential_chain: '顺序制',
  region_unlock: '区域解锁',
  score_rogaine: '积分制',
  closing_time: '限时制',
  skill_card: '技能卡',
}

/** 七种任务模式：文案与图标都用这一张表，界面不许即兴发挥（design-system §5.2） */
export const TASK_MODE: Record<TaskMode, string> = {
  observe: '观察',
  photo_replicate: '摄影',
  text_complete: '补全',
  social: '社交',
  quiz: '知识',
  experience: '体验',
  gamified: '游戏化',
}

export const SKELETON_STORY: Record<string, string> = {
  letter: '来自地下的信件',
  archive: '档案室的遗漏卷宗',
  signal: '被截获的信号',
  ledger: '旧账本上的出入',
}

export const formatLabel = (f: Format) => FORMAT[f] ?? f

export const SERVICE: Record<ServiceKind, { label: string; icon: string }> = {
  ticket: { label: '门票', icon: 'Ticket' },
  car: { label: '租车', icon: 'Car' },
  restaurant: { label: '餐饮', icon: 'ForkKnife' },
  hotel: { label: '住宿', icon: 'Buildings' },
  train: { label: '高铁', icon: 'Train' },
  flight: { label: '航班', icon: 'AirplaneTilt' },
  bus: { label: '汽车', icon: 'Bus' },
  calendar: { label: '低价日历', icon: 'CalendarDots' },
  tour: { label: '跟团', icon: 'CompassRose' },
}

/** 时长统一成 2h15m 这种台账写法，不出现「2 小时 15 分钟」的长串 */
export function dur(sec: number): string {
  const m = Math.round(sec / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r === 0 ? `${h}h` : `${h}h${r}m`
}

export function hours(h: number): string {
  return Number.isInteger(h) ? `${h}h` : `${h}h`
}

export function km(meters: number): string {
  return `${(meters / 1000).toFixed(1)} km`
}

export function dateTime(at?: string): string {
  if (!at) return ''
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function dateShort(at?: string): string {
  if (!at) return ''
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function ago(at?: string): string {
  if (!at) return ''
  const ms = Date.now() - new Date(at).getTime()
  if (Number.isNaN(ms) || ms < 0) return ''
  const min = Math.floor(ms / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} 小时前`
  return `${Math.floor(h / 24)} 天前`
}

/** 难度三档菱形，来自 difficulty 分项与历史提示均值（screens S1） */
export function difficultyMark(level: number): string {
  const n = Math.max(1, Math.min(3, Math.round(level)))
  return '◆'.repeat(n) + '◇'.repeat(3 - n)
}

export const HINT_COST = ['', '完整度 A → A', '完整度 A → B', '完整度 A → B', '完整度 → C']

export function integrityOf(hintsUsed: number, maxLevel: number): 'A' | 'B' | 'C' {
  if (hintsUsed === 0) return 'A'
  return hintsUsed >= maxLevel ? 'C' : 'B'
}

const TEAM_WORDS = ['单人', '2 人', '3 人', '4 人', '5 人', '6 人']

/** 团队名：给一个具体的、有画面感的名字，而不是「我的队伍」 */
const TEAM_A = ['走神的', '扛着相机的', '不打伞的', '半途折返的', '记不住路的', '穿错鞋的']
const TEAM_B = ['测绘队', '侦察组', '突击队', '观察所', '打卡团', '先遣队']

export function randomTeamName(): string {
  const a = TEAM_A[Math.floor(Math.random() * TEAM_A.length)]
  const b = TEAM_B[Math.floor(Math.random() * TEAM_B.length)]
  return `${a}${b}`
}

export function teamWord(size: number): string {
  return TEAM_WORDS[size] ?? `${size} 人`
}

/** 社会证明计数：过万写成 2.3w，与国内 App 的读法一致 */
export function wan(n: number): string {
  return n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, '')}w` : String(n)
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

/** 活动时间：10月18日 周六 14:00 */
export function eventTime(at?: string): string {
  if (!at) return ''
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1}月${d.getDate()}日 周${WEEK[d.getDay()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
