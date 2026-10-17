import { normalizeAnswer, migrateRoute } from '../src/engine.js';

const ALLOWED_MODES = new Set(['observe', 'text_complete', 'quiz', 'gamified', 'assemble', 'photo_replicate']);
const ALLOWED_DEPENDENCIES = new Set(['landmark', 'fixed_landmark', 'fixed_culture', 'self', 'collected_clues']);
const FORBIDDEN_ACTIONS = [
  /(?:询问|请教|采访|联系|拨打|寻找|找到|向|和|与).{0,14}(?:NPC|工作人员|店员|摊主|路人|陌生人|真人|其他游客|行人|保安|售票员|电话)/i,
  /(?:NPC|工作人员|店员|摊主|路人|陌生人|真人|其他游客|行人|保安|售票员).{0,14}(?:询问|对话|交谈|聊天|合影|索取|领取|扫码)/i,
  /(?:购买|付款|消费|交易凭证|订单号|快递单号|验证码|随机路人|临时活动|灯光秀|末班车|实时钟面)/,
  /(?:等待|赶在|赶上).{0,16}(?:亮灯|日落|表演|活动|开门)/,
  /(?:此刻|现在|当前|实时).{0,8}(?:时刻|几点|时间|钟面)/,
  /(?:掷骰|抛硬币|随机数|随机抽取|临时展品|今日天气|实时天气)/,
];

export function forbiddenDependency(text) {
  if (typeof text !== 'string') return null;
  for (const sentence of text.split(/[。！？；，,\n]|但是|但需|然而/u)) {
    // “无需购票、不要询问工作人员”是约束说明，不是任务依赖。
    if (/^(?:你|游客|玩家|本题|该任务)?(?:无需|不要|禁止|不可|不必|不需要)/u.test(sentence.trim())) continue;
    if (FORBIDDEN_ACTIONS.some((rule) => rule.test(sentence))) return '任务依赖真人、消费或动态事件';
  }
  return null;
}

export function answerFormatMatches(value, format) {
  const normalized = normalizeAnswer(value);
  if (!normalized) return false;
  if (!format || typeof format !== 'object') return true;
  const length = [...normalized].length;
  if (Number.isInteger(format.length) && length !== format.length) return false;
  if (Number.isInteger(format.minLength) && length < format.minLength) return false;
  if (Number.isInteger(format.maxLength) && length > format.maxLength) return false;
  if (format.kind === 'number' || format.kind === 'numeric') return /^\d+(?:\.\d+)?$/u.test(normalized);
  if (format.kind === 'hanzi') return /^\p{Script=Han}+$/u.test(normalized);
  if (format.kind === 'letters') return /^[a-z]+$/u.test(normalized);
  return true;
}

export function walkMinutes(distanceMetres, speedKmh = 4.5, crossingFactor = 0.75) {
  if (!Number.isFinite(distanceMetres) || distanceMetres < 0 || !Number.isFinite(speedKmh) || speedKmh <= 0 || !Number.isFinite(crossingFactor) || crossingFactor <= 0 || crossingFactor > 1) throw new RangeError('无效步行估算参数');
  return distanceMetres / 1000 / speedKmh * 60 / crossingFactor;
}

function canonicalAnswer(stop) { return stop.answers?.[0] || stop.task?.answer?.value || ''; }

export function validateAdventure(route, { baseline = null } = {}) {
  const checks = [];
  const add = (ruleId, targetId, status, message, extra = {}) => checks.push({ ruleId, targetId, status, message, ...extra });
  try { route = migrateRoute(route); add('schema.graph', 'route', 'pass', '节点结构和解锁依赖有效'); }
  catch { add('schema.graph', 'route', 'fail', '路线结构或解锁依赖不合法'); return { status: 'reject', playable: false, checks }; }
  const publicIds = route.initialVisibleIds;
  add('graph.public-start', 'route', publicIds.includes(route.recommendedStartId) && publicIds.length >= 2 ? 'pass' : 'fail', '多个初始公开点，推荐起点属于公开点');
  for (const stop of route.stops) {
    const mode = stop.task?.mode || 'observe';
    add('task.mode', stop.id, ALLOWED_MODES.has(mode) ? 'pass' : 'fail', ALLOWED_MODES.has(mode) ? '任务模式允许单人完成' : '任务模式依赖外部人员或未支持');
    const dependencies = stop.task?.dependencies || stop.grounding?.dependencies || [];
    const structuredSafe = Array.isArray(dependencies) && dependencies.every((item) => ALLOWED_DEPENDENCIES.has(item)) && (!stop.task?.interaction || stop.task.interaction === 'self_only');
    const text = [stop.question, stop.task?.prompt, stop.story, route.intro].filter(Boolean).join('。');
    const reason = forbiddenDependency(text);
    add('task.self-only', stop.id, structuredSafe && !reason ? 'pass' : 'fail', reason || (structuredSafe ? '仅固定景观与游客本人参与' : '包含不允许的任务依赖'));
    const feature = stop.features?.find((item) => item.id === stop.grounding?.featureId);
    const evidenceReady = feature && feature.value && feature.onSiteLocator && feature.sourceRefs?.length && ['documented', 'research_verified', 'field-verified'].includes(feature.reviewStatus);
    add('grounding.evidence', stop.id, evidenceReady ? 'pass' : 'unknown', evidenceReady ? '固定特征可追溯到资料来源' : '缺少可靠特征或现场观察位置，需人工复核', { evidenceRefs: feature?.sourceRefs || [] });
    add('grounding.stability', stop.id, feature?.stability === 'fixed' ? 'pass' : feature?.stability === 'dynamic' ? 'fail' : 'unknown', feature?.stability === 'fixed' ? '采用固定景观特征' : '不能确认题目只依赖稳定实体');
    add('grounding.field-check', stop.id, stop.grounding?.fieldVerified ? 'pass' : 'unknown', stop.grounding?.fieldVerified ? '已记录实地核验' : '资料核对不代表当天现场可读与可达');
    add('task.answer', stop.id, answerFormatMatches(canonicalAnswer(stop), stop.task?.answerSpec) ? 'pass' : 'fail', '标准答案与声明格式校验');
    const hints = stop.hints || stop.task?.hints;
    add('task.hints', stop.id, Array.isArray(hints) && hints.length >= 3 && hints.slice(0, 3).every((hint) => typeof hint === 'string' && normalizeAnswer(hint)) && new Set(hints.slice(0, 3).map(normalizeAnswer)).size === 3 ? 'pass' : 'fail', '三级提示必须非空且不同');
    if (mode === 'photo_replicate') add('task.photo', stop.id, stop.task?.alternative || stop.task?.verification?.method === 'self_attested' ? 'pass' : 'fail', '摄影不能依赖第三方审核阻断单人流程');
    const original = baseline?.stops?.find((item) => item.id === stop.id);
    if (baseline) {
      const immutable = original && ['name', 'address', 'coordinates', 'answers', 'question', 'hints', 'features', 'provenance', 'task', 'initiallyVisible', 'unlockRequires', 'unlockRule', 'requiresFinale'].every((key) => JSON.stringify(original[key]) === JSON.stringify(stop[key]));
      add('generation.immutable', stop.id, immutable ? 'pass' : 'fail', '叙事生成不得覆盖真实地点、答案与解锁规则');
    }
  }
  if (baseline) add('generation.finale', 'route', JSON.stringify(route.finale) === JSON.stringify(baseline.finale) && route.stops.length === baseline.stops.length ? 'pass' : 'fail', '叙事生成不得改变终局题目或丢失地点');
  add('grounding.anti-search', 'route', 'unknown', '未运行外部检索探针，不能证明答案无法联网搜索');
  add('route.network', 'route', 'unknown', '当前距离和时长是估算，未经实时路网验证');
  const failed = checks.some((check) => check.status === 'fail');
  // 文献证据齐备可运行演示；缺失证据不能混作已审核内容发布。
  const lacksEvidence = checks.some((check) => ['grounding.evidence', 'grounding.stability'].includes(check.ruleId) && check.status === 'unknown');
  return { status: failed ? 'reject' : checks.some((check) => check.status === 'unknown') ? 'needs_review' : 'pass', playable: !failed && !lacksEvidence, checks };
}
