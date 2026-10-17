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
    return this.get()
  },
}
