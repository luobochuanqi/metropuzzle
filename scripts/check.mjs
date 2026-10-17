import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function javascriptFiles(directory) {
  return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? javascriptFiles(filename) : /\.(m?js)$/.test(entry.name) ? [filename] : [];
  });
}
const files = ['server.mjs', 'sw.js', ...['src', 'agent', 'services', 'tests', 'scripts'].flatMap(javascriptFiles)];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, stdio: 'inherit' });
  if (result.error) console.error(`无法检查 ${file}：${result.error.message}`);
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log(`语法检查通过：${files.length} 个 JavaScript 文件。`);
