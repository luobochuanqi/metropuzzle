import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createId } from '../src/identity.js';

test('HTTP 环境没有 randomUUID 时仍生成可用的匿名身份', () => {
  const insecureContextCrypto = { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) };
  const ids = new Set(Array.from({ length: 1000 }, () => createId(insecureContextCrypto)));
  assert.equal(ids.size, 1000);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('优先使用浏览器原生 UUID，缺少安全随机数时明确失败', () => {
  assert.equal(createId({ randomUUID: () => 'native-id' }), 'native-id');
  assert.throws(() => createId({}), /安全随机数/);
});
