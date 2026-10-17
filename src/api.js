import { createId } from './identity.js';
import { getExplorerId } from './storage.js';
let explorerId;
try { explorerId = getExplorerId(localStorage); } catch { explorerId = createId(); }
export async function request(path, body, options = {}) {
  let response;
  try {
    response = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-Explorer-Id': explorerId }, body: body === undefined ? undefined : JSON.stringify(body), signal: options.signal || AbortSignal.timeout(20000) });
  } catch (cause) {
    const error = new Error('暂时无法连接服务，已保留本机进度'); error.offline = true; error.cause = cause; throw error;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.error?.message || data.error || data.message || '请求未完成，请重试'); error.status = response.status; error.data = data; throw error; }
  return data;
}
export async function generateStream(preferences, { onStage, signal } = {}) {
  const response = await fetch('/api/adventures/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Explorer-Id': explorerId }, body: JSON.stringify(preferences), signal });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error?.message || data.error || '生成请求未完成'); }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return response.json();
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let result;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
      let split;
      while ((split = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, split); buffer = buffer.slice(split + 2);
        const name = chunk.match(/^event:\s*(.+)$/m)?.[1] || 'message';
        const raw = chunk.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        if (!raw) continue;
        const data = JSON.parse(raw);
        if (name === 'stage') onStage?.(data);
        if (name === 'result') result = data;
        if (name === 'error') throw new Error(data.message || data.error || '生成未完成');
      }
      if (done) break;
    }
  } finally { reader.releaseLock(); }
  if (!result) throw new Error('生成连接中断，请重试；已有旅程不受影响');
  return result;
}
