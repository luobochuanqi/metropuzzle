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
  /** 携程图床原图 URL，取用时经 lib/img 按尺寸裁剪；[0] 为全景主图 */
  images?: string[]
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
  /** 答题页背景：该地点的远景实拍图；只对已解锁节点下发，且刻意不选含答案细节的图 */
  backdrop?: string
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
  /** 封面图：首个点位的主图或人工指定 */
  cover?: string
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
  /** answer 只在本会话终局解开后下发 */
  finale?: { prompt: string; answer_spec: string; answer?: string }
  created_by: string
}

export interface Shelf {
  featured: AdventureCard[]
  sections: { key: string; title: string; subtitle?: string; items: AdventureCard[] }[]
}

export interface Session {
  id: string
  adventure_id: string
  /** 从线下活动入口开局时才有，活动控制台据此圈定参赛队伍 */
  event_id?: string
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
  /** 点位拍照记忆：与任务无关的纪念照，供海报使用 */
  memories: { node_id: string; url: string; at: string }[]
  rating?: number
  finale_done: boolean
  /** 团队手势挑战：拍照题要求队员在画面里比出来；旧会话没有 */
  challenge?: string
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
  /** 组织方通知：只下发给未完赛会话，过期即不再返回 */
  broadcast?: Broadcast
}

export interface Reveal {
  node_id: string
  poi_name: string
  fragment?: string
  rationale: string
  answer: string
  story?: string
}

export interface AnswerResult {
  correct: boolean
  message: string
  /** 拍照题由 AI 视觉判定；false/缺省 = 退回人审 */
  judged?: boolean
  reveal?: Reveal
  newly_unlocked: string[]
  finished: boolean
  session: Session
}

export interface HintResult {
  level: number
  text: string
  /** 该点位已领取的全部正文（含队友领取的） */
  hints: string[]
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

/** 组织方推给在玩队伍的一句话；玩家端按 at 去重 */
export interface Broadcast {
  text: string
  at: string
}

/** 组织方看板的一支队伍：位置是最近解出（否则到达）的节点，坐标取自活动公开视图；只给标题不给地名 */
export interface BoardTeam {
  rank: number
  session_id: string
  team_name: string
  team_size: number
  solved: number
  total: number
  score: number
  hints_used: number
  started_at: string
  elapsed_sec: number
  finished: boolean
  node_id?: string
  node_title?: string
}

/** 活动控制台的实时看板：只含从该活动入口开局的队伍 */
export interface Board {
  event: CityEvent
  adventure: AdventureCard
  teams: BoardTeam[]
  broadcast?: Broadcast
}

/** 个人主页。无账号体系：真实数据来自本机会话令牌，另附一份演示用户的历史让首屏饱满 */
export interface Profile {
  user: { name: string; avatar?: string; level: number; title: string; city: string; bio: string; following: number; followers: number; likes: number }
  timeline: TimelineItem[]
  totals: { adventures: number; finished: number; km: number; hours: number; points: number; cities: string[] }
  badges: { key: string; title: string; desc: string; earned: boolean }[]
  footprints: [number, number][][]
  /** 演示用户以组织方身份发布的活动 id */
  events: string[]
}

export interface TimelineItem {
  session_id: string
  adventure: AdventureCard
  team_name: string
  started_at: string
  finished_at?: string
  elapsed_sec: number
  score: number
  rank?: number
  /** 封面/海报素材：会话照片 + 拍照记忆，不足时补点位主图 */
  photos: string[]
  /** true = 本机真实会话；false = 演示数据 */
  mine: boolean
}

/** 纪念海报与分享落地页的数据。只对已完赛会话返回真实地名 */
export interface ShareCard {
  session: Session
  adventure: AdventureCard
  rank?: number
  footprint: [number, number][]
  stops: { name: string; lng: number; lat: number; image?: string }[]
  photos: string[]
}

export interface CityMeta {
  name: string
  image?: string
  regions: { name: string; poi_count: number; image?: string }[]
}

/** 主题标签：label 必含生成词库的触发词，选中后拼成 theme 交给流水线 */
export interface ThemeTag {
  key: string
  label: string
  group: string
  hot?: boolean
}

export interface Meta {
  llm_enabled: boolean
  mcp_enabled: boolean
  version: string
  cities: CityMeta[]
  tags: ThemeTag[]
}

export interface MapPOI {
  id: string
  name: string
  city: string
  region: string
  lng: number
  lat: number
  tags: string[]
  image?: string
}

export interface Author {
  id: string
  name: string
  avatar?: string
  level: number
  verified?: boolean
}

/** 社区的基本单元：一份行程档案卡。只有点赞与复刻，不做评论 */
export interface Post {
  id: string
  author: Author
  title: string
  content: string
  images: string[]
  adventure: AdventureCard
  session_id?: string
  elapsed_sec?: number
  score?: number
  rating?: number
  city: string
  tags: string[]
  likes: number
  /** 开启同款的次数 */
  remixes: number
  featured?: boolean
  created_at: string
}

export interface PostDraft {
  session_id: string
  title: string
  content: string
  /** 只能引用该会话已上传的照片/记忆 URL */
  images: string[]
  tags?: string[]
}

export type PostTab = 'recommend' | 'latest' | 'nearby'

export type EventKind = 'orienteering' | 'citywalk' | 'puzzle' | 'night'

export interface Organizer {
  name: string
  avatar?: string
  verified: boolean
  desc?: string
  events_count: number
  followers: number
}

export interface EventStop {
  name: string
  lng: number
  lat: number
  note?: string
}

/** 线下活动：其他组织发布的定向赛 / Citywalk；可关联一场线上探险作为玩法载体 */
export interface CityEvent {
  id: string
  title: string
  cover: string
  images: string[]
  kind: EventKind
  tags: string[]
  city: string
  region: string
  venue: string
  lng: number
  lat: number
  start_at: string
  end_at: string
  signup_deadline: string
  /** 元；0 = 免费 */
  price: number
  original_price?: number
  quota: number
  enrolled: number
  organizer: Organizer
  summary: string
  details: { title: string; body: string }[]
  notices: string[]
  route: EventStop[]
  adventure_id?: string
  attrs: { distance_km: number; duration_hours: number; difficulty: number; team_size: string; age: string; intensity: string }
  status: 'open' | 'full' | 'ended'
  official?: boolean
  created_at: string
}

export type EventDraft = Pick<
  CityEvent,
  'title' | 'kind' | 'city' | 'region' | 'venue' | 'lng' | 'lat' | 'start_at' | 'end_at' | 'signup_deadline' | 'price' | 'quota' | 'summary' | 'route' | 'tags' | 'attrs'
> & {
  cover?: string
  adventure_id?: string
  organizer_name: string
  details?: CityEvent['details']
  notices?: string[]
}

export interface Enrollment {
  id: string
  event_id: string
  /** 核销码，现场签到用 */
  code: string
  name: string
  count: number
  at: string
}

/** 活动报名名单：新报名在前；orders 报名单数，people 总人数 */
export interface Roster {
  enrollments: Enrollment[]
  orders: number
  people: number
}
