import test from 'node:test';
import assert from 'node:assert/strict';
import { createWalkingRouter, walkingPoints, parseWalkingRoute } from '../services/walking-route.js';
import { createWalkingRouteLoader, walkingRouteLabel } from '../src/walking-route.js';
import { streetMapData, streetMap } from '../src/street-map.js';
import { createServer } from '../server.mjs';
import { getOfficialAdventures } from '../src/adventure.js';
import * as engine from '../src/engine.js';

const points = [{lat:31.2463,lng:121.4801},{lat:31.2451,lng:121.4866},{lat:31.2392,lng:121.4854}];
const fixture = () => ({code:'Ok',routes:[{distance:1798.3,duration:1450.7,geometry:{type:'LineString',coordinates:[[121.4801,31.2463],[121.4804,31.2462],[121.482,31.2458],[121.4866,31.2451],[121.4854,31.2392]]}}],waypoints:points.map(()=>({distance:20}))});
const response = data => new Response(JSON.stringify(data));
const logger = {warn(){},error(){}};

test('使用实际 foot 服务的完整道路几何，并保留道路弯折而非直连点位',async()=>{
  let request;
  const router=createWalkingRouter({fetchImpl:async(url,options)=>{request={url:new URL(url),options};return response(fixture());},logger});
  const route=await router(points);
  assert.match(request.url.pathname,/routed-foot\/route\/v1\/foot\//);
  assert.equal(request.url.searchParams.get('overview'),'full');
  assert.equal(request.url.searchParams.get('geometries'),'geojson');
  assert.equal(request.url.searchParams.get('radiuses'),'200;200;200');
  assert.match(request.options.headers['User-Agent'],/Metropuzzle/);
  assert.deepEqual(route.geometry,fixture().routes[0].geometry);
  assert.ok(route.geometry.coordinates.length>points.length);
  assert.equal(walkingRouteLabel(route),'步行 1.8 公里 · 约 25 分钟');
});

test('相同并发请求合并，成功结果持久缓存；不同路线请求排队限速',async()=>{
  let count=0;const starts=[], values=new Map();
  const cache={get:async key=>values.get(key),set:async(key,value,ttl)=>{assert.equal(ttl,86400000);values.set(key,value);}};
  const router=createWalkingRouter({cache,intervalMs:40,logger,fetchImpl:async()=>{count++;starts.push(Date.now());return response(fixture());}});
  const [a,b]=await Promise.all([router(points),router(points)]);
  assert.deepEqual(a,b);assert.equal(count,1);
  await router(points);assert.equal(count,1);
  await router([...points].reverse());assert.equal(count,2);
  assert.ok(starts[1]-starts[0]>=38);
});

test('拒绝越界坐标、重复地点、过量地点，不发送外部请求',async()=>{
  for(const invalid of [null,[],[points[0]],Array(25).fill(points[0]),[points[0],points[0]],[points[0],{lat:NaN,lng:121}],[points[0],{lat:39.9,lng:116.4}]])assert.throws(()=>walkingPoints(invalid),{status:400});
});

test('无路可走、异常几何或离道路太远时返回错误，不制造直线兜底',()=>{
  assert.throws(()=>parseWalkingRoute({code:'NoRoute'},3),{status:422});
  for(const mutate of [d=>d.routes[0].geometry.coordinates=[],d=>d.routes[0].geometry.coordinates[0]=[Infinity,31],d=>d.routes[0].duration=-1,d=>d.waypoints[0].distance=201,d=>d.waypoints.pop()]){
    const data=fixture();mutate(data);assert.throws(()=>parseWalkingRoute(data,3),{status:502});
  }
});

test('上游限流和超时显式报错，失败短暂冷却且不写成功缓存',async()=>{
  for(const fetchImpl of [async()=>new Response('',{status:429}),async()=>{throw new DOMException('timeout','TimeoutError');},async()=>new Response('not json')]){
    let calls=0;
    const router=createWalkingRouter({logger,fetchImpl:async(...args)=>{calls++;return fetchImpl(...args);},cache:{get:async()=>null,set:async()=>assert.fail('失败不能缓存为路线')}});
    await assert.rejects(router(points));await assert.rejects(router(points));assert.equal(calls,1);
  }
});

test('浏览器重复选择复用路线，地点解锁改变路径后重新请求；不传题目或隐藏节点',async()=>{
  const game=engine.createGame(getOfficialAdventures()[0]), visible=engine.availableStops(game);
  const data=streetMapData(visible,{pathIds:game.route.stops.map(s=>s.id)});
  const ordered=data.pathIds.map(id=>data.points.find(p=>p.id===id));
  const calls=[];
  const loader=createWalkingRouteLoader({fetchImpl:async(url,options)=>{calls.push(JSON.parse(options.body));return response(parseWalkingRoute(fixture(),3));}});
  await Promise.all([loader(ordered),loader(ordered)]);
  await loader(ordered);assert.equal(calls.length,1);
  assert.deepEqual(calls[0],{points:ordered.map(p=>p.coordinates)});
  assert.equal(JSON.stringify(calls).includes('answers'),false);
  const hidden=game.route.stops.find(p=>!visible.some(v=>v.id===p.id));
  assert.ok(hidden);
  await loader([...ordered,hidden]);assert.equal(calls.length,2);
  assert.doesNotMatch(streetMap(visible,{pathIds:game.route.stops.map(s=>s.id)}),/direction-trail/);
});

test('浏览器加载失败没有虚构几何，主动重试可以恢复',async()=>{
  let attempts=0;
  const loader=createWalkingRouteLoader({fetchImpl:async()=>++attempts===1?new Response('{"error":"暂不可用"}',{status:502}):response(parseWalkingRoute(fixture(),3))});
  const stops=points.map(coordinates=>({coordinates}));
  await assert.rejects(loader(stops),/暂不可用/);
  await assert.rejects(loader(stops),/暂不可用/);assert.equal(attempts,1);
  assert.equal((await loader(stops,{retry:true})).mode,'foot');assert.equal(attempts,2);
});

test('步行接口检查方法、内容类型、坐标，并返回真实路由响应',async t=>{
  let calls=0;
  const server=createServer({env:{},dbPath:':memory:',logger,fetchImpl:async()=>{calls++;return response(fixture());}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const base=`http://127.0.0.1:${server.address().port}/api/walking-route`;
  assert.equal((await fetch(base)).status,405);
  assert.equal((await fetch(base,{method:'POST',body:'{}'})).status,415);
  assert.equal((await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"points":[]}'})).status,400);
  assert.equal(calls,0);
  const result=await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({points})});
  assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'no-store');
  const data=await result.json();assert.equal(data.mode,'foot');assert.equal(data.geometry.coordinates.length,5);assert.equal(calls,1);
});
