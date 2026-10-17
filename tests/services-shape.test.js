import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceItems, serviceTriggers, queryArgs, getServiceModules } from '../services/catalog.js';
import { validateSchema } from '../services/mcp.js';

// 手写最小协议样本，保留已验证的字段拼写，不含凭证或实际订单信息。
const point = { id: 'public-place', name: '样例地标', area: '样例街区', coordinates: { lat: 31.2, lng: 121.4 }, initiallyVisible: true, hasTicket: false };
const route = { city: '上海', scope: 'district', transport: 'walk', estimatedMinutes: 120, stops: [point] };
const text = { type: 'string' };
const number = { type: 'number' };
const schemas = {
  query_hotel: { type: 'object', properties: { cityName: text, landmarkName: text, latitude: number, longitude: number, checkInDate: text, checkOutDate: text, keyword: text }, required: ['cityName'], additionalProperties: false },
  query_ticket: { type: 'object', properties: { cityName: text, scenicSpotName: text, resourceSize: { type: 'integer' }, keyword: text }, required: ['cityName'], additionalProperties: false },
  query_restaurant: { type: 'object', properties: { city: text, keyword: text, size: { type: 'integer' } }, required: ['city'], additionalProperties: false },
  car_rental: { type: 'object', properties: { pickUpCity: text, returnCity: text }, required: ['pickUpCity', 'returnCity'], additionalProperties: false },
};

test('酒店和门票读取basicInfo、coordinate与h5Url，并保留真实参考价和距离', () => {
  for (const [tool, title, price] of [['query_hotel', '样例酒店', 688], ['query_ticket', '样例景点', 180]]) {
    const items = serviceItems({ data: [{
      basicInfo: { name: title, price, address: '样例路 1 号' },
      additionalInfo: { coordinate: { lat: 31.2001, lng: 121.4 } },
      urlInfo: { h5Url: 'https://m.ctrip.com/example/item' },
    }] }, tool, point);
    assert.equal(items.length, 1);
    assert.equal(items[0].title, title);
    assert.equal(items[0].price, price);
    assert.equal(items[0].bookingUrl, 'https://m.ctrip.com/example/item');
    assert.ok(items[0].distanceKm > 0 && items[0].distanceKm < 0.02);
    assert.match(items[0].priceLabel, /参考起价/);
  }
  assert.equal(serviceItems([{ basicInfo: { name: '无有效报价', price: '688' } }], 'query_hotel', point)[0].price, null);
});

test('餐饮cripH5支持真实字段拼写，无坐标默认剔除，区域模式明确未知距离', () => {
  const data = { data: [{ name: '样例餐厅', address: '样例街区', averagePrice: 120, linkUrls: { cripH5: 'https://m.ctrip.com/example/restaurant' } }] };
  assert.deepEqual(serviceItems(data, 'query_restaurant', point), []);
  const items = serviceItems(data, 'query_restaurant', point, { allowRegional: true });
  assert.equal(items.length, 1);
  assert.equal(items[0].bookingUrl, 'https://m.ctrip.com/example/restaurant');
  assert.equal(items[0].distanceKm, null);
  assert.match(items[0].description, /未核实与当前地点的距离/);
  assert.equal(items[0].price, null);
});

test('租车展开vechileInfos并读取vendorInfos.h5ListUrl，任何dailyPrice都不作为报价', () => {
  const data = { data: [{ vehicleGroupName: '样例车型组', dailyPrice: '1', vechileInfos: [
    { productName: '样例车型 A', brandName: '品牌 A', seat: '5', trans: '自动挡', dailyPrice: '299.0', price: 299, vendorInfos: [{ h5ListUrl: 'https://m.ctrip.com/example/car-a' }] },
    { productName: '样例车型 B', dailyPrice: 399, vendorInfos: [{ h5ListUrl: 'https://untrusted.example/car' }, { h5ListUrl: 'https://car.ctrip.com/example/car-b' }] },
  ] }] };
  const items = serviceItems(data, 'car_rental', point);
  assert.deepEqual(items.map((item) => item.title), ['样例车型 A', '样例车型 B']);
  assert.deepEqual(items.map((item) => item.bookingUrl), ['https://m.ctrip.com/example/car-a', 'https://car.ctrip.com/example/car-b']);
  assert.ok(items.every((item) => item.price === null));
  assert.match(items[0].description, /品牌 A · 5 座 · 自动挡/);
  assert.match(items[0].description, /不显示租车价格/);
});

test('四类查询只使用schema公布的字段，酒店门票不混用互斥keyword', () => {
  const params = { date: '2026-10-20', checkout: '2026-10-21' };
  const expected = {
    query_hotel: { cityName: '上海', landmarkName: '样例地标', latitude: 31.2, longitude: 121.4, checkInDate: '2026-10-20', checkOutDate: '2026-10-21' },
    query_ticket: { cityName: '上海', scenicSpotName: '样例地标', resourceSize: 3 },
    query_restaurant: { city: '上海', keyword: '样例街区', size: 5 },
    car_rental: { pickUpCity: '上海', returnCity: '上海' },
  };
  for (const [tool, schema] of Object.entries(schemas)) {
    const args = queryArgs(tool, schema, route, point, params);
    assert.deepEqual(args, expected[tool]);
    assert.equal(validateSchema(args, schema), true);
  }
  const stricter = { ...schemas.car_rental, required: [...schemas.car_rental.required, 'pickUpTime'], properties: { ...schemas.car_rental.properties, pickUpTime: text } };
  assert.equal(queryArgs('car_rental', stricter, route, point, params), null);
  assert.deepEqual(queryArgs('query_hotel', { type: 'object', properties: { cityName: text }, required: ['cityName'], additionalProperties: false }, route, point, params), { cityName: '上海' });
});

test('主动选择可查询四类可选服务，无门票地点也能查询但不会变成解谜条件', async () => {
  const calls = [];
  const client = {
    configured: true,
    async discover() { return { tools: Object.entries(schemas).map(([name, inputSchema]) => ({ name, inputSchema })) }; },
    async call(tool, args, options) {
      calls.push({ tool, args, options });
      return { status: 'live', source: 'ctrip', fetchedAt: '2026-10-17T00:00:00Z', expiresAt: '2026-10-17T00:10:00Z', data: [] };
    },
  };
  assert.deepEqual(serviceTriggers(route, { nodeId: point.id }), []);
  assert.deepEqual((await getServiceModules(route, { nodeId: point.id }, client)).modules, []);
  assert.equal(calls.length, 0);
  for (const [kind, tool] of Object.entries({ hotel: 'query_hotel', ticket: 'query_ticket', restaurant: 'query_restaurant', car: 'car_rental' })) {
    const result = await getServiceModules(route, { nodeId: point.id, kind, explicit: 'true', refresh: true }, client);
    assert.equal(result.modules.length, 1);
    assert.equal(result.modules[0].kind, kind);
    assert.equal(result.modules[0].tool, tool);
    assert.match(result.modules[0].triggerReason, /主动查看.*不是解谜条件/);
    assert.equal(calls.at(-1).tool, tool);
    assert.equal(validateSchema(calls.at(-1).args, schemas[tool]), true);
    assert.equal(calls.at(-1).options.force, true);
  }
  assert.equal(point.hasTicket, false);
  assert.equal(calls.length, 4);
});

test('区域餐饮参数传到适配层，缺坐标时保留明确说明', async () => {
  const client = {
    configured: true,
    async discover() { return { tools: [{ name: 'query_restaurant', inputSchema: schemas.query_restaurant }] }; },
    async call() { return { status: 'live', source: 'ctrip', data: [{ name: '区域餐厅', linkUrls: { cripH5: 'https://m.ctrip.com/example/regional' } }] }; },
  };
  const params = { nodeId: point.id, kind: 'restaurant', explicit: 'true' };
  const near = (await getServiceModules(route, params, client)).modules[0];
  assert.deepEqual(near.items, []);
  assert.match(near.notice, /没有可核实在 300 米内/);
  const regional = (await getServiceModules(route, { ...params, regional: 'true' }, client)).modules[0];
  assert.equal(regional.items.length, 1);
  assert.equal(regional.items[0].distanceKm, null);
  assert.match(regional.items[0].description, /未核实/);
});
