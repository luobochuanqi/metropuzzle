export function evaluateAdventure(verdict, { durationMs = 0, modelCalls = 0, tokens = null, cacheHits = 0, retries = 0 } = {}) {
  const checks = verdict.checks || [];
  const evidence = checks.filter((check) => check.ruleId === 'grounding.evidence');
  const checksOf = (status) => checks.filter((check) => check.status === status).length;
  return {
    scope: 'deterministic-local-checks',
    counts: { total: checks.length, passed: checksOf('pass'), failed: checksOf('fail'), unknown: checksOf('unknown') },
    featureCoverage: evidence.length ? evidence.filter((check) => check.status === 'pass').length / evidence.length : null,
    featureCount: evidence.length,
    unknownCount: checksOf('unknown'),
    fieldVerification: 'not-certified', antiSearch: 'unchecked', roadNetwork: 'estimated',
    durationMs: Math.max(0, Math.round(durationMs)), modelCalls, tokens, cacheHits, retries,
    semanticJudge: { status: 'not-run', score: null },
  };
}

export function validateJudgeResponse(value, inputTexts) {
  if (!value || !Number.isFinite(value.score) || value.score < 1 || value.score > 5 || !['high', 'medium', 'low'].includes(value.confidence) || !Array.isArray(value.evidence) || !value.evidence.length) return false;
  const corpus = Object.values(inputTexts || {}).filter((item) => typeof item === 'string');
  return value.evidence.every((item) => typeof item.quote === 'string' && item.quote.trim() && typeof item.reason === 'string' && item.reason.trim() && corpus.some((text) => text.includes(item.quote)));
}

export function summarizeReport(report) {
  return [
    `Agent 评测 ${report.runId}`,
    `模式：${report.mode}；结果：${report.status}；可运行：${report.playable ? '是' : '否'}`,
    `阶段：${report.stages.map((stage) => `${stage.id} ${stage.status} ${stage.durationMs}ms`).join(' / ')}`,
    `检查：通过 ${report.metrics.counts.passed}；失败 ${report.metrics.counts.failed}；未知 ${report.metrics.counts.unknown}`,
    `特征证据覆盖：${report.metrics.featureCoverage === null ? '未统计' : `${Math.round(report.metrics.featureCoverage * 100)}%`}；模型调用 ${report.metrics.modelCalls} 次；token ${report.metrics.tokens ?? '未返回'}`,
    '现场可达、抗检索、实时路网与语义评分不因结构测试通过而自动获证。',
  ].join('\n');
}
