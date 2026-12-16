import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {CampaignTargets} from '../server/campaign-targets.mjs';
import {calibrateRival,calibrationTrack,sampleRivalTime} from '../server/rival-calibration.mjs';
import {Runs} from '../server/runs.mjs';
import {Store} from '../server/store.mjs';
import {campaignEvent,campaignEvents} from '../js/campaign-events.mjs';
import {campaignRaceOptions} from '../js/campaign-formats.mjs';
import {ALL_TRACKS,ALL_CARS,HANDLING_VERSION,createRace,makeRaceTrack,recordTrack,rivalCar,updateRace} from '../js/sim.mjs';
import {RunRecorder} from '../js/replay.mjs';
import {ROUND_TRIP_START} from '../js/round-trip.mjs';
import {campaignConditions} from '../js/campaign.mjs';
import {PHYSICS_STEP} from '../js/presentation.mjs';
import {driverInput} from './helpers/reference-driver.mjs';

test('a configured rival uses style physics and follows a feasible clean target',async()=>{
  const track=calibrationTrack(ALL_TRACKS.find(track=>track.id==='akina'));
  const rival={...campaignEvent('kenji'),style:'Complete',targetTimeSec:285};
  const configured=await calibrateRival(track,rival,{});
  assert.ok(configured.targetTimeReachable);
  assert.ok(Math.abs(await sampleRivalTime(track,configured)-285)<.75);
  const other=rivalCar({...rival,car:'ae86'});
  const first=rivalCar(rival);
  for(const key of ['max','accel','grip','brakePower','profile','wheelbase'])assert.equal(other[key],first[key]);
  const impossible=await calibrateRival(track,{...rival,targetTimeSec:15},{});
  assert.equal(impossible.targetTimeReachable,false);
  assert.equal(impossible.targetPaceFactor,1);
  assert.ok(impossible.estimatedTimeSec>15);
});

test('trial edits apply to new attempts and grid settings belong to each driver',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'touge-targets-')),store=new Store(':memory:');
  const write=async(relative,data)=>{
    const filename=path.join(root,relative);
    await mkdir(path.dirname(filename),{recursive:true});
    await writeFile(filename,JSON.stringify(data));
  };
  try{
    const targets=new CampaignTargets(root),runs=new Runs(store,{targets});
    const player=await store.register('CourseTargets','testing password');
    store.updateProfile(player.id,{complete:true,defaultCar:'ae86'});
    const start=()=>runs.start(player.id,{mode:'campaign',car:'ae86',campaignRules:true,campaignStage:'trial-akina',targetTime:15});
    await write('akina/trial-akina/trial.json',{targetTimeSec:{dry:321.25}});
    const first=start();
    assert.equal(first.options.targetTime,321.25);
    await write('akina/trial-akina/trial.json',{targetTimeSec:{dry:300.5}});
    assert.equal(runs.pending.get(first.id).options.targetTime,321.25);
    assert.equal(start().options.targetTime,300.5);
    const grid=campaignEvent('odawara-grid'),[nozomi,kakeru]=grid.rivals;
    await write('odawara/odawara-grid/nozomi/rival.json',{style:'Balance',targetTimeSec:{dry:320}});
    assert.equal(targets.rival(grid,nozomi).style,'Complete');
    assert.equal(targets.rival(grid,nozomi).targetTimeSec,320);
    assert.equal(targets.rival(grid,kakeru).targetTimeSec,undefined);
    await write('enna/keisuke-enna/rival.json',{targetTimeSec:{dry:{uphill:155,downhill:160},rain:175}});
    assert.equal(targets.rival(campaignEvent('keisuke-enna')).targetTimeSec,155);
    assert.equal(targets.rival(campaignEvent('rain:keisuke-enna')).targetTimeSec,175);
  }finally{store.close();await rm(root,{recursive:true,force:true});}
});

test('round-trip targets tune downhill and uphill independently in either order',async()=>{
  const targets=new CampaignTargets();
  for(const id of ['tachi-enna','godfoot']){
    const stage=campaignEvent(id),format=campaignRaceOptions(stage);
    const track=calibrationTrack(ALL_TRACKS.find(track=>track.id===stage.track),format);
    const conditions={...format,wet:campaignConditions(stage).wet,startS:ROUND_TRIP_START,lane:1.7};
    const rival=targets.rival(stage),base=rival.targetLegTimesSec;
    assert.ok(base.downhill>0&&base.uphill>0);
    let previous;
    for(const [downhill,uphill] of [[base.downhill+8,base.uphill+16],[base.downhill+16,base.uphill+8]]){
      const calibrated=await calibrateRival(track,{...rival,targetTimeSec:downhill+uphill,targetLegTimesSec:{downhill,uphill}},conditions);
      assert.ok(calibrated.targetTimeReachable);
      assert.ok(calibrated.estimatedTimeSec>downhill+uphill+2);
      const outbound=await sampleRivalTime(track,calibrated,conditions,'outbound');
      const returning=await sampleRivalTime(track,calibrated,conditions,'return');
      assert.ok(Math.abs(outbound-(track.reverse?uphill:downhill))<=.75);
      assert.ok(Math.abs(returning-(track.reverse?downhill:uphill))<=.75);
      if(previous)assert.notDeepEqual(calibrated.targetLegPace,previous);
      previous=calibrated.targetLegPace;
    }
  }
});

test('the same campaign routes are used in every season',()=>{
  for(const season of ['dry','rain','ngplus']){
    const events=campaignEvents(season),get=id=>events.find(stage=>stage.baseId===id);
    for(const chapter of ['akina','myogi','akagi','iroha'])assert.deepEqual(campaignRaceOptions(get('trial-'+chapter)),{});
    for(const chapter of ['momiji','happogahara','enna','sadamine','tsuchisaka','tsukuba','yabitsu','nagao','nanamagari','turnpike','tsubaki']){
      assert.equal(get('trial-'+chapter).direction,'downhill-uphill');
    }
    assert.deepEqual(events.filter(stage=>stage.chapter==='enna').map(stage=>[stage.baseId,stage.direction]).slice(1),[
      ['keisuke-enna','uphill'],['tachi-enna','downhill-uphill']
    ]);
    assert.deepEqual([get('keisuke-enna').level,get('tachi-enna').level],[4,5]);
    assert.equal(get('godfoot').direction,'uphill-downhill');
    assert.deepEqual(events.filter(stage=>stage.chapter==='usui').map(stage=>stage.laps),[2,1,2]);
  }
});

test('campaign verification saves an out-and-back result separately from an old time and calibrates two-lap rivals',async()=>{
  const store=new Store(':memory:');
  let now=0;
  try{
    const pilot=await store.register('CampaignRoutes','campaign-routes-qa');
    store.updateProfile(pilot.id,{complete:true,defaultCar:'r32'});
    const runs=new Runs(store,{now:()=>now}),trial=campaignEvent('trial-momiji');
    const seed=store.db.prepare('INSERT INTO campaign_progress VALUES(?,?,100,0,1,0,?)');
    for(const event of campaignEvents()){
      seed.run(pilot.id,event.id,HANDLING_VERSION);
      if(event.id===trial.id)break;
    }
    assert.equal(store.user(pilot.id).campaign.find(event=>event.id===trial.id).bestTime,null);
    assert.equal(store.user(pilot.id).campaign.find(event=>event.id==='trial-akina').bestTime,100);
    const start=stage=>runs.start(pilot.id,{mode:'campaign',campaignRules:true,campaignStage:stage.id,reverse:true,turnControl:'manual',car:'r32'});
    const attempt=await start(trial),config=ALL_TRACKS.find(track=>track.id===trial.track),car=ALL_CARS.find(car=>car.id==='r32');
    assert.equal(attempt.options.reverse,undefined);
    assert.equal(attempt.options.turnControl,'assisted');
    const course=makeRaceTrack(config,campaignRaceOptions(trial)),race=createRace(car,course,attempt.options),recorder=new RunRecorder();
    for(let i=0;i<108400&&!race.finished;i++){
      updateRace(race,recorder.capture(race,driverInput(race,{gripUse:.84,avoidRival:false})),PHYSICS_STEP);
    }
    assert.ok(race.won&&race.turnSplit<race.turnExitSplit&&race.turnExitSplit<race.elapsed);
    now=900000;
    const result=await runs.submit(pilot.id,attempt.id,recorder.frames);
    assert.equal(result.time,race.elapsed);
    assert.equal(store.user(pilot.id).campaign.find(event=>event.id===trial.id).bestTime,race.elapsed);
    assert.equal(store.records({track:recordTrack(trial.track,false,true),mode:'campaign'})[0].time,race.elapsed);

    const mako=campaignEvent('mako-campaign'),duel=await start(mako);
    assert.ok(duel.options.rival.targetTimeReachable);
    const usui=makeRaceTrack(ALL_TRACKS.find(track=>track.id==='usui'));
    const duelRace=createRace(car,usui,duel.options);
    duelRace.countdown=0;
    updateRace(duelRace,{},PHYSICS_STEP);
    assert.equal(duelRace.finishDistance,usui.length*2);
    assert.equal(duelRace.opponent.finishDistance,duelRace.finishDistance);
  }finally{store.close();}
});
