import test from 'node:test';
import assert from 'node:assert/strict';
import { mapPositions, layoutMapStops, mapSvg, relativeDirection } from '../src/map.js';
import { STOPS } from '../src/data.js';

test('地点保持真实相对方位；名称避让和紧凑模式不移动坐标',()=>{
  const stops=[STOPS.bridge,STOPS.peace,STOPS.customs,STOPS.hsbc];
  const raw=mapPositions(stops), labeled=layoutMapStops(stops), compact=layoutMapStops(stops,{compact:true});
  raw.forEach((a,i)=>{
    assert.equal(labeled[i].x,a.x);assert.equal(labeled[i].y,a.y);
    assert.equal(compact[i].x,a.x);assert.equal(compact[i].y,a.y);
    raw.slice(i+1).forEach(b=>{
      assert.equal(Math.sign(a.x-b.x),Math.sign(a.stop.coordinates.lng-b.stop.coordinates.lng));
      assert.equal(Math.sign(a.y-b.y),-Math.sign(a.stop.coordinates.lat-b.stop.coordinates.lat));
    });
  });
  assert.deepEqual(mapPositions([]),[]);
  assert.deepEqual(layoutMapStops(stops),labeled);
});

test('密集地点只避让名称，名称不重叠或越界，不伪造地点位置',()=>{
  const stops=Array.from({length:9},(_,i)=>({...STOPS.peace,id:`point-${i}`,name:'上海历史建筑地点名称'}));
  const points=layoutMapStops(stops);
  points.forEach((a,i)=>{
    assert.equal(a.x,320);assert.equal(a.y,270);
    const r=a.label;assert.ok(r.x>=20 && r.x+r.width<=620 && r.y>=82 && r.y+r.height<=492);
    points.slice(i+1).forEach(b=>{
      const s=b.label;assert.ok(r.x+r.width<=s.x || s.x+s.width<=r.x || r.y+r.height<=s.y || s.y+s.height<=r.y);
    });
  });
});

test('方位以指定地点为参照，覆盖八方向和同一点',()=>{
  const origin={coordinates:{lng:121,lat:31}};
  const offsets=[[0,1,'北'],[1,1,'东北'],[1,0,'东'],[1,-1,'东南'],[0,-1,'南'],[-1,-1,'西南'],[-1,0,'西'],[-1,1,'西北']];
  for(const [lng,lat,name] of offsets) assert.equal(relativeDirection(origin,{coordinates:{lng:121+lng*.001,lat:31+lat*.001}}),`${name}侧`);
  assert.equal(relativeDirection(origin,origin),'参照点');
});

test('方位图只包含公开地点，并保留选择、完成状态和转义',()=>{
  const stop={...STOPS.peace,name:'<script>地点&名称</script>'};
  const svg=mapSvg([stop],{interactive:true,selectionOnly:true,selectedId:'peace',solvedIds:['peace'],pathIds:['peace','secret-point']});
  assert.match(svg,/data-map-select="peace"/);
  assert.match(svg,/aria-pressed="true"/);
  assert.match(svg,/map-node-done/);
  assert.match(svg,/，已完成/);
  assert.match(svg,/&lt;script&gt;/);
  assert.doesNotMatch(svg,/<script>|secret-point|NaN|Infinity|当前位置/);
  assert.match(mapSvg([STOPS.peace],{interactive:true}),/data-point="peace"/);
});
