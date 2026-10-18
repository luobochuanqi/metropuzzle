import type {
  Adventure, AdventureCard, AnswerResult, Board, Broadcast, CityEvent, Enrollment, EventDraft, EventKind, FinaleResult, GenEvent, GenerateRequest,
  HintResult, LobbyActivity, MapPOI, Meta, NpcTurn, PlayState, Post, PostDraft, PostTab, Profile, Rankings, ServiceBundle, Session,
  SessionCreated, ShareCard, Shelf,
} from './types'
import { shrink } from '../lib/shrink'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const TOKENS_KEY = 'mp.sessions'

/** 无账号体系：会话令牌存 localStorage，个人档案即本地会话列表聚合 */
export const sessionTokens = {
  all(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem(TOKENS_KEY) ?? '{}')
    } catch {
      return {}
    }
  },
  get(id: string) {
    return this.all()[id]
  },
  set(id: string, token: string) {
    localStorage.setItem(TOKENS_KEY, JSON.stringify({ ...this.all(), [id]: token }))
  },
}

async function request<T>(path: string, init: RequestInit & { sessionId?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (init.sessionId) {
    const token = sessionTokens.get(init.sessionId)
    if (token) headers.set('X-Session-Token', token)
  }
  const res = await fetch(path, { ...init, headers })
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = (await res.json()).error ?? msg
    } catch {
      /* 非 JSON 错误体 */
    }
    throw new ApiError(res.status, msg)
  }
  return res.json() as Promise<T>
}

const post = <T>(path: string, body?: unknown, sessionId?: string) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), sessionId })

export const api = {
  meta: () => request<Meta>('/api/meta'),
  shelf: () => request<Shelf>('/api/shelf'),
  adventures: (origin?: string) => request<AdventureCard[]>(`/api/adventures${origin ? `?origin=${origin}` : ''}`),
  adventure: (id: string) => request<Adventure>(`/api/adventures/${id}`),
  services: (id: string) => request<ServiceBundle>(`/api/adventures/${id}/services`),
  /** 组织方看板：与发布活动一样无鉴权（演示期没有组织方账号） */
  board: (id: string) => request<Board>(`/api/adventures/${id}/board`),
  broadcast: (id: string, text: string) => post<Broadcast>(`/api/adventures/${id}/broadcast`, { text }),
  rankings: (board: Rankings['board'], adventureId?: string) =>
    request<Rankings>(`/api/rankings?board=${board}${adventureId ? `&adventure_id=${adventureId}` : ''}`),
  lobby: () => request<LobbyActivity[]>('/api/lobby'),

  /** fromPost：从社区档案卡「开启同款」进入时带上，用于累计复刻数 */
  async createSession(adventureId: string, teamName: string, teamSize: number, fromPost?: string) {
    const r = await post<SessionCreated>('/api/sessions', { adventure_id: adventureId, team_name: teamName, team_size: teamSize, from_post: fromPost })
    sessionTokens.set(r.session.id, r.token)
    return r.session
  },
  /** 组队：队友凭邀请链接里的 token 加入同一会话 */
  joinSession(id: string, token: string) {
    sessionTokens.set(id, token)
    return api.play(id)
  },
  play: (id: string) => request<PlayState>(`/api/sessions/${id}`, { sessionId: id }),
  arrive: (id: string, nodeId: string) => post<Session>(`/api/sessions/${id}/arrive`, { node_id: nodeId }, id),
  answer: (id: string, nodeId: string, answer: string) =>
    post<AnswerResult>(`/api/sessions/${id}/answer`, { node_id: nodeId, answer }, id),
  hint: (id: string, nodeId: string) => post<HintResult>(`/api/sessions/${id}/hint`, { node_id: nodeId }, id),
  finale: (id: string, answer: string) => post<FinaleResult>(`/api/sessions/${id}/finale`, { answer }, id),
  rate: (id: string, stars: number) => post<Session>(`/api/sessions/${id}/rating`, { stars }, id),
  /** image 为压缩后的 data URI；node_id 告诉 NPC 玩家正在看哪一站 */
  npc: (id: string, body: { message: string; history: NpcTurn[]; image?: string; node_id?: string }) =>
    post<{ reply: string }>(`/api/sessions/${id}/npc`, body, id),
  /** 任务照片会送视觉模型判定：先压缩，判定慢且贵的是大图 */
  async uploadPhoto(id: string, nodeId: string, file: Blob) {
    const fd = new FormData()
    fd.set('node_id', nodeId)
    fd.set('file', await shrink(file))
    return request<AnswerResult>(`/api/sessions/${id}/photo`, { method: 'POST', body: fd, sessionId: id })
  },
  /** 点位拍照记忆：不影响任务判定，只进行程记录与海报 */
  uploadMemory(id: string, nodeId: string, file: Blob) {
    const fd = new FormData()
    fd.set('node_id', nodeId)
    fd.set('file', file)
    return request<Session>(`/api/sessions/${id}/memories`, { method: 'POST', body: fd, sessionId: id })
  },
  me: () => request<Profile>(`/api/me?sessions=${Object.keys(sessionTokens.all()).join(',')}`),
  share: (sessionId: string) => request<ShareCard>(`/api/share/${sessionId}`),
  pois: (city: string) => request<MapPOI[]>(`/api/pois?city=${encodeURIComponent(city)}`),

  posts: (tab: PostTab, city?: string) => request<Post[]>(`/api/posts?tab=${tab}${city ? `&city=${encodeURIComponent(city)}` : ''}`),
  post: (id: string) => request<{ post: Post; related: Post[] }>(`/api/posts/${id}`),
  /** 只有完赛会话的持有者能发布，服务端校验 X-Session-Token */
  createPost: (d: PostDraft) => post<Post>('/api/posts', d, d.session_id),
  likePost: (id: string, on: boolean) => post<{ likes: number }>(`/api/posts/${id}/like`, { on }),

  events: (q: { city?: string; kind?: EventKind } = {}) =>
    request<CityEvent[]>(`/api/events?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1]))}`),
  event: (id: string) => request<CityEvent>(`/api/events/${id}`),
  createEvent: (d: EventDraft) => post<CityEvent>('/api/events', d),
  enroll: (id: string, body: { name: string; phone: string; count: number }) =>
    post<{ enrollment: Enrollment; event: CityEvent }>(`/api/events/${id}/enroll`, body),

  generate: (req: GenerateRequest) => post<{ id: string }>('/api/generations', req),
  /** SSE：服务端从头重放事件，断线重连不丢阶段 */
  streamGeneration(id: string, onEvent: (e: GenEvent) => void) {
    const es = new EventSource(`/api/generations/${id}/stream`)
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as GenEvent
      onEvent(e)
      if (e.stage === 'done' || e.stage === 'error') es.close()
    }
    return () => es.close()
  },
}
