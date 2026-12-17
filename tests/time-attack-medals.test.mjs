import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ALL_TRACKS,CARS,createRace,makeTrack,updateRace} from '../js/sim.mjs';
import {Store,nonCampaignPayout,runDocument} from '../server/store.mjs';
import {timeAttackCatalog} from '../server/time-attack.mjs';
import {shopCars,shopCarLock} from '../server/shop-cars.mjs';
import {campaignEvents} from '../js/campaign-events.mjs';
import {Runs} from '../server/runs.mjs';
import {RunRecorder} from '../js/replay.mjs';
import {driverInput} from './helpers/reference-driver.mjs';

test('a higher medal awards the unclaimed lower medals once per direction',async()=>{
  const store=new Store(':memory:');
  try{
    const {id}=await store.register('MedalPilot','medal-test-password');
    store.updateProfile(id,{complete:true});
    const catalog=timeAttackCatalog('akina');
    const save=(key,seconds,{reverse=false,wet=false,finished=true}={})=>{
      const track=makeTrack(ALL_TRACKS.find(track=>track.id==='akina'),reverse);
      const race=createRace(CARS[0],track,{mode:'time',wet});
      Object.assign(race,{elapsed:seconds,s:finished?race.finishDistance:1000,finished:true,
        medalTargets:catalog[reverse?'reverse':'forward'][wet?'wet':'dry']});
      return {saved:store.addRun(key,id,race),base:nonCampaignPayout(runDocument(key,id,race,'solo',seconds,0),race)};
    };
    const gold=save('gold',catalog.forward.dry[2].seconds);
    assert.deepEqual(gold.saved.reward.medals,['bronze','silver','gold']);
    assert.equal(gold.saved.reward.coins,gold.base+500);
    const rain=save('rain',catalog.forward.wet[2].seconds,{wet:true});
    assert.equal(rain.saved.reward.coins,rain.base);
    const incomplete=save('incomplete',100,{reverse:true,finished:false});
    assert.equal(incomplete.saved.reward.coins,0);
    const silver=save('silver',catalog.reverse.dry[1].seconds,{reverse:true});
    assert.deepEqual(silver.saved.reward.medals,['bronze','silver']);
    const upgrade=save('upgrade',catalog.reverse.dry[2].seconds,{reverse:true});
    assert.deepEqual(upgrade.saved.reward.medals,['gold']);
    assert.equal(upgrade.saved.reward.coins,upgrade.base+250);
    assert.equal(store.claimedMedals(id,'akina').length,6);
    assert.equal(store.runResult('gold',id).reward.coins,gold.saved.reward.coins);
  }finally{
    store.close();
  }
});

test('normal Time Attack verification credits a medal from the replayed finish',async()=>{
  const store=new Store(':memory:');
  let now=0;
  try{
    const pilot=await store.register('VerifiedMedal','medal-test-password');
    const car=CARS.find(car=>car.id==='r32');
    store.updateProfile(pilot.id,{defaultCar:car.id,complete:true});
    const runs=new Runs(store,{now:()=>now});
    const attempt=runs.start(pilot.id,{mode:'time',track:'usui',car:car.id});
    const race=createRace(car,makeTrack(ALL_TRACKS.find(track=>track.id===attempt.track)),attempt.options);
    const recorder=new RunRecorder();
    for(let i=0;i<108400&&!race.finished;i++)updateRace(race,recorder.capture(race,driverInput(race)),1/120);
    now=900000;
    const saved=await runs.submit(pilot.id,attempt.id,recorder.frames);
    assert.ok(saved.completed);
    assert.ok(saved.reward.medals.includes('bronze'));
    assert.equal(saved.user.coins,saved.reward.coins);
  }finally{
    store.close();
  }
});

test('the four class budgets and dealership milestones cover the catalog',()=>{
  const events=campaignEvents();
  for(const car of shopCars){
    assert.equal(car.stats.reduce((sum,value)=>sum+value,0),[0,270,290,310,330][car.competitionTier]);
    assert.equal(shopCarLock(car,events.map(event=>event.id)),null);
  }
  const catalog=new Map(shopCars.map(car=>[car.id,car]));
  const before=chapter=>events.slice(0,events.findIndex(event=>event.chapter===chapter)).map(event=>event.id);
  assert.ok(shopCarLock(catalog.get('s2000'),before('usui')));
  assert.equal(shopCarLock(catalog.get('s2000'),before('akagi')),null);
  assert.ok(shopCarLock(catalog.get('r34'),before('tsukuba')));
  assert.equal(shopCarLock(catalog.get('r34'),before('yabitsu')),null);
  assert.equal(shopCarLock(catalog.get('gt86'),before('odawara')),null);
  assert.ok(shopCarLock(catalog.get('gt86turbo'),before('ashinoko')));
  assert.equal(shopCarLock(catalog.get('gt86turbo'),before('manazuru')),null);
  assert.ok(shopCarLock(catalog.get('ferrari488'),before('manazuru')));
  for(const track of ALL_TRACKS)for(const direction of ['forward','reverse'])
    for(const weather of ['dry','wet'])assert.equal(timeAttackCatalog(track.id)[direction][weather].length,3);
});
