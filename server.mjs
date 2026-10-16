import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { planRoute } from './src/engine.js';
import { addAiNarrative, getAiConfig } from './src/ai.js';

const PROJECT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const BODY_LIMIT = 16 * 1024;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function readBody(request) {
  if (Number(request.headers['content-length']) > BODY_LIMIT) {
    request.resume();
    return Promise.reject(requestError('请求内容过长，请缩短兴趣描述。', 413));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    request.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > BODY_LIMIT) {
        settled = true;
        chunks.length = 0;
        reject(requestError('请求内容过长，请缩短兴趣描述。', 413));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(requestError('请求内容不是有效的 JSON。'));
      }
    });
    request.on('error', () => {
      if (settled) return;
      settled = true;
      reject(requestError('请求被中断。'));
    });
  });
}

function validatePreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw requestError('请选择有效的探索偏好。');
  if (typeof value.themeId !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(value.themeId)) throw requestError('请选择有效的探索主题。');
  if (!['half', 'full'].includes(value.duration)) throw requestError('探索时长仅支持半日或全天。');
  if (!['walk', 'bike', 'metro'].includes(value.transport)) throw requestError('请选择步行、骑行或地铁。');
  if (value.interest !== undefined && (typeof value.interest !== 'string' || value.interest.length > 120)) throw requestError('兴趣描述最多 120 个字符。');
  return {
    themeId: value.themeId,
    duration: value.duration,
    transport: value.transport,
    interest: (value.interest || '').trim(),
  };
}

function allowedStaticPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.split('?')[0]);
  } catch {
    return null;
  }
  if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').some((part) => part === '.' || part === '..')) return null;
  if (pathname === '/' || pathname === '/index.html') return 'index.html';
  if (!/^\/(src|public)\/[a-zA-Z0-9_./-]+$/.test(pathname)) return null;
  if (pathname.split('/').some((part) => part.startsWith('.')) || pathname === '/src/ai.js') return null;
  const extension = path.extname(pathname);
  if (pathname.startsWith('/src/') && !['.js', '.css', '.svg'].includes(extension)) return null;
  if (!MIME_TYPES[extension] || extension === '.html') return null;
  return pathname.slice(1);
}

export function createServer({
  env = process.env,
  fetchImpl = globalThis.fetch,
  routePlanner = planRoute,
  root = PROJECT_ROOT,
  logger = console,
  aiTimeoutMs = 10_000,
} = {}) {
  return http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const pathname = (request.url || '/').split('?')[0];
    try {
      if (pathname === '/api/config') {
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET');
          return sendJson(response, 405, { error: '此接口仅支持 GET。' });
        }
        return sendJson(response, 200, { aiEnabled: Boolean(getAiConfig(env)), startPolicy: 'theme' });
      }
      if (pathname === '/api/routes') {
        if (request.method !== 'POST') {
          response.setHeader('Allow', 'POST');
          return sendJson(response, 405, { error: '此接口仅支持 POST。' });
        }
        if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          request.resume();
          return sendJson(response, 415, { error: '请使用 application/json 提交探索偏好。' });
        }
        const preferences = validatePreferences(await readBody(request));
        let route;
        try {
          route = routePlanner(preferences);
        } catch (error) {
          if (error instanceof TypeError || error instanceof RangeError || error?.code === 'INVALID_PREFERENCES') throw requestError('探索偏好不受支持，请重新选择。');
          throw error;
        }
        const result = await addAiNarrative(route, { env, fetchImpl, timeoutMs: aiTimeoutMs, logger });
        return sendJson(response, 200, result);
      }
      if (pathname.startsWith('/api/')) return sendJson(response, 404, { error: '接口不存在。' });
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.setHeader('Allow', 'GET, HEAD');
        return sendJson(response, 405, { error: '此资源仅支持 GET。' });
      }
      const relativePath = allowedStaticPath(request.url || '/');
      if (!relativePath) return sendJson(response, 404, { error: '未找到页面或资源。' });
      // 只公开界面资源，并校验真实路径以阻止符号链接越过项目目录。
      const [filePath, realRoot] = await Promise.all([realpath(path.join(root, relativePath)), realpath(root)]);
      if (!filePath.startsWith(`${realRoot}${path.sep}`)) return sendJson(response, 404, { error: '未找到页面或资源。' });
      if (!allowedStaticPath(`/${path.relative(realRoot, filePath).split(path.sep).join('/')}`)) return sendJson(response, 404, { error: '未找到页面或资源。' });
      const data = await readFile(filePath);
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream',
        'Content-Length': data.length,
        'Cache-Control': 'no-cache',
      });
      return response.end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return sendJson(response, 404, { error: '未找到页面或资源。' });
      if (error.status) return sendJson(response, error.status, { error: error.message });
      logger.error?.('[server] 请求处理失败。', error?.code || error?.name || 'UnknownError');
      return sendJson(response, 500, { error: '暂时无法完成请求，请稍后重试。' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT 必须是 1 至 65535 的整数。');
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.on('error', (error) => {
      console.error('城境探谜启动失败：', error.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请设置其他 PORT。` : error.code);
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      const displayHost = host.includes(':') ? `[${host}]` : host;
      console.log(`城境探谜 · Local: http://${displayHost}:${port}`);
      console.log(getAiConfig() ? '模式：AI 选择起点 · 精选谜题' : '模式：按主题选择示范起点 · 精选路线与剧情（无需 API 密钥）');
    });
  }
}
