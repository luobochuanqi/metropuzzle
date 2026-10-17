import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { planAdventure } from '../src/adventure.js';
import { createReview, applyReviewAction, createReviewStore, reviewCoverage, lifecycleMetrics, transitionLifecycle, exportReviewHtml, HUMAN_STATEMENT, DATA_STATEMENT } from '../services/review.js';
const reviewer = '测试审核者';
const route = () => planAdventure({ themeId: 'history', duration: 'half' });
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function files(t) { const dir = mkdtempSync(join(tmpdir(), 'metro-review-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const evidence = join(dir, 'synthetic-test-evidence.txt'); writeFileSync(evidence, 'Synthetic test fixture only, not real field verification.'); return { dir, evidence }; }
function observe(record, evidence, stopId, patch = {}) {
  return applyReviewAction(record, { kind: 'record_evidence', stopId, statement: HUMAN_STATEMENT, visitedAt: '2025-01-01', checks: { exists: true, public: true, findable_5min: true, unique_answer: true, hint_graduated: true }, searches: ['小红书', '大众点评', '街景'].map((channel) => ({ channel, searchable: false, query: '测试关键词' })), evidencePaths: [evidence], note: '仅自动化测试构造的记录，不代表真实外业。', ...patch }, reviewer);
}
function reviewed(record, evidence) { for (const stop of record.route.stops) record = observe(record, evidence, stop.id); return applyReviewAction(record, { kind: 'accept', note: '测试审批' }, reviewer); }
function sessionData(record, count = 30) { return { reviewer, statement: DATA_STATEMENT, sessions: Array.from({ length: count }, (_, index) => ({ id: `s${index}`, explorerId: `u${index}`, adventureId: record.adventureId, routeHash: hash(record.route), mode: 'onsite', integrity: 'clean', finishedAt: '2026-01-01', hintsUsed: index < 5 ? 0 : 1, rating: index < 20 ? 5 : 4 })) }; }

test('review defaults to unverified and refuses accept or waiver of safety unknowns', () => {
  const record = createReview(route(), reviewer);
  assert.equal(record.productionApproved, false);
  assert.equal(record.certification, 'not-reviewed');
  assert.throws(() => applyReviewAction(record, { kind: 'accept', note: '无法用一句话代替外业' }, reviewer), /人工核验/);
  for (const ruleId of ['grounding.field-check', 'grounding.evidence', 'grounding.anti-search', 'route.network']) assert.throws(() => applyReviewAction(record, { kind: 'waive', ruleId, stopId: record.route.stops[0].id, note: '临时跳过' }, reviewer), /不可豁免/);
  assert.throws(() => applyReviewAction(record, { kind: 'waive', ruleId: 'task.hints', stopId: record.route.stops[0].id }, reviewer), /理由/);
});

test('field evidence is explicit, version-bound and file-hash checked; edits invalidate approval', (t) => {
  const { evidence } = files(t); let record = createReview(route(), reviewer);
  assert.throws(() => observe(record, evidence, record.route.stops[0].id, { statement: '系统自动确认' }), /本人确认/);
  assert.throws(() => observe(record, evidence, record.route.stops[0].id, { searches: [] }), /三个检索/);
  record = reviewed(record, evidence);
  assert.equal(record.certification, 'human-recorded');
  assert.equal(record.productionApproved, false);
  assert.equal(reviewCoverage(record).safe, true);
  const next = applyReviewAction(record, { kind: 'edit_clue', stopId: record.route.stops[0].id, newText: '观察建筑固定的最高处屋顶，记录其颜色与形状。', note: '测试表述调整' }, reviewer);
  assert.equal(next.revision, 2); assert.equal(next.approvedRevision, null); assert.equal(next.lifecycle, 'generated');
  assert.equal(reviewCoverage(next).complete, false); assert.equal(record.revision, 1);
  writeFileSync(evidence, 'changed fixture');
  assert.equal(reviewCoverage(record).safe, false);
});

test('manual edits rerun hard validation and preserve snapshots; forbidden dependencies remain failures', () => {
  const record = createReview(route(), reviewer); const stopId = record.route.stops[0].id;
  const changed = applyReviewAction(record, { kind: 'edit_clue', stopId, newText: '请向路人询问暗号。', note: '测试违规输入' }, reviewer);
  assert.equal(changed.verdict.playable, false);
  assert.equal(changed.snapshots.length, 2);
  assert.equal(changed.snapshots[0].route.stops[0].question, record.route.stops[0].question);
  assert.equal(applyReviewAction(changed, { kind: 'rerun' }, reviewer).verdict.playable, false);
  const answer = applyReviewAction(record, { kind: 'edit_answer', stopId, canonical: '新答案', accepted: ['同义答案'], note: '需重新核验' }, reviewer);
  assert.deepEqual(answer.route.stops[0].answers, ['新答案', '同义答案']);
  assert.deepEqual(answer.route.stops[0].task.answerSpec.answers, ['新答案', '同义答案']);
  assert.throws(() => applyReviewAction(record, { kind: 'swap_pattern', stopId, patternId: 'npc', note: '测试' }, reviewer), /白名单/);
  assert.throws(() => applyReviewAction(record, { kind: 'replace_poi', stopId: record.route.stops.at(-1).id, note: '测试' }, reviewer), /完整新活动/);
});

test('lifecycle computes thresholds from unique clean onsite records, not aggregate claims or demo data', (t) => {
  const { dir, evidence } = files(t); let record = reviewed(createReview(route(), reviewer), evidence);
  const data = sessionData(record);
  assert.equal(lifecycleMetrics(record, data).eligible, true);
  assert.equal(lifecycleMetrics(record, { ...data, sessions: data.sessions.map((item) => ({ ...item, mode: 'demo' })) }).completedCount, 0);
  assert.equal(lifecycleMetrics(record, { ...data, sessions: data.sessions.map((item) => ({ ...item, explorerId: 'same-user' })) }).completedCount, 1);
  assert.equal(lifecycleMetrics(record, sessionData(record, 29)).eligible, false);
  assert.throws(() => lifecycleMetrics(record, { completedCount: 100, weightedRating: 5 }), /原始记录/);
  const path = join(dir, 'sessions.json'); writeFileSync(path, JSON.stringify(data));
  record = transitionLifecycle(record, 'archived', reviewer, { note: '测试达到门槛', data, dataPath: path });
  assert.equal(record.lifecycle, 'archived');
  record = transitionLifecycle(record, 'official', reviewer, { note: '测试人工审核' });
  assert.equal(record.lifecycle, 'official');
  const count = record.snapshots.length;
  record = transitionLifecycle(record, 'archived', reviewer, { note: '测试轮换' });
  assert.equal(record.lifecycle, 'archived'); assert.equal(record.snapshots.length, count + 1);
  assert.equal(record.audit.at(-1).kind, 'adventure.demoted'); assert.equal(record.productionApproved, false);
});

test('official promotion requires current human approval, and replacement cannot override graph slot', (t) => {
  const { evidence } = files(t); const original = reviewed(createReview(route(), reviewer), evidence);
  const archived = { ...original, lifecycle: 'archived', approvedRevision: null };
  assert.throws(() => transitionLifecycle(archived, 'official', reviewer, { note: '测试拒绝' }), /人工审核/);
  const replacement = { ...route().stops[1], id: 'new-location-id', initiallyVisible: false, unlockRequires: ['invalid-id'], unlockRule: { condition: 'bad' } };
  const changed = applyReviewAction(original, { kind: 'replace_poi', stopId: original.route.stops[0].id, replacement, note: '测试替换且保留图槽位' }, reviewer);
  assert.equal(changed.route.stops[0].id, original.route.stops[0].id);
  assert.equal(changed.route.stops[0].initiallyVisible, true);
  assert.deepEqual(changed.route.stops[0].unlockRequires, []);
  assert.equal(changed.route.stops[0].unlockRule, undefined);
});

test('local ledger persists atomically and detects stale writes; HTML escapes source text', (t) => {
  const { dir } = files(t); const path = join(dir, 'review.json'); const store = createReviewStore(path);
  const initial = createReview(route(), reviewer); store.save(initial);
  const updated = applyReviewAction(initial, { kind: 'reject', note: '测试驳回' }, reviewer);
  store.save(updated, initial.audit.at(-1).hash);
  assert.equal(createReviewStore(path).get(initial.reviewId).certification, 'rejected');
  assert.throws(() => store.save(initial, initial.audit.at(-1).hash), /已改变/);
  const dangerous = structuredClone(updated); dangerous.route.title = '<script>alert(1)</script>';
  const html = exportReviewHtml(dangerous);
  assert.equal(html.includes('<script>'), false); assert.ok(html.includes('&lt;script&gt;')); assert.ok(html.includes('openstreetmap.org')); assert.ok(html.includes('固定事实与观察位置'));
});

test('CLI can create and export a local review without server, environment credentials or publication', (t) => {
  const { dir } = files(t); const path = join(dir, 'route.json'); writeFileSync(path, JSON.stringify(route()));
  const db = join(dir, 'review.json');
  const run = (args) => spawnSync(process.execPath, ['scripts/review-adventure.mjs', ...args, '--db', db], { encoding: 'utf8' });
  const init = run(['init', '--route', path, '--reviewer', reviewer]); assert.equal(init.status, 0, init.stderr);
  const id = JSON.parse(init.stdout).reviewId; const html = join(dir, 'review.html');
  assert.equal(run(['export', '--id', id, '--out', html]).status, 0);
  assert.ok(readFileSync(html, 'utf8').includes('题面与答案'));
  assert.notEqual(run(['export', '--id', id, '--out', html]).status, 0);
});

test('audit detects accidental route mutation and recorded waiver never bypasses hard validation', (t) => {
  const { dir } = files(t); const path = join(dir, 'review.json'); const store = createReviewStore(path);
  let record = createReview(route(), reviewer);
  record = applyReviewAction(record, { kind: 'edit_clue', stopId: record.route.stops[0].id, newText: record.route.stops[0].question, hints: ['相同', '相同', '相同'], note: '测试提示失败' }, reviewer);
  record = applyReviewAction(record, { kind: 'waive', ruleId: 'task.hints', stopId: record.route.stops[0].id, note: '测试记录意见但不覆盖硬门槛' }, reviewer);
  assert.equal(record.verdict.playable, false);
  store.save(record);
  const data = JSON.parse(readFileSync(path, 'utf8')); data.reviews[record.reviewId].route.title = '绕过动作直接改题'; writeFileSync(path, JSON.stringify(data));
  assert.throws(() => store.list(), /内容与审核版本不一致/);
});
