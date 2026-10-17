import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { planAdventure } from '../src/adventure.js';
import { createReview, createReviewStore, applyReviewAction, transitionLifecycle, lifecycleMetrics, exportReviewHtml, reviewCoverage } from '../services/review.js';

const args = process.argv.slice(2);
const command = args.shift();
const options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!args[i]?.startsWith('--') || !args[i + 1] || args[i + 1].startsWith('--')) { console.error('参数格式：--名称 值；运行 help 查看用法。'); process.exit(1); }
  options[args[i].slice(2)] = args[i + 1];
}
const usage = `本地策划审核（不会加载 .env、调用模型、发布网站或更改玩家进度）
  node scripts/review-adventure.mjs init --route 活动.json --reviewer 审核者
  node scripts/review-adventure.mjs init --theme history --duration half --reviewer 审核者
  node scripts/review-adventure.mjs list
  node scripts/review-adventure.mjs show --id 审核ID
  node scripts/review-adventure.mjs export --id 审核ID --out 审核.html
  node scripts/review-adventure.mjs action --id 审核ID --file 动作.json --reviewer 审核者
  node scripts/review-adventure.mjs metrics --id 审核ID --file 会话导出.json
  node scripts/review-adventure.mjs transition --id 审核ID --to archived --file 会话导出.json --reviewer 审核者 --note 理由
  node scripts/review-adventure.mjs transition --id 审核ID --to official --reviewer 审核者 --note 理由
  node scripts/review-adventure.mjs draft --id 审核ID --out 活动版本.json
  node scripts/review-adventure.mjs corrections --id 审核ID --out 人工修正.json
所有命令可添加 --db .local/review.json；详见 docs/review-workflow.md。`;
function json(path) {
  if (!path) throw new Error('缺少 JSON 文件路径');
  const text = readFileSync(path, 'utf8');
  if (text.length > 5 * 1024 * 1024) throw new Error('输入 JSON 不得超过 5 MiB');
  return JSON.parse(text);
}
function output(path, text) {
  if (!path) throw new Error('缺少 --out 输出路径');
  const file = resolve(path); mkdirSync(dirname(file), { recursive: true });
  // 显式避免覆盖源码或已有证据；需要更新输出时请指定新文件名。
  writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ output: file }));
}
function summary(record) {
  return { reviewId: record.reviewId, adventureId: record.adventureId, revision: record.revision, lifecycle: record.lifecycle, certification: record.certification, productionApproved: false, playable: record.verdict.playable, priority: record.priority, coverage: reviewCoverage(record), auditEntries: record.audit.length };
}
try {
  if (!command || ['help', '--help'].includes(command)) console.log(usage);
  else {
    const store = createReviewStore(options.db);
    if (command === 'init') {
      const data = options.route ? json(options.route) : options.theme ? planAdventure({ themeId: options.theme, duration: options.duration || 'half', format: options.format || 'region_unlock' }) : null;
      if (!data) throw new Error('init 需要 --route，或使用 --theme 创建精选内容草稿');
      const record = createReview(data.route || data, options.reviewer);
      store.save(record); console.log(JSON.stringify(summary(record), null, 2));
    } else if (command === 'list') console.log(JSON.stringify(store.list(), null, 2));
    else {
      const current = store.get(options.id);
      if (command === 'show') console.log(JSON.stringify(summary(current), null, 2));
      else if (command === 'export') output(options.out, exportReviewHtml(current));
      else if (command === 'draft') output(options.out, JSON.stringify({ route: current.route, review: summary(current), audit: current.audit }, null, 2));
      else if (command === 'corrections') output(options.out, JSON.stringify({ reviewId: current.reviewId, approvedExamples: current.corrections.filter((item) => item.approved && current.approvedRevision === current.revision && item.approvedAtRevision === current.revision).map((item) => ({ stopId: item.stopId, question: item.after.question, answers: item.after.answers, features: item.after.features, provenance: item.after.provenance, reviewer: item.reviewer, note: item.note })) }, null, 2));
      else if (command === 'metrics') console.log(JSON.stringify(lifecycleMetrics(current, json(options.file)), null, 2));
      else if (command === 'action' || command === 'transition') {
        const updated = command === 'action' ? applyReviewAction(current, json(options.file), options.reviewer) : transitionLifecycle(current, options.to, options.reviewer, { note: options.note, data: options.file ? json(options.file) : undefined, dataPath: options.file });
        store.save(updated, current.audit.at(-1)?.hash); console.log(JSON.stringify(summary(updated), null, 2));
      } else throw new Error('未知命令；运行 help 查看用法');
    }
  }
} catch (error) { console.error(`审核操作未完成：${error.message}`); process.exitCode = 1; }
