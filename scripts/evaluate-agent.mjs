import { writeFile } from 'node:fs/promises';
import { generateAdventure } from '../agent/pipeline.js';
import { summarizeReport } from '../agent/evaluate.js';
import { THEMES } from '../src/data.js';
import { getAiConfig } from '../src/ai.js';

const live = process.argv.includes('--live');
const matrix = process.argv.includes('--matrix');
const outputIndex = process.argv.indexOf('--output');
const output = outputIndex >= 0 ? process.argv[outputIndex + 1] : null;
if (outputIndex >= 0 && (!output || output.startsWith('--'))) throw new Error('--output 后需要报告路径');
if (live && !getAiConfig(process.env)) throw new Error('真实模型评估需要完整的 AI_BASE_URL、AI_MODEL 与 AI_API_KEY；当前配置不足。');
const results = [];
for (const theme of THEMES) {
  for (const duration of matrix ? ['half', 'full'] : ['half']) {
    for (const transport of matrix ? ['walk', 'bike', 'metro'] : ['walk']) {
      for (const format of matrix ? ['region_unlock', 'score_rogaine', 'sequential_chain'] : ['region_unlock']) {
        const preferences = { themeId: theme.id, duration, transport, format };
        try {
          const result = await generateAdventure(preferences, { env: live ? process.env : {}, cache: false });
          results.push({ preferences, report: result.report });
          console.log(summarizeReport(result.report));
          if (live && result.report.mode !== 'ai-assisted') {
            console.error(`${theme.name}/${duration}/${transport}/${format} 模型未成功生成，本次返回精选内容。`);
            process.exitCode = 1;
          }
        } catch (error) {
          results.push({ preferences, error: error.code || 'GENERATION_FAILED', report: error.report || null });
          console.error(`${theme.name}/${duration}/${transport}/${format} 未通过：${error.code || 'GENERATION_FAILED'}`);
          process.exitCode = 1;
        }
      }
    }
  }
}
const report = { generatedAt: new Date().toISOString(), mode: live ? 'configured-provider' : 'offline', scope: 'current-catalog-regression', count: results.length, passed: results.filter((item) => item.report?.playable).length, aiGenerated: results.filter((item) => item.report?.mode === 'ai-assisted').length, results };
if (output) await writeFile(output, JSON.stringify(report, null, 2), 'utf8');
console.log(`目录回归：${report.passed}/${report.count} 可运行；不代表完整 PolisSH 基准集或实地核验。`);
if (live) console.log(`模型成功生成：${report.aiGenerated}/${report.count}；精选回退不计入模型成功数。`);
