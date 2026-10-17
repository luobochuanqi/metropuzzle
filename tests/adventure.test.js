import test from 'node:test';
import assert from 'node:assert/strict';
import { getCatalog, getOfficialAdventures, planAdventure, generateAdventure } from '../src/adventure.js';
import { createGame, availableStops, selectStop, answer, hint, completeTask, beginFinale, canBeginFinale, solveFinale, verifyFinale, revealFinale, finishAssisted, calculateScore, getIntegrity, isUnlocked, reorderRoute, migrateRoute } from '../src/engine.js';

function solve(game,id) { const selected=selectStop(game,id); return answer(selected,selected.route.stops[selected.index].answers[0]).game; }
function preFinale(game) {
  for(let pass=0;pass<game.route.stops.length;pass++) {
    const open=availableStops(game).filter((stop)=>!stop.requiresFinale&&!game.solved.some((record)=>record.id===stop.id));
    for(const stop of [...open].reverse()) game=solve(game,stop.id);
  }
  return game;
}

test('地点库至少20个、覆盖多个区域，特征引用来源明确且不宣称现场审核',()=>{
  const catalog=getCatalog();
  assert.ok(catalog.length>=20);
  assert.ok(new Set(catalog.map((stop)=>stop.region)).size>=2);
  assert.ok(catalog.filter((stop)=>stop.reviewStatus==='research_verified').length>=20);
  for(const stop of catalog) {
    assert.equal(stop.task.interaction,'self_only');
    assert.ok(stop.features.some((feature)=>feature.id===stop.task.featureRef));
    assert.ok(stop.features.every((feature)=>feature.sourceRefs.every((url)=>/^https:\/\//.test(url))));
    assert.notEqual(stop.reviewStatus,'field_verified');
    assert.equal(stop.access.ticketRequired,false);
  }
  catalog[0].name='修改副本'; assert.notEqual(getCatalog()[0].name,'修改副本');
});

test('四条官方路线ID稳定，所有任务均来自已核对的固定特征且全程可独立通关',()=>{
  const routes=getOfficialAdventures();
  assert.deepEqual(routes.map((route)=>route.id),getOfficialAdventures().map((route)=>route.id));
  assert.equal(new Set(routes.map((route)=>route.themeId)).size,4);
  for(const route of routes) {
    assert.equal(route.origin,'official');
    assert.ok(route.stops.every((stop)=>stop.reviewStatus==='research_verified'));
    let game=preFinale(createGame(route));
    assert.equal(game.solved.length,route.stops.length-1);
    assert.ok(canBeginFinale(game));
    assert.equal(isUnlocked(game,route.finale.targetStopId),false);
    game=beginFinale(game);
    const decoded=route.stops.slice(0,-1).sort((a,b)=>a.clue.order-b.clue.order).map((stop)=>stop.clue.cipher==='observation_lookup'?stop.clue.choices.find((choice)=>choice.observation===stop.answers[0]).letters:[...stop.clue.symbol].filter((_,index)=>index%2===1).join('')).join('');
    assert.equal(decoded,route.finale.answer);
    const revealed=solveFinale(game,decoded);
    assert.equal(revealed.correct,true); assert.equal(revealed.game.completedAt,null);
    assert.equal(revealed.game.finaleStage,'travel');
    const finished=verifyFinale(revealed.game,route.stops.at(-1).answers[0]);
    assert.equal(finished.correct,true); assert.ok(finished.game.completedAt);
    assert.equal(finished.game.solved.length,route.stops.length);
    assert.equal(finished.game.finaleStage,'complete');
  }
});

test('k-of支线只需指定集合中的k个，终点仍必须完成全部前置地点并推理',()=>{
  const route=planAdventure({themeId:'finance',duration:'full'});
  const branch=route.stops.find((stop)=>stop.unlockRule);
  assert.equal(branch.unlockRule.k,2); assert.equal(branch.unlockRule.of.length,3);
  let game=createGame(route);
  assert.equal(selectStop(game,branch.id),game);
  game=solve(game,branch.unlockRule.of[2]);
  assert.equal(isUnlocked(game,branch.id),false);
  game=solve(game,branch.unlockRule.of[0]);
  assert.equal(isUnlocked(game,branch.id),true);
  assert.equal(isUnlocked(game,route.finale.targetStopId),false);
  assert.equal(beginFinale(game),game);
  assert.equal(finishAssisted(game),game);
  assert.equal(verifyFinale(game,route.stops.at(-1).answers[0]).correct,false);
});

test('所有主题、时长、交通和三种格式共72种配置均保留至少两个公开点及计入总路程的终点',()=>{
  for(const themeId of ['history','finance','red','local']) for(const duration of ['half','full']) for(const transport of ['walk','bike','metro']) for(const format of ['region_unlock','score_rogaine','sequential_chain']) {
    const route=generateAdventure({themeId,duration,transport,format});
    assert.equal(route.stops.length,duration==='half'?4:6);
    assert.ok(route.initialVisibleIds.length>=2);
    assert.equal(route.finale.targetStopId,route.stops.at(-1).id);
    assert.ok(route.distanceKm>0 && route.estimatedMinutes>0);
    const game=preFinale(createGame(route)); assert.ok(canBeginFinale(game));
  }
});

test('摄影仅允许指定任务自证，文字备选可独立完成且不会伪造AI核验',()=>{
  const route=planAdventure({themeId:'history'});
  let game=selectStop(createGame(route),'bridge');
  assert.equal(completeTask(game,{kind:'ai_verified',confirmed:true}).correct,false);
  assert.equal(completeTask(game,{kind:'self_reported'}).correct,false);
  const result=completeTask(game,{kind:'self_reported',confirmed:true});
  assert.equal(result.correct,true);
  assert.equal(result.game.solved[0].verification,'self_reported');
  assert.equal(result.game.solved[0].assisted,true);
  assert.equal(getIntegrity(result.game).verifiedOnSite,false);
  assert.equal(completeTask(result.game,{kind:'self_reported',confirmed:true}).game.solved.length,1);
  const text=answer(game,route.stops.find((stop)=>stop.id==='bridge').task.alternative.answerSpec.answers[0]);
  assert.equal(text.correct,true); assert.equal(text.game.solved[0].verification,'text');
  assert.equal(completeTask(createGame(route),{kind:'self_reported',confirmed:true}).correct,false);
});

test('自定义主题检索整个地点库，陆家嘴不被旧13点限定，未知商家明确说明回退',()=>{
  const custom=planAdventure({themeId:'history',duration:'full',interest:'想看陆家嘴天际线'});
  assert.ok(custom.stops.every((stop)=>stop.region==='lujiazui'));
  assert.ok(custom.stops.some((stop)=>stop.id==='tower'));
  assert.ok(custom.candidateCount>=6);
  const unknown=planAdventure({themeId:'local',interest:'附近最火的咖啡店'});
  assert.match(unknown.selectionNotice,/暂未找到/);
  assert.ok(unknown.stops.every((stop)=>getCatalog().some((item)=>item.id===stop.id)));
});

test('物理终局辅助只揭晓目的地，不能冒充到达或跳过终点任务',()=>{
  let game=preFinale(createGame(planAdventure({themeId:'red'})));
  const revealed=finishAssisted(game);
  assert.equal(revealed.completedAt,null); assert.equal(revealed.finaleAssisted,true);
  assert.equal(revealed.route.stops[revealed.index].id,revealed.route.finale.targetStopId);
  const wrong=verifyFinale(revealed,'不正确答案'); assert.equal(wrong.correct,false);assert.equal(wrong.game.completedAt,null);
  const finish=verifyFinale(revealed,revealed.route.stops.at(-1).answers[0]);
  assert.ok(finish.game.completedAt);assert.equal(getIntegrity(finish.game).assisted,1);
  assert.equal(revealFinale(finish.game),finish.game);
});

test('AI重排仅改变公开推荐顺序，不改变字卡编号、隐藏依赖或终点',()=>{
  const route=planAdventure({themeId:'finance',duration:'full'});
  const reordered=reorderRoute(route,route.initialVisibleIds.at(-1));
  for(const stop of route.stops) {
    const moved=reordered.stops.find((item)=>item.id===stop.id);
    assert.deepEqual(moved.clue,stop.clue);assert.deepEqual(moved.unlockRequires,stop.unlockRequires);
  }
  const game=preFinale(createGame(reordered)); assert.ok(canBeginFinale(game));
  assert.equal(reordered.stops.at(-1).id,route.finale.targetStopId);
  assert.throws(()=>reorderRoute(route,route.finale.targetStopId),/公开/);
});

test('评分提示扣分可重复计算且自证不进入已核验排名',()=>{
  const route=planAdventure({themeId:'history'});
  let game=selectStop(createGame(route),'peace');
  game=hint(game);game=solve(game,'peace');
  assert.equal(calculateScore(game).earned,90);
  assert.deepEqual(calculateScore(game),calculateScore(structuredClone(game)));
  assert.equal(getIntegrity(game).eligibleForRanking,false);
});

test('非法k-of和终局配置被图校验拒绝',()=>{
  const route=planAdventure({duration:'full'});
  const invalid=structuredClone(route);invalid.stops.find((stop)=>stop.unlockRule).unlockRule.k=99;
  assert.throws(()=>migrateRoute(invalid),/k-of/);
  const wrong=structuredClone(route);wrong.finale.targetStopId=wrong.stops[0].id;
  assert.throws(()=>migrateRoute(wrong),/终点/);
  assert.throws(()=>planAdventure({format:'unknown'}),/形式/);
});


test('金融官方终局必须对应现场观察答案，错误对应不能拼成正确地点',()=>{
  const route=getOfficialAdventures().find((item)=>item.themeId==='finance');
  assert.equal(route.finale.cipher,'observation_lookup');
  const cards=route.stops.slice(0,-1);
  const read=(wrong)=>cards.map((stop,index)=>stop.clue.choices.find((choice)=>wrong&&index===0?choice.observation!==stop.answers[0]:choice.observation===stop.answers[0]).letters).join('');
  assert.equal(read(false),route.finale.answer); assert.notEqual(read(true),route.finale.answer);
  assert.equal(new Set(route.stops.map((stop)=>stop.story)).size,route.stops.length);
});

test('四主题有不同主线，自定义陆家嘴标题匹配实际区域，scope实际扩大同岸范围',()=>{
  const official=getOfficialAdventures();
  assert.equal(new Set(official.map((route)=>route.intro)).size,4);
  const custom=planAdventure({themeId:'history',interest:'陆家嘴'});
  assert.match(custom.title,/陆家嘴/); assert.doesNotMatch(custom.title,/外滩/);
  const district=planAdventure({themeId:'history'}),city=planAdventure({themeId:'history',scope:'city'});
  assert.notDeepEqual(district.stops.map((stop)=>stop.id),city.stops.map((stop)=>stop.id));
  assert.ok(city.stops.every((stop)=>stop.region!=='lujiazui'));
  assert.match(city.scopeNotice,/同岸/);
});
