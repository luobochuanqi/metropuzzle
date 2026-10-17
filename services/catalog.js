import { validateSchema } from './mcp.js';

const km = (a, b) => {
  if (!a?.coordinates || !b?.coordinates) return null;
  const rad = (n) => n * Math.PI / 180;
  const dlat = rad(b.coordinates.lat - a.coordinates.lat); const dlng = rad(b.coordinates.lng - a.coordinates.lng);
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin(dlat / 2) ** 2 + Math.cos(rad(a.coordinates.lat)) * Math.cos(rad(b.coordinates.lat)) * Math.sin(dlng / 2) ** 2)));
};
function ctripUrl(value) {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && (url.hostname === 'ctrip.com' || url.hostname.endsWith('.ctrip.com') || url.hostname === 'trip.com' || url.hostname.endsWith('.trip.com')) ? url.href : null; } catch { return null; }
}
function collectRows(value, depth = 0) {
  if (depth > 4 || !value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.filter((v) => v && typeof v === 'object').slice(0, 30);
  const arrays = Object.values(value).filter(Array.isArray);
  if (arrays.length) return arrays.flatMap((rows) => collectRows(rows, depth + 1)).slice(0, 30);
  if (Object.values(value).some((v) => typeof v === 'string')) return [value];
  return Object.values(value).flatMap((v) => collectRows(v, depth + 1)).slice(0, 30);
}
export function serviceItems(data, tool, point, { allowRegional = false } = {}) {
  // 仅展示响应中实际存在的名称与携程链接；不推测价格、余票和优惠。
  const nameKeys = ['title', 'name', 'hotelName', 'HotelName', 'restaurantName', 'RestaurantName', 'productName', 'ProductName', 'trainNo', 'TrainNo', 'TrainNumber', 'flightNo', 'FlightNo', 'vehicleName', 'VehicleName'];
  const linkKeys = ['h5Url', 'H5Url', 'url', 'Url', 'detailUrl', 'DetailUrl', 'bookingUrl'];
  const rows = collectRows(data).flatMap((row) => tool === 'car_rental' && Array.isArray(row.vechileInfos) ? row.vechileInfos : [row]);
  return rows.flatMap((raw) => {
    const row = raw.basicInfo ? { ...raw, ...raw.basicInfo, coordinates: raw.additionalInfo?.coordinate } : raw;
    const key = nameKeys.find((k) => typeof row[k] === 'string' && row[k].trim());
    if (!key) return [];
    const title = row[key].slice(0, 160);
    const link = linkKeys.map((k) => ctripUrl(row[k])).find(Boolean) || ctripUrl(raw.urlInfo?.h5Url) || ctripUrl(raw.linkUrls?.cripH5) || ctripUrl(raw.linkUrls?.tripH5) || (tool === 'car_rental' ? raw.vendorInfos?.map((vendor) => ctripUrl(vendor.h5ListUrl)).find(Boolean) : null) || null;
    const lat = row.coordinates?.lat ?? row.latitude ?? row.Latitude;
    const lng = row.coordinates?.lng ?? row.longitude ?? row.Longitude;
    const coordinates = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
    const distanceKm = coordinates ? km(point, { coordinates }) : null;
    // “附近补给”只接纳可复核的 300 米范围；缺少坐标不包装成附近商家。
    if (tool === 'query_restaurant' && !allowRegional && (distanceKm === null || distanceKm > 0.3)) return [];
    const price = tool !== 'car_rental' && Number.isFinite(row.price) && row.price > 0 ? row.price : null;
    return [{ title, description: tool === 'car_rental' ? [row.brandName, row.seat ? `${row.seat} 座` : '', row.trans, '车型与取还车信息以携程详情为准，本页不显示租车价格。'].filter(Boolean).join(' · ') : (row.address || '可查看携程返回的详情；价格和可订状态请在携程确认。') + (tool === 'query_restaurant' && distanceKm === null ? ' · 未核实与当前地点的距离' : ''), bookingUrl: link, searchTerm: title, price, priceLabel: tool === 'query_hotel' ? '参考起价，日期与税费以预订页为准' : '参考起价，以预订页为准', distanceKm }];
  }).sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)).slice(0, 5);
}
export function serviceTriggers(route, { nodeId, nextNodeId } = {}) {
  const current = route.stops.find((s) => s.id === nodeId);
  const next = route.stops.find((s) => s.id === nextNodeId);
  const crossCity = route.scope === 'cross_city';
  const result = [];
  if (crossCity) result.push({ kind: 'transport', tools: ['query_train', 'query_flight', 'query_bus'], reason: '这条探索跨城市，需要安排去程交通。' });
  const end = route.stops.at(-1);
  if (crossCity || ((route.estimatedMinutes || 0) >= 480 && Number.isFinite(route.endDistanceFromCenterKm) && route.endDistanceFromCenterKm > 8)) result.push({ kind: 'hotel', tools: ['query_hotel'], reason: '探索结束较远或跨城，可查看落脚点。', point: end });
  const distance = km(current, next);
  if (route.transport === 'drive' || (distance !== null && distance > 6)) result.push({ kind: 'car', tools: ['car_rental'], reason: distance > 6 ? `选定两点直线相距约 ${distance.toFixed(1)} km，可比较交通方案。` : '你选择了自驾出行。', point: current });
  if (current && (current.hasTicket === true || current.has_ticket === true)) result.push({ kind: 'ticket', tools: ['query_ticket'], reason: '此地点有独立票务服务，外观观察任务仍可免费完成。', point: current });
  if (current && distance !== null && distance > 1.5) result.push({ kind: 'restaurant', tools: ['query_restaurant'], reason: `所选下一点直线约 ${distance.toFixed(1)} km，可寻找附近补给。`, point: current });
  return result;
}
export function queryArgs(tool, schema, route, point, params) {
  const city = route.destinationCity || route.city || '上海';
  const coordinates = point?.coordinates ? {latitude:point.coordinates.lat,longitude:point.coordinates.lng} : {};
  const candidates = {
    query_hotel: {cityName:city,...(point?{landmarkName:point.name,...coordinates}:{}),...(params.date?{checkInDate:params.date}:{}),...(params.checkout?{checkOutDate:params.checkout}:{})},
    query_ticket: {cityName:city,...(point?{scenicSpotName:point.name}:{}),resourceSize:3},
    query_restaurant: {city,...(point?{keyword:point.area || point.name}:{}),size:5},
    car_rental: {pickUpCity:city,returnCity:city},
    query_train: {fromCity:route.originCity || route.city || '上海',toCity:route.destinationCity,...(params.date?{departDate:params.date}:{})},
    query_flight: {fromCity:route.originCity || route.city || '上海',toCity:route.destinationCity,...(params.date?{departDate:params.date}:{})},
    query_bus: {from:route.originCity || route.city || '上海',to:route.destinationCity,date:params.date},
  };
  const values=candidates[tool]; if(!values)return null;
  if (!schema && ['query_hotel','query_train'].includes(tool)) return Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined));
  if (!schema?.properties) return null;
  const args=Object.fromEntries(Object.entries(values).filter(([key,value])=>value!==undefined && Object.hasOwn(schema.properties,key)));
  return validateSchema(args,schema)?args:null;
}
export async function getServiceModules(route, params, client) {
  let triggers = serviceTriggers(route, params).filter((item) => !params.kind || item.kind === params.kind);
  if(params.explicit === 'true' && ['hotel','ticket','restaurant','car'].includes(params.kind)) {
    const point=route.stops.find(s=>s.id===params.nodeId);
    if(point)triggers=[{kind:params.kind,tools:[{hotel:'query_hotel',ticket:'query_ticket',restaurant:'query_restaurant',car:'car_rental'}[params.kind]],point,reason:'你主动查看的可选服务，不是解谜条件。'}];
  }
  if (!triggers.length) return { modules: [], configured: client.configured, notice: '当前地点没有需要展示的旅行服务，继续探索即可。' };
  if (!client.configured) return { configured: false, notice: '未连接携程实时数据，暂不展示价格、库存或预订按钮。', modules: triggers.map((t) => ({ kind: t.kind, triggerReason: t.reason, status: 'unconfigured', source: null, fetchedAt: null, expiresAt: null, items: [], actions: t.point ? [{ type: 'copy', label: '复制地点名称', value: t.point.name }] : [] })) };
  const catalogue = await client.discover();
  const modules = await Promise.all(triggers.flatMap((trigger) => trigger.tools.map(async (tool) => {
    const schema = catalogue.tools.find((item) => item.name === tool)?.inputSchema;
    const args = queryArgs(tool, schema, route, trigger.point, params);
    if (!args) return { kind: trigger.kind, tool, triggerReason: trigger.reason, status: 'unsupported', items: [], notice: '尚无已核实的参数组合，未发送推测查询。' };
    const result = await client.call(tool, args, { force: params.refresh === true });
    const items = serviceItems(result.data, tool, trigger.point, {allowRegional:params.regional === 'true'});
    return { kind: trigger.kind, tool, triggerReason: trigger.reason, status: result.status, source: result.source, fetchedAt: result.fetchedAt, expiresAt: result.expiresAt, items, actions: [], notice: result.warnings?.join(' ') || (result.data && !items.length ? (tool === 'query_restaurant' && params.regional !== 'true' ? '当前响应中没有可核实在 300 米内的餐饮，可选择查看本区域餐饮。' : '当前查询未返回可展示的商品，未推测商品信息。') : '') };
  })));
  return { configured: true, modules, notice: '服务信息只供查询；是否可订和最终价格由携程确认。' };
}
