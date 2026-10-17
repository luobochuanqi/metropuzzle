import test from 'node:test';
import assert from 'node:assert/strict';
import { streetMap, streetMapData } from '../src/street-map.js';
import { getOfficialAdventures } from '../src/adventure.js';
import * as engine from '../src/engine.js';
import { STOPS } from '../src/data.js';

test('街道地图只暴露当前可见点位，不把答案、隐藏节点及其路径写入页面',()=>{
  const route=getOfficialAdventures()[0], game=engine.createGame(route), visible=engine.availableStops(game);
  const options={pathIds:route.stops.map(s=>s.id),selectedId:route.stops.find(s=>!visible.some(v=>v.id===s.id))?.id,interactive:true};
  const data=streetMapData(visible,options), html=streetMap(visible,options);
  assert.equal(data.points.length,visible.length);
  assert.equal(data.selectedId,'');
  for(const stop of route.stops.filter(s=>!visible.some(v=>v.id===s.id))) {
    assert.ok(!data.pathIds.includes(stop.id));
    assert.ok(!html.includes(stop.name));
  }
  for(const point of data.points)assert.deepEqual(Object.keys(point).sort(),['coordinates','done','id','name','number']);
  assert.doesNotMatch(html,/"answers"|"question"|"unlock"|"hints"/);
});

test('地图拒绝无效坐标且保留公开地点原坐标，不移动点位伪造路线',()=>{
  const bad=[NaN,Infinity,91].map((lat,i)=>({...STOPS.peace,id:`bad-${i}`,coordinates:{lat,lng:121}}));
  const data=streetMapData([STOPS.peace,...bad,STOPS.bridge],{pathIds:['peace','bad-0','bridge'],solvedIds:['bridge']});
  assert.deepEqual(data.points.map(p=>p.id),['peace','bridge']);
  assert.deepEqual(data.points[0].coordinates,STOPS.peace.coordinates);
  assert.equal(data.points[1].done,true);
  assert.deepEqual(data.pathIds,['peace','bridge']);
  assert.deepEqual(streetMapData([]).points,[]);
});

test('地图数据与离线备用图转义地点文本，保留明确的路线说明',()=>{
  const html=streetMap([{...STOPS.peace,id:'x"<>',name:'<img src=x onerror=alert(1)>'}],{interactive:true});
  assert.doesNotMatch(html,/<img src=x|data-street-map="[^"]*<img/);
  assert.match(html,/&lt;img/);
  assert.match(html,/沿路网步行/);
  assert.doesNotMatch(html,/direction-trail|点位连接|虚线非步行导航/);
  assert.match(html,/street-map-fallback" hidden/);
});
