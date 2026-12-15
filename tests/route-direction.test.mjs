import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ALL_TRACKS,CARS,createRace,makeTrack,reverseTrack,worldAt,roadGrade,updateRace,recordTrack,routeDirection} from '../js/sim.mjs';
import {planFinishArea} from '../js/finish-area.mjs';
import {RaceReplay} from '../js/race-replay.mjs';
import {RunRecorder} from '../js/replay.mjs';
import {Store} from '../server/store.mjs';
import {Runs} from '../server/runs.mjs';
import {driverInput} from './helpers/reference-driver.mjs';

test('reverse routes stay on the original asphalt, with swapped curbs, slope, turns and sectors',()=>{
 for(const config of ALL_TRACKS){
  const original=makeTrack(config),route=reverseTrack(original);
  assert.equal(reverseTrack(route),original);
  assert.equal(route.length,original.length);
  assert.equal(routeDirection(config.id,true),route.closed?'Inverso':'Subida');
  assert.deepEqual(route.sectionLengths,original.sectionLengths?.slice().reverse());
  for(let i=0;i<=200;i++){
   const s=i*route.length/200,a=worldAt(route,s,2),b=worldAt(original,route.length-s,-2);
   assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<1e-6,config.id+' '+s);
   assert.ok(Math.abs(a.curve+b.curve)<1e-6);
   assert.ok(Math.abs(roadGrade(original,route.length-s)+roadGrade(route,s))<1e-6);
  }
  const arrival=planFinishArea(route);
  if(route.closed)assert.equal(arrival,null);
  else{
   assert.ok(arrival.origin.y>route.points[0].y);
   assert.ok(!route.points.some(p=>p.s<route.length-10&&arrival.contains(p.x,p.z,8)),config.id);
  }
 }
});

test('slope changes acceleration and braking only on enabled runs',()=>{
 const track=makeTrack(ALL_TRACKS[0]),reverse=reverseTrack(track);
 const run=(course,brake,gradePhysics)=>{
  const race=createRace(CARS[0],course,{mode:'time',gradePhysics});
  Object.assign(race,{s:course.length/2,countdown:0,speed:20,lateral:0});
  updateRace(race,{steer:0,throttle:!brake,brake},1/120);
  return race.speed;
 };
 for(const brake of [false,true]){
  assert.ok(run(track,brake,true)>run(reverse,brake,true));
  assert.equal(run(track,brake,false),run(reverse,brake,false));
 }
});

test('time attacks verify both directions independently and preserve the road in replays',async()=>{
 let now=0;
 const store=new Store(':memory:'),runs=new Runs(store,{now:()=>now});
 try{
  const user=await store.register('RouteTester','Test-routes-2026');
  store.updateProfile(user.id,{complete:true,defaultCar:'ae86'});
  assert.throws(()=>runs.start(user.id,{car:'ae86',track:'akina',mode:'battle',reverse:true}),/Time Attack/);
  const tracks=process.env.ALL_ROUTES?ALL_TRACKS:ALL_TRACKS.filter(c=>['akina','usui'].includes(c.id));
  for(const config of tracks)for(const reverse of [false,true]){
   const attempt=runs.start(user.id,{mode:'time',car:'ae86',track:config.id,reverse});
   assert.equal(attempt.options.reverse,reverse);
   const track=makeTrack(config,reverse),race=createRace(CARS[0],track,attempt.options);
   const recorder=new RunRecorder(),replay=new RaceReplay(race);
   for(let i=0;i<108000&&!race.finished;i++){
    updateRace(race,recorder.capture(race,driverInput(race)),1/120);
   }
   replay.finish(race);
   assert.equal(replay.sample(replay.duration).track,track);
   const key=recordTrack(config.id,reverse);
   assert.ok(race.won,key+' '+race.s+'/'+track.length);
   now+=900000;
   const saved=await runs.submit(user.id,attempt.id,recorder.frames);
   assert.equal(saved.time,race.elapsed);
   assert.equal(store.records({track:key,mode:'time'})[0].time,race.elapsed);
   if(process.env.ALL_ROUTES)console.log(key,race.elapsed.toFixed(2));
  }
  assert.equal(store.personal(user.id).records.length,tracks.length*2);
 }finally{store.close();}
});
