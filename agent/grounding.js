import { createHash } from 'node:crypto';

export const CONTENT_POLICY_VERSION = 'fixed-landmarks-1';
const clean = (value, max = 800) => typeof value === 'string' ? value.normalize('NFKC').replace(/<poi\b[^>]*>(.*?)<\/poi>/gis, '$1').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const nameKey = (value) => clean(value, 100).replace(/[\p{P}\p{Z}\s]/gu, '').toLowerCase();
const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 20);

export function sourceUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    // 检索会话令牌不作为来源标识，也不进入公开报告。
    for (const key of [...url.searchParams.keys()]) if (!['id', 'articleId', 'poiid', 'poiId'].includes(key)) url.searchParams.delete(key);
    url.hash = '';
    return url.toString();
  } catch { return null; }
}

export function normalizeContentNotes(input = []) {
  const notes = Array.isArray(input) ? input : [];
  const unique = new Map();
  for (const raw of notes.slice(0, 60)) {
    if (!raw || typeof raw !== 'object') continue;
    const url = sourceUrl(raw.urlInfo?.pcUrl || raw.urlInfo?.h5Url || raw.url || raw.articleUrl);
    const content = clean(raw.content || raw.text, 600);
    const articleId = clean(String(raw.articleId || raw.noteId || (url ? new URL(url).searchParams.get('articleId') || '' : '')), 80);
    if (!url && !articleId && !content) continue;
    const id = articleId || hash(`${url || ''}:${content}`);
    if (unique.has(id)) continue;
    const shot = Date.parse(raw.shootTime || '');
    const published = Date.parse(raw.publishTime || '');
    unique.set(id, {
      id, title: clean(raw.title, 80) || content.slice(0, 30) || '内容线索', url, content,
      poiNames: (Array.isArray(raw.poiList) ? raw.poiList : []).slice(0, 30).map((poi) => clean(poi?.poiName || poi?.name, 100)).filter(Boolean),
      capturedAt: Number.isFinite(shot) ? new Date(shot).toISOString() : null,
      publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null,
      ageConfidence: Number.isFinite(shot) ? 'reported' : 'unknown',
      reviewStatus: 'needs-review',
    });
  }
  return [...unique.values()];
}

// 榜单仅提供偏好信号，名称必须与策划库精确对齐，不能创造新地点。
export function normalizeRankingSignals(input = [], stops = []) {
  const signals = new Map();
  for (const raw of (Array.isArray(input) ? input : []).slice(0, 500)) {
    const name = clean(raw?.name, 120);
    const boardTitle = clean(raw?.boardTitle, 120);
    const rank = Number(raw?.rank);
    if (!name || !boardTitle || !Number.isInteger(rank) || rank < 1 || rank > 10000) continue;
    const matches = stops.filter((stop) => [stop.name, ...(stop.aliases || [])].some((value) => nameKey(value) === nameKey(name)));
    // 同名歧义也不自动匹配。
    if (matches.length !== 1) continue;
    const stopId = matches[0].id;
    const key = `${stopId}:${boardTitle}`;
    if (!signals.has(key) || rank < signals.get(key).rank) signals.set(key, { stopId, name, boardTitle, rank, use: 'recommendation-only' });
  }
  return [...signals.values()].sort((a, b) => a.rank - b.rank || a.stopId.localeCompare(b.stopId));
}

// 候选笔记只作待复核证据；外部返回不能覆盖策划库事实与答案。
export function groundAdventure(route, external = {}) {
  const grounded = structuredClone(route);
  const notes = normalizeContentNotes(external.notes || external.data?.notes || []);
  const evidence = new Map();
  const unknown = [];
  const candidates = [];
  grounded.stops = grounded.stops.map((stop) => {
    const provenance = (Array.isArray(stop.provenance) ? stop.provenance : []).map((item) => ({ url: sourceUrl(item?.url), title: clean(item?.title, 120) })).filter((item) => item.url);
    for (const item of provenance) evidence.set(item.url, { id: hash(item.url), ...item, status: 'documented' });
    const features = (Array.isArray(stop.features) ? stop.features : []).map((feature) => {
      const refs = [...new Set((Array.isArray(feature.sourceRefs) ? feature.sourceRefs : []).map((ref) => sourceUrl(typeof ref === 'string' ? ref : ref?.url)).filter(Boolean))];
      for (const url of refs) if (!evidence.has(url)) evidence.set(url, { id: hash(url), url, title: '地点事实来源', status: 'documented' });
      const documented = refs.length > 0 && ['research_verified', 'documented', 'field-verified'].includes(feature.reviewStatus);
      const fieldVerified = feature.reviewStatus === 'field-verified' && Number.isFinite(Date.parse(feature.verifiedAt)) && Date.parse(feature.verifiedAt) <= Date.now();
      return {
        id: clean(feature.id, 100), kind: clean(feature.kind, 30), value: clean(feature.value, 200),
        onSiteLocator: clean(feature.onSiteLocator, 240), sourceRefs: refs,
        stability: ['fixed', 'dynamic'].includes(feature.stability) ? feature.stability : 'unknown',
        reviewStatus: documented ? (fieldVerified ? 'field-verified' : 'documented') : 'needs-review',
        verifiedAt: fieldVerified ? feature.verifiedAt : null,
      };
    });
    const selected = stop.task?.featureRef ? features.find((feature) => feature.id === stop.task.featureRef) : features[0];
    if (!selected || selected.reviewStatus === 'needs-review') unknown.push(stop.id);
    const names = new Set([stop.name, ...(stop.aliases || [])].map(nameKey));
    for (const note of notes) if (note.poiNames.some((name) => names.has(nameKey(name)))) candidates.push({ stopId: stop.id, noteId: note.id, title: note.title, url: note.url, reviewStatus: 'needs-review' });
    return {
      ...stop, provenance, features,
      grounding: {
        featureId: selected?.id || null,
        stability: selected?.stability || 'unknown',
        reviewStatus: selected?.reviewStatus || 'needs-review',
        sourceRefs: selected?.sourceRefs || [],
        onSiteLocator: selected?.onSiteLocator || '',
        dependencies: ['landmark', 'self'],
        fieldVerified: selected?.reviewStatus === 'field-verified',
      },
    };
  });
  const validStatuses = ['live', 'cached', 'stale', 'unconfigured', 'empty', 'unsupported', 'error'];
  const declared = validStatuses.includes(external.status) ? external.status : 'unconfigured';
  const rankingStatus = validStatuses.includes(external.rankingStatus) ? external.rankingStatus : 'unconfigured';
  const contentStatus = validStatuses.includes(external.contentStatus) ? external.contentStatus : declared;
  const rankingSignals = normalizeRankingSignals(external.rankings, grounded.stops);
  const publicIds = new Set(grounded.initialVisibleIds || grounded.stops.filter((stop) => stop.initiallyVisible).map((stop) => stop.id));
  const suggested = ['live', 'cached'].includes(rankingStatus) ? rankingSignals.find((item) => publicIds.has(item.stopId)) : null;
  if (suggested) grounded.recommendedStartId = suggested.stopId;
  return {
    route: grounded,
    evidence: [...evidence.values()], candidates,
    summary: {
      sourceCount: evidence.size, candidateCount: candidates.length, unknownIds: unknown,
      externalStatus: declared, contentStatus, rankingStatus, rankingSignals,
      rankingSuggestedStartId: suggested?.stopId || null,
      rankingUse: 'existing-public-start-only',
      externalSources: (Array.isArray(external.sources) ? external.sources : []).filter((item) => ['query_content', 'query_rank'].includes(item?.tool)).map((item) => ({
        provider: 'ctrip', tool: item.tool, status: validStatuses.includes(item.status) ? item.status : 'unknown',
        fetchedAt: Number.isFinite(Date.parse(item.fetchedAt || '')) ? new Date(item.fetchedAt).toISOString() : null,
      })),
      visionStatus: 'unconfigured', searchProbeStatus: 'unchecked',
      fieldVerificationStatus: grounded.stops.every((stop) => stop.grounding.fieldVerified) ? 'verified' : 'not-verified',
    },
  };
}
