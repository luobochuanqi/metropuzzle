import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutMapStops, mapSvg } from '../src/map.js';
import { STOPS } from '../src/data.js';

test('密集地点的插画与双行名称不重叠、不越界，排布可重复',()=>{
  const clustered=Array.from({length:9},(_,i)=>({...STOPS.peace,id:`point-${i}`}));
  const points=layoutMapStops(clustered);
  assert.deepEqual(points,layoutMapStops(clustered));
  assert.equal(new Set(points.map(p=>p.stop.id)).size,9);
  points.forEach((a,i)=>{
    assert.ok(a.x-88>=0 && a.x+88<=640 && a.y-76>=65 && a.y+64<515);
    points.slice(i+1).forEach(b=>assert.ok(Math.abs(a.x-b.x)>=176 || Math.abs(a.y-b.y)>=140));
  });
  const bund=layoutMapStops([STOPS.bridge,STOPS.peace,STOPS.customs,STOPS.hsbc]);
  assert.ok(bund[0].y<bund[3].y,'外白渡桥仍位于南侧建筑的上方');
});

test('紧凑档案地图避让重叠编号，所有坐标有限且在画布内',()=>{
  const stops=Array.from({length:22},(_,i)=>({...STOPS.peace,id:`point-${i}`}));
  const points=layoutMapStops(stops,{compact:true});
  points.forEach((a,i)=>{
    assert.ok(Number.isFinite(a.x)&&Number.isFinite(a.y));
    assert.ok(a.x>=50&&a.x<=590&&a.y>=80&&a.y<=470);
    points.slice(i+1).forEach(b=>assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>39));
  });
  assert.deepEqual(layoutMapStops([]),[]);
});

test('手绘地图仅渲染传入的公开地点，保留点击和完成状态并转义文本',()=>{
  const stop={...STOPS.peace,name:'<script>地点&名称</script>'};
  const svg=mapSvg([stop],{interactive:true,solvedIds:['peace'],pathIds:['peace','secret-point']});
  assert.match(svg,/data-point="peace"/);
  assert.match(svg,/map-node-done/);
  assert.match(svg,/，已完成/);
  assert.match(svg,/&lt;script&gt;/);
  assert.doesNotMatch(svg,/<script>|secret-point|NaN|Infinity/);
  const next=mapSvg([stop]);
  assert.notEqual(svg.match(/id="([^"]+)-grain"/)[1],next.match(/id="([^"]+)-grain"/)[1]);
});
