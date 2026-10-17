// 与 apps/server/internal/model 对应的 API 契约（snake_case）。
// 公开视图下 Task 不含答案与提示正文：提示按级通过 /hint 领取，答案只在服务端比对。

export type Format = 'sequential_chain' | 'region_unlock' | 'score_rogaine' | 'closing_time' | 'skill_card'
export type Scope = 'intra_city' | 'cross_city'
export type Origin = 'official' | 'generated' | 'archived'
export type NodeKind = 'checkpoint' | 'puzzle' | 'narrative' | 'final'
export type TaskMode = 'observe' | 'photo_replicate' | 'text_complete' | 'social' | 'quiz' | 'experience' | 'gamified'
export type AnswerType = 'text' | 'photo' | 'gps' | 'action'

export interface Feature {
  key: string
  kind: string
  desc: string
  value?: string
  stable: boolean
}

export interface POI {
  id: string
  name: string
  city: string
  region: string
  lng: number
  lat: number
  tags: string[]
  introduction: string
  landmark_feature: string
  has_ticket: boolean
  public: boolean
  open_hours?: string
  verifiable_features: Feature[]
  source: string
}

export interface Media {
  kind: string
  url: string
  caption?: string
  source?: string
}

export interface PublicTask {
  mode: TaskMode
  prompt: string
  hints_count: number
  answer_type: AnswerType
  difficulty: number
  choices?: string[]
  frame?: string
  accessibility?: string[]
  anti_cloud: boolean
}

export interface PublicNode {
  id: string
  kind: NodeKind
  title: string
  zone?: string
  /** 未解锁节点只给坐标与区域，不给名称 */
  poi?: Pick<POI, 'id' | 'lng' | 'lat' | 'region'> & Partial<POI>
  story: string
  task?: PublicTask
  answer_spec?: string
  media?: Media[]
  points: number
}

export interface Unlock {
  from: string
  to: string
  condition: 'on_solve' | 'on_any_k_of' | 'on_arrive'
  k?: number
  of?: string[]
}

export interface Segment {
  from: string
  to: string
  meters: number
  minutes: number
  polyline: [number, number][]
}

export interface Check {
  rule_id: string
  title: string
  pass: boolean
  detail?: string
}

export interface Stats {
  completions: number
  rating: number
  rating_count: number
  avg_minutes: number
  zero_hint_pct: number
  heat: number
}

export interface AdventureCard {
  id: string
  title: string
  subtitle: string
  theme: string
  format: Format
  scope: Scope
  city: string
  region: string
  duration_hours: number
  distance_km: number
  team_size: string
  difficulty: number
  best_time?: string
  tags?: string[]
  origin: Origin
  stats: Stats
  node_count: number
  /** 封面路线缩略：所有 checkpoint 坐标 */
  outline: [number, number][]
  created_at: string
}

export interface Adventure extends Omit<AdventureCard, 'node_count' | 'outline'> {
  worldview: string
  quality: { review: string; scores?: Record<string, number>; checks?: Check[] }
  nodes: PublicNode[]
  unlocks: Unlock[]
  segments: Segment[]
  finale?: { prompt: string; answer_spec: string }
  created_by: string
}

export interface Shelf {
  featured: AdventureCard[]
  sections: { key: string; title: string; subtitle?: string; items: AdventureCard[] }[]
}

export interface Session {
  id: string
  adventure_id: string
  team_name: string
  team_size: number
  unlocked_nodes: string[]
  solved_nodes: string[]
  arrived_nodes: string[]
  hints_used: Record<string, number>
  attempts: Record<string, number>
  score: number
  started_at: string
  finished_at?: string
  elapsed_sec: number
  photos: { node_id: string; url: string; at: string }[]
  rating?: number
  finale_done: boolean
}

/** 创建会话时返回令牌，前端存 localStorage，后续请求带 X-Session-Token */
export interface SessionCreated {
  session: Session
  token: string
}

export interface PlayState {
  session: Session
  adventure: Adventure
  /** 已答对节点的揭晓内容（地点真名、碎片、设计原理） */
  reveals: Record<string, Reveal>
  /** 已领取的提示正文 */
  hints: Record<string, string[]>
}

export interface Reveal {
  node_id: string
  poi_name: string
  fragment?: string
  rationale: string
  answer: string
}

export interface AnswerResult {
  correct: boolean
  message: string
  reveal?: Reveal
  newly_unlocked: string[]
  finished: boolean
  session: Session
}

export interface HintResult {
  level: number
  text: string
  session: Session
}

export interface FinaleResult {
  correct: boolean
  message: string
  reveal?: string
  session: Session
}

export interface GenerateRequest {
  city: string
  theme: string
  duration_hours: number
  team_size: number
  region?: string
  pace?: 'relaxed' | 'normal' | 'brisk'
}

export interface GenEvent {
  seq: number
  stage: string
  status: 'start' | 'progress' | 'done' | 'warn' | 'fail'
  title: string
  detail?: string
  data?: unknown
  at: string
}

export type ServiceKind = 'ticket' | 'car' | 'restaurant' | 'hotel' | 'train' | 'flight' | 'bus' | 'calendar' | 'tour'

export interface ServiceItem {
  title: string
  subtitle?: string
  price?: number
  price_note?: string
  rating?: number
  distance_m?: number
  tags?: string[]
  image?: string
  url: string
}

export interface ServiceSection {
  kind: ServiceKind
  title: string
  narrative: string
  trigger: string
  anchor_node_id?: string
  status: 'ok' | 'empty' | 'error'
  source: string
  items: ServiceItem[]
}

export interface ServiceBundle {
  adventure_id: string
  scope: Scope
  sections: ServiceSection[]
}

export interface RankEntry {
  rank: number
  adventure: AdventureCard
  value: number
  label: string
}

export interface TeamRankEntry {
  rank: number
  team_name: string
  elapsed_sec: number
  hints_used: number
  score: number
  finished_at: string
}

export interface Rankings {
  board: 'popular' | 'rating' | 'speed'
  entries: RankEntry[]
  /** board=speed 且带 adventure_id 时返回同活动分榜 */
  teams?: TeamRankEntry[]
}

export interface LobbyActivity {
  session_id: string
  team_name: string
  team_size: number
  adventure: AdventureCard
  progress: number
  started_at: string
}

export interface Archive {
  sessions: { session: Session; adventure: AdventureCard }[]
  totals: { adventures: number; finished: number; km: number; hours: number; points: number; cities: string[] }
  badges: { key: string; title: string; desc: string; earned: boolean }[]
  footprints: [number, number][][]
}

export interface ShareCard {
  session: Session
  adventure: AdventureCard
  rank?: number
  footprint: [number, number][]
}

export interface Meta {
  llm_enabled: boolean
  mcp_enabled: boolean
  version: string
}
