import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ALL_TRACKS,ALL_CARS,makeRoundTripTrack,createRace,worldAt,updateRace,recordTrack} from '../js/sim.mjs';
import {ROUND_TRIP_START,ROUND_TRIP_TRACK,turningAround} from '../js/round-trip.mjs';
import {RunRecorder} from '../js/replay.mjs';
import {Store} from '../server/store.mjs';
import {Runs} from '../server/runs.mjs';
import {driverInput} from './helpers/reference-driver.mjs';

const config=ALL_TRACKS.find(track=>track.id===ROUND_TRIP_TRACK);
const input={throttle:true,steer:0};

test('both starting directions return to the original line and neither driver waits in the turn',()=>{
  for(const reverse of [false,true]){
    const track=makeRoundTripTrack(config,reverse),r=createRace(ALL_CARS[0],track,{mode:'round-trip',gradePhysics:true});
    const target=worldAt(track,ROUND_TRIP_START),finish=worldAt(track,r.finishDistance);
    assert.ok(Math.hypot(target.x-finish.x,target.z-finish.z)<.001);
    const {turnStart,returnStart}=track.roundTrip;
    r.countdown=0;
    updateRace(r,input,1/120);
    Object.assign(r,{s:turnStart-.05,speed:20,lateral:-1});
    Object.assign(r.opponent,{s:turnStart-105,speed:16});
    updateRace(r,input,1/120);
    assert.ok(turningAround(r));
    assert.ok(!turningAround(r.opponent));
    const initialTime=r.elapsed,initialRival=r.opponent.s;
    while(turningAround(r))updateRace(r,{throttle:false,brake:true,steer:-1},1/120);
    assert.equal(r.s,returnStart);
    assert.ok(r.elapsed-initialTime>3);
    assert.ok(r.opponent.s>initialRival);
    assert.equal(r.countdown,0);
    const s=r.s;
    updateRace(r,input,1/120);
    assert.ok(r.s>s);
  }
});

test('braking and steering can reverse the running order in the manual turn',()=>{
  for(const reverse of [false,true]){
    const track=makeRoundTripTrack(config,reverse),car=ALL_CARS.find(car=>car.id==='r32');
    const start=track.roundTrip.turnStart;
    const drive=correct=>{
      const r=createRace(car,track,{mode:'round-trip',turnControl:'manual',gradePhysics:true});
      r.countdown=0;
      updateRace(r,{},1/120);
      assert.equal(r.opponent.turnControl,'manual');
      Object.assign(r,{s:start-18,speed:18,lateral:-1.1});
      Object.assign(r.opponent,{s:start-16.8,speed:17,lateral:1.2});
      for(let i=0;i<1800&&(r.turnExitSplit==null||r.rivalTurnExitSplit==null);i++){
        updateRace(r,correct?driverInput(r,{gripUse:.87,avoidRival:false,line:0}):input,1/120);
      }
      return r;
    };
    const clean=drive(true);
    assert.ok(clean.turnSplit>clean.rivalTurnSplit,'the player entered behind');
    assert.ok(clean.turnExitSplit<clean.rivalTurnExitSplit,'the player left first');
    const missed=drive(false);
    assert.equal(missed.turnExitSplit,null,'the lane edge cannot steer the car through the turn');
    assert.ok(missed.rivalTurnExitSplit>0);
  }
});

test('the server verifies the same continuous race and stores its time under its own route key',async()=>{
  const store=new Store(':memory:');
  let now=0;
  try{
    const user=await store.register('RoundTripPilot','round-trip-qa-2026');
    store.updateProfile(user.id,{complete:true,defaultCar:'r32'});
    const runs=new Runs(store,{now:()=>now});
    assert.throws(()=>runs.start(user.id,{mode:'round-trip',track:'usui',car:'r32'}),/Configuración/);
    for(const [reverse,turnControl] of [[false,'assisted'],[true,'assisted'],[false,'manual'],[true,'manual']]){
      const attempt=runs.start(user.id,{mode:'round-trip',track:config.id,reverse,turnControl,car:'r32'});
      assert.equal(attempt.options.turnControl,turnControl);
      const race=createRace(ALL_CARS.find(car=>car.id==='r32'),makeRoundTripTrack(config,reverse),attempt.options);
      const recorder=new RunRecorder();
      for(let i=0;i<108400&&!race.finished;i++){
        const controls=recorder.capture(race,driverInput(race,{avoidRival:false}));
        updateRace(race,controls,1/120);
      }
      assert.ok(race.finished&&race.turnSplit>0&&race.rivalTurnSplit>0);
      now+=890000;
      const saved=await runs.submit(user.id,attempt.id,recorder.frames);
      assert.equal(saved.time,race.elapsed);
      assert.equal(saved.won,race.won);
      const key=recordTrack(config.id,reverse,true,turnControl);
      assert.equal(store.records({track:key,mode:'round-trip'}).length,Number(saved.completed));
    }
    assert.equal(store.records({track:config.id,mode:'time'}).length,0);
  }finally{store.close();}
});
