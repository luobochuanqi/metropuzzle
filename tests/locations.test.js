import test from 'node:test';
import assert from 'node:assert/strict';
import { getCatalog } from '../src/catalog.js';
import { getOfficialAdventures } from '../src/adventure.js';
import { createGame, selectStop, answer, availableStops } from '../src/engine.js';
import { loadProgress } from '../src/storage.js';
import { refreshStopLocation, locationCoordinates } from '../src/locations.js';
import { streetMapData } from '../src/street-map.js';
import { createStore } from '../services/store.js';

function oldGame() {
  let game=createGame(getOfficialAdventures()[0]);
  game=selectStop(game,'peace');
  game=answer(game,game.route.stops[game.index].answers[0]).game;
  // 模拟升级前已经作答的真实存档，不重做剧情或解锁图。
  game.route.stops.find(s=>s.id==='peace').coordinates={lat:31.2392,lng:121.4854};
  game.route.stops.find(s=>s.id==='chenyi').coordinates={lat:31.2390,lng:121.4864};
  return game;
}

function assertProgressPreserved(before,after) {
  const {route:oldRoute,...oldProgress}=before, {route:newRoute,...newProgress}=after;
  assert.deepEqual(newProgress,oldProgress);
  const {stops:oldStops,...oldStory}=oldRoute, {stops:newStops,...newStory}=newRoute;
  assert.deepEqual(newStory,oldStory);
  for(const [i,stop] of newStops.entries()) {
    for(const field of ['question','answers','hints','clue','unlockRequires','initiallyVisible']) assert.deepEqual(stop[field],oldStops[i][field]);
  }
  assert.deepEqual(availableStops(after).map(s=>s.id),availableStops(before).map(s=>s.id));
  assert.deepEqual(newStops.find(s=>s.id==='peace').coordinates,locationCoordinates('peace'));
  assert.deepEqual(newStops.find(s=>s.id==='chenyi').coordinates,locationCoordinates('chenyi'));
}

test('所有内置地点有同一坐标系和可追溯地图证据，不能冒充现场核验',()=>{
  const catalog=getCatalog();
  assert.equal(catalog.length,22);
  for(const stop of catalog) {
    assert.equal(stop.coordinateSystem,'WGS84');
    assert.equal(stop.coordinatesReviewStatus,'map_verified');
    assert.match(stop.coordinateSource.url,/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/);
    assert.equal(stop.coordinateSource.fieldVerified,false);
    assert.equal(stop.access.currentAccessVerified,false);
  }
  assert.equal(catalog.find(s=>s.id==='sihang').reviewStatus,'pending_field_review');
  assert.equal(catalog.find(s=>s.id==='fuxing').coordinateSource.kind,'gate');
  assert.equal(catalog.find(s=>s.id==='bridge').coordinateSource.kind,'bridge_south_end');
});

test('旧浏览器存档恢复时修正地点，保留答题、剧情、解锁和时间',()=>{
  const game=oldGame(), snapshot=structuredClone(game);
  const loaded=loadProgress({getItem:()=>JSON.stringify({version:2,active:game,history:[]})});
  assert.equal(loaded.warning,'');
  assertProgressPreserved(game,loaded.data.active);
  assert.deepEqual(game,snapshot);
});

test('旧数据库活动与会话读取修正坐标，不写回进度或更改评分版本',()=>{
  const store=createStore(), game=oldGame(), owner=store.visitor('coordinate-migration-test');
  try {
    store.putAdventure(game.route);
    const session=store.createSession(owner,game.route.id,game,'demo');
    store.rating(session.id,owner,4);
    const restored=store.session(session.id,owner);
    assertProgressPreserved(game,restored.game);
    assert.equal(restored.version,1);
    assert.equal(restored.rating,4);
    assert.equal(restored.createdAt,session.createdAt);
    assert.equal(restored.updatedAt,session.updatedAt);
    assert.deepEqual(store.sessions(owner)[0].game,restored.game);
    for(const route of [store.adventure(game.route.id,owner),...store.publicAdventures()]) {
      assert.deepEqual(route.stops.find(s=>s.id==='peace').coordinates,locationCoordinates('peace'));
    }
  } finally {store.close();}
});

test('地图修正旧公开点坐标但不泄漏隐藏点，也不覆盖同 ID 自定义地点',()=>{
  const game=oldGame(), visible=availableStops(game);
  const data=streetMapData(visible,{pathIds:game.route.stops.map(s=>s.id)});
  assert.deepEqual(data.points.find(p=>p.id==='peace').coordinates,locationCoordinates('peace'));
  assert.deepEqual(data.points.map(p=>p.id),visible.map(s=>s.id));
  assert.ok(data.pathIds.every(id=>visible.some(s=>s.id===id)));
  const custom={id:'peace',name:'我的自定义地点',coordinates:{lat:31.2,lng:121.4}};
  assert.deepEqual(refreshStopLocation(custom),custom);
  assert.deepEqual(streetMapData([custom]).points[0].coordinates,custom.coordinates);
  assert.doesNotMatch(JSON.stringify(data),/coordinateSource|answers|unlockRequires/);
});
