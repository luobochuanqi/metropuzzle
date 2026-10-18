// Package model 定义 Adventure 节点图等领域实体；JSON 序列化即前后端 API 契约（snake_case）。
package model

import "time"

type Format string

const (
	FormatSequentialChain Format = "sequential_chain"
	FormatRegionUnlock    Format = "region_unlock"
	FormatScoreRogaine    Format = "score_rogaine"
	FormatClosingTime     Format = "closing_time"
	FormatSkillCard       Format = "skill_card"
)

type Scope string

const (
	ScopeIntraCity Scope = "intra_city"
	ScopeCrossCity Scope = "cross_city"
)

type Origin string

const (
	OriginOfficial  Origin = "official"
	OriginGenerated Origin = "generated"
	OriginArchived  Origin = "archived"
)

type NodeKind string

const (
	KindCheckpoint NodeKind = "checkpoint"
	KindPuzzle     NodeKind = "puzzle"
	KindNarrative  NodeKind = "narrative"
	KindFinal      NodeKind = "final"
)

type TaskMode string

const (
	ModeObserve        TaskMode = "observe"
	ModePhotoReplicate TaskMode = "photo_replicate"
	ModeTextComplete   TaskMode = "text_complete"
	ModeSocial         TaskMode = "social"
	ModeQuiz           TaskMode = "quiz"
	ModeExperience     TaskMode = "experience"
	ModeGamified       TaskMode = "gamified"
)

type UnlockCondition string

const (
	OnSolve  UnlockCondition = "on_solve"
	OnAnyKOf UnlockCondition = "on_any_k_of"
	OnArrive UnlockCondition = "on_arrive"
)

type Adventure struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Subtitle      string   `json:"subtitle"`
	Theme         string   `json:"theme"`
	Worldview     string   `json:"worldview"`
	Format        Format   `json:"format"`
	Scope         Scope    `json:"scope"`
	City          string   `json:"city"`
	Region        string   `json:"region"`
	DurationHours float64  `json:"duration_hours"`
	DistanceKm    float64  `json:"distance_km"`
	TeamSize      string   `json:"team_size"`
	Difficulty    int      `json:"difficulty"` // 1-5
	BestTime      string   `json:"best_time,omitempty"`
	Tags          []string `json:"tags,omitempty"`
	Origin        Origin   `json:"origin"`
	// Cover 人工指定封面；为空时取首个 checkpoint 点位主图
	Cover    string    `json:"cover,omitempty"`
	Quality  Quality   `json:"quality"`
	Stats    Stats     `json:"stats"`
	Nodes    []Node    `json:"nodes"`
	Unlocks  []Unlock  `json:"unlocks"`
	Segments []Segment `json:"segments"`
	// Finale 终局：玩家收集各点位碎片后拼出的终极口令
	Finale *Finale `json:"finale,omitempty"`
	// Challenge 固定的团队手势；为空时每个会话随机抽一个
	Challenge string `json:"challenge,omitempty"`
	// ManualPhotoReview 拍照题不走视觉模型，上传即存档待人审（路演演示线不在现场，判定必然不过）
	ManualPhotoReview bool      `json:"manual_photo_review,omitempty"`
	CreatedAt         time.Time `json:"created_at"`
	CreatedBy         string    `json:"created_by"`
}

type Quality struct {
	Review string             `json:"review"` // pending / approved
	Scores map[string]float64 `json:"scores,omitempty"`
	Checks []Check            `json:"checks,omitempty"`
}

// Check 是一条校验规则的执行结果，rule_id 对应 agent 方法论公理。
type Check struct {
	RuleID string `json:"rule_id"`
	Title  string `json:"title"`
	Pass   bool   `json:"pass"`
	Detail string `json:"detail,omitempty"`
}

type Stats struct {
	Completions int     `json:"completions"`
	Rating      float64 `json:"rating"`
	RatingCount int     `json:"rating_count"`
	AvgMinutes  float64 `json:"avg_minutes"`
	ZeroHintPct float64 `json:"zero_hint_pct"`
	Heat        float64 `json:"heat"`
}

type Node struct {
	ID    string   `json:"id"`
	Kind  NodeKind `json:"kind"`
	Title string   `json:"title"` // 线索标题，不点名建筑
	// Zone 用于 region_unlock 分区（如 "A"），链式为空
	Zone       string `json:"zone,omitempty"`
	POIID      string `json:"poi_id,omitempty"`
	POI        *POI   `json:"poi,omitempty"`
	Story      string `json:"story"`
	Task       *Task  `json:"task,omitempty"`
	AnswerSpec string `json:"answer_spec,omitempty"`
	// Fragment 答对后揭示的终局碎片
	Fragment string  `json:"fragment,omitempty"`
	Media    []Media `json:"media,omitempty"`
	Points   int     `json:"points"`
}

type Media struct {
	Kind    string `json:"kind"` // photo / reference / closeup
	URL     string `json:"url"`
	Caption string `json:"caption,omitempty"`
	Source  string `json:"source,omitempty"`
}

type Task struct {
	Mode      TaskMode `json:"mode"`
	Prompt    string   `json:"prompt"`
	Hints     []string `json:"hints"` // 固定四级：方向/特征/接近/最终+原理
	Answer    Answer   `json:"answer"`
	Rationale string   `json:"rationale"`
	// Reveal 答对后讲给玩家的在地故事：刚才看到的细节背后是什么
	Reveal     string   `json:"reveal,omitempty"`
	Verify     Verify   `json:"verify"`
	Difficulty int      `json:"difficulty"`        // L1-L5
	Choices    []string `json:"choices,omitempty"` // quiz
	// Frame 机位复刻的取景描述
	Frame         string   `json:"frame,omitempty"`
	Accessibility []string `json:"accessibility,omitempty"`
}

type Answer struct {
	Type      string   `json:"type"` // text / photo / gps / action
	Value     string   `json:"value"`
	Accept    []string `json:"accept,omitempty"`
	Tolerance string   `json:"tolerance,omitempty"`
}

type Verify struct {
	AntiCloud  bool   `json:"anti_cloud"`
	FeatureRef string `json:"feature_ref,omitempty"`
}

type Unlock struct {
	From      string          `json:"from"` // 空表示起始即解锁
	To        string          `json:"to"`
	Condition UnlockCondition `json:"condition"`
	K         int             `json:"k,omitempty"`
	Of        []string        `json:"of,omitempty"`
}

type Segment struct {
	From     string       `json:"from"`
	To       string       `json:"to"`
	Meters   int          `json:"meters"`
	Minutes  int          `json:"minutes"`
	Polyline [][2]float64 `json:"polyline"` // [lng, lat]
}

type Finale struct {
	Prompt     string `json:"prompt"`
	AnswerSpec string `json:"answer_spec"`
	Answer     string `json:"answer"`
	Reveal     string `json:"reveal"`
}

type Feature struct {
	Key    string `json:"key"`
	Kind   string `json:"kind"` // text / color / count / shape / camera / sound
	Desc   string `json:"desc"`
	Value  string `json:"value,omitempty"`
	Stable bool   `json:"stable"`
}

type POI struct {
	ID                 string    `json:"id"`
	Name               string    `json:"name"`
	City               string    `json:"city"`
	Region             string    `json:"region"`
	Lng                float64   `json:"lng"`
	Lat                float64   `json:"lat"`
	Tags               []string  `json:"tags"`
	Introduction       string    `json:"introduction"`
	LandmarkFeature    string    `json:"landmark_feature"`
	HasTicket          bool      `json:"has_ticket"`
	Public             bool      `json:"public"`
	OpenHours          string    `json:"open_hours,omitempty"`
	VerifiableFeatures []Feature `json:"verifiable_features"`
	Source             string    `json:"source"` // curated / mcp_content / mcp_rank
	ContentRefs        []string  `json:"content_refs,omitempty"`
	// Images 携程图床原图 URL；[0] 为全景/外观主图，答题背景与封面都取它
	Images []string `json:"images,omitempty"`
}

type Session struct {
	ID          string `json:"id"`
	Token       string `json:"-"`
	AdventureID string `json:"adventure_id"`
	// EventID 从线下活动入口开局时记下，活动控制台据此圈定参赛队伍
	EventID    string         `json:"event_id,omitempty"`
	TeamName   string         `json:"team_name"`
	TeamSize   int            `json:"team_size"`
	Unlocked   []string       `json:"unlocked_nodes"`
	Solved     []string       `json:"solved_nodes"`
	Arrived    []string       `json:"arrived_nodes"`
	HintsUsed  map[string]int `json:"hints_used"`
	Attempts   map[string]int `json:"attempts"`
	Score      int            `json:"score"`
	StartedAt  time.Time      `json:"started_at"`
	FinishedAt *time.Time     `json:"finished_at,omitempty"`
	ElapsedSec int            `json:"elapsed_sec"`
	Photos     []Photo        `json:"photos"`
	// Memories 点位拍照记忆：与任务判定无关，只进行程记录与海报
	Memories   []Photo `json:"memories"`
	Rating     int     `json:"rating,omitempty"`
	FinaleDone bool    `json:"finale_done"`
	// Challenge 会话手势挑战：拍照题要求队员在画面里比出来，公开下发；旧会话为空则不考
	Challenge string `json:"challenge,omitempty"`
}

type Photo struct {
	NodeID string    `json:"node_id"`
	URL    string    `json:"url"`
	At     time.Time `json:"at"`
}

// Broadcast 组织方推给同一活动全部在玩队伍的一句话，随会话状态轮询下发。
type Broadcast struct {
	Text string    `json:"text"`
	At   time.Time `json:"at"`
}

// GenerateRequest 是契约页 S4-A 的参数。
type GenerateRequest struct {
	City          string  `json:"city"`
	Theme         string  `json:"theme"`
	DurationHours float64 `json:"duration_hours"`
	TeamSize      int     `json:"team_size"`
	Region        string  `json:"region,omitempty"`
	Pace          string  `json:"pace,omitempty"` // relaxed / normal / brisk
}

// GenEvent 是生成流水线推送给生成演出页的 SSE 事件。
type GenEvent struct {
	Seq    int       `json:"seq"`
	Stage  string    `json:"stage"`  // S0..S6 / done / error
	Status string    `json:"status"` // start / progress / done / warn / fail
	Title  string    `json:"title"`
	Detail string    `json:"detail,omitempty"`
	Data   any       `json:"data,omitempty"`
	At     time.Time `json:"at"`
}

// ThemeTag 主题标签：label 必含 agent 词库触发词，前端选中后拼成 theme。
type ThemeTag struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Group string `json:"group"`
	Hot   bool   `json:"hot,omitempty"`
}

type Author struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Avatar   string `json:"avatar,omitempty"`
	Level    int    `json:"level"`
	Verified bool   `json:"verified,omitempty"`
}

// Post 社区行程档案卡；adventure 卡片在读取时按 adventure_id 实时拼装。
type Post struct {
	ID          string    `json:"id"`
	Author      Author    `json:"author"`
	Title       string    `json:"title"`
	Content     string    `json:"content"`
	Images      []string  `json:"images"`
	AdventureID string    `json:"adventure_id"`
	SessionID   string    `json:"session_id,omitempty"`
	ElapsedSec  int       `json:"elapsed_sec,omitempty"`
	Score       int       `json:"score,omitempty"`
	Rating      int       `json:"rating,omitempty"`
	City        string    `json:"city"`
	Tags        []string  `json:"tags"`
	Likes       int       `json:"likes"`
	Remixes     int       `json:"remixes"`
	Featured    bool      `json:"featured,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
}

type Organizer struct {
	Name        string `json:"name"`
	Avatar      string `json:"avatar,omitempty"`
	Verified    bool   `json:"verified"`
	Desc        string `json:"desc,omitempty"`
	EventsCount int    `json:"events_count"`
	Followers   int    `json:"followers"`
}

type EventStop struct {
	Name string  `json:"name"`
	Lng  float64 `json:"lng"`
	Lat  float64 `json:"lat"`
	Note string  `json:"note,omitempty"`
}

type EventSection struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

type EventAttrs struct {
	DistanceKm    float64 `json:"distance_km"`
	DurationHours float64 `json:"duration_hours"`
	Difficulty    int     `json:"difficulty"`
	TeamSize      string  `json:"team_size"`
	Age           string  `json:"age"`
	Intensity     string  `json:"intensity"`
}

const (
	EventOpen  = "open"
	EventFull  = "full"
	EventEnded = "ended"
)

// CityEvent 线下活动（定向赛 / Citywalk / 解谜夜游），可关联一场线上探险作为玩法载体。
type CityEvent struct {
	ID             string         `json:"id"`
	Title          string         `json:"title"`
	Cover          string         `json:"cover"`
	Images         []string       `json:"images"`
	Kind           string         `json:"kind"` // orienteering / citywalk / puzzle / night
	Tags           []string       `json:"tags"`
	City           string         `json:"city"`
	Region         string         `json:"region"`
	Venue          string         `json:"venue"`
	Lng            float64        `json:"lng"`
	Lat            float64        `json:"lat"`
	StartAt        time.Time      `json:"start_at"`
	EndAt          time.Time      `json:"end_at"`
	SignupDeadline time.Time      `json:"signup_deadline"`
	Price          float64        `json:"price"`
	OriginalPrice  float64        `json:"original_price,omitempty"`
	Quota          int            `json:"quota"`
	Enrolled       int            `json:"enrolled"`
	Organizer      Organizer      `json:"organizer"`
	Summary        string         `json:"summary"`
	Details        []EventSection `json:"details"`
	Notices        []string       `json:"notices"`
	Route          []EventStop    `json:"route"`
	AdventureID    string         `json:"adventure_id,omitempty"`
	Attrs          EventAttrs     `json:"attrs"`
	Status         string         `json:"status"`
	Official       bool           `json:"official,omitempty"`
	CreatedAt      time.Time      `json:"created_at"`
}

type Enrollment struct {
	ID      string    `json:"id"`
	EventID string    `json:"event_id"`
	Code    string    `json:"code"`
	Name    string    `json:"name"`
	Count   int       `json:"count"`
	At      time.Time `json:"at"`
}

// ProfileUser 个人主页的用户卡。无账号体系：展示的是演示用户。
type ProfileUser struct {
	Name      string `json:"name"`
	Avatar    string `json:"avatar,omitempty"`
	Level     int    `json:"level"`
	Title     string `json:"title"`
	City      string `json:"city"`
	Bio       string `json:"bio"`
	Following int    `json:"following"`
	Followers int    `json:"followers"`
	Likes     int    `json:"likes"`
}
