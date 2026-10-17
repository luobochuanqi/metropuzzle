import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getCatalog } from '../src/catalog.js';
import { getOfficialAdventures } from '../src/adventure.js';
import { createGame, availableStops } from '../src/engine.js';
import { PLACE_PHOTOS } from '../src/place-photos.js';
import { photoFor, placeImage, placeImageCredits } from '../src/place-image.js';

test('所有内置地点各有一张独立的本地实景图片和许可记录',()=>{
  const catalog=getCatalog(), hashes=new Set();
  assert.deepEqual(Object.keys(PLACE_PHOTOS).sort(),catalog.map(s=>s.id).sort());
  for(const stop of catalog) {
    const photo=photoFor(stop);
    assert.ok(photo,stop.name);
    assert.match(photo.src,/^\/public\/places\/[a-z]+\.webp$/);
    const bytes=readFileSync(new URL('..'+photo.src,import.meta.url));
    assert.equal(bytes.toString('ascii',8,12),'WEBP');
    assert.ok(bytes.length>10000);
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
    assert.match(photo.source,/^https:\/\/commons.wikimedia.org\/wiki\/File:/);
    assert.match(photo.license,/^CC(0| BY)/);
    assert.match(photo.licenseUrl,/^https?:\/\/creativecommons.org\//);
    assert.ok(photo.author && photo.alt);
    assert.equal((placeImage(stop,{hero:true}).match(/<img /g)||[]).length,1);
  }
  assert.equal(hashes.size,catalog.length,'不同地点不可重复使用同一张通用图片');
});

test('旧存档只凭原地点身份即可取图，不覆盖自定义同 ID 地点',()=>{
  const stop={id:'peace',name:'和平饭店北楼'};
  assert.equal(photoFor(stop).src,'/public/places/peace.webp');
  assert.equal(photoFor({...stop,name:'另一处地点'}),null);
  assert.equal(placeImage({id:'unknown',name:'未知地点'}),'');
  assert.match(placeImage(stop,{hero:true}),/图片来源/);
  assert.match(placeImage(stop),/loading="lazy"/);
});

test('公开地点图和署名不生成隐藏地点的图片请求或名称',()=>{
  const game=createGame(getOfficialAdventures()[0]),visible=availableStops(game);
  const html=visible.map(s=>placeImage(s)).join('')+placeImageCredits(visible);
  for(const stop of game.route.stops.filter(s=>!visible.some(v=>v.id===s.id))) {
    assert.ok(!html.includes(PLACE_PHOTOS[stop.id].src));
    assert.ok(!html.includes(stop.name));
  }
});
