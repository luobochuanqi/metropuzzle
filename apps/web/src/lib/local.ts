import type { Enrollment } from '../api/types'

// 本机记住「最近一次开局」，货架才能给出「继续我的探险」入口。
// 会话令牌在 api/client 里存，这里只补一条展示所需的索引，不重复存令牌。
export interface LastSession {
  sid: string
  adventure_id: string
  title: string
  at: string
}

const KEY = 'mp.last'

export const lastSession = {
  get(): LastSession | undefined {
    try {
      const raw = localStorage.getItem(KEY)
      return raw ? (JSON.parse(raw) as LastSession) : undefined
    } catch {
      return undefined
    }
  },
  set(v: LastSession) {
    localStorage.setItem(KEY, JSON.stringify(v))
  },
}

const SETTINGS_KEY = 'mp.settings'

export interface Settings {
  stronglight: boolean
  skipUnfold: boolean
  watermarkGps: boolean
}

export const settings = {
  get(): Settings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY)
      return { stronglight: false, skipUnfold: false, watermarkGps: true, ...(raw ? JSON.parse(raw) : {}) }
    } catch {
      return { stronglight: false, skipUnfold: false, watermarkGps: true }
    }
  },
  set(patch: Partial<Settings>) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...this.get(), ...patch }))
    const next = this.get()
    document.documentElement.toggleAttribute('data-stronglight', next.stronglight)
    return next
  },
}

// 强光模式作用于整个 App（kit.css 的 html[data-stronglight]），模块首次加载即生效
document.documentElement.toggleAttribute('data-stronglight', settings.get().stronglight)

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const CITY_KEY = 'mp.city'

/** 首页 / 活动页共用的当前城市；只有自托管了切片的城市可选 */
export const lastCity = {
  get(): string {
    return load(CITY_KEY, '上海')
  },
  set(city: string) {
    localStorage.setItem(CITY_KEY, JSON.stringify(city))
  },
}

const LIKED_KEY = 'mp.liked'

/** 无账号体系：点赞状态只记在本机，服务端只累计计数 */
export const likedPosts = {
  get(): Record<string, true> {
    return load(LIKED_KEY, {})
  },
  set(id: string, on: boolean) {
    const all = this.get()
    if (on) all[id] = true
    else delete all[id]
    localStorage.setItem(LIKED_KEY, JSON.stringify(all))
  },
}

const ENROLL_KEY = 'mp.enrollments'

/** 报名凭证：核销码只在报名成功时返回一次，必须本机留存 */
export const enrollments = {
  get(): Enrollment[] {
    return load(ENROLL_KEY, [])
  },
  set(e: Enrollment) {
    localStorage.setItem(ENROLL_KEY, JSON.stringify([e, ...this.get().filter((x) => x.id !== e.id)]))
  },
}

const MY_EVENTS_KEY = 'mp.myEvents'

export const myEvents = {
  get(): string[] {
    return load(MY_EVENTS_KEY, [])
  },
  set(id: string) {
    localStorage.setItem(MY_EVENTS_KEY, JSON.stringify([id, ...this.get().filter((x) => x !== id)]))
  },
}
