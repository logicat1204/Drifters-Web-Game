import {setImmediate} from 'node:timers/promises';
import {createRace,makeRaceTrack,rivalCar,rivalDriverInput,updateRace} from '../js/sim.mjs';
import {PHYSICS_STEP} from '../js/presentation.mjs';
import {assistedTurn} from '../js/round-trip.mjs';

const trackCache=new WeakMap();
const calibrationCache=new WeakMap();
const TOLERANCE=.75;

export function calibrationTrack(config,{reverse=false,roundTrip=false}={}){
  const key=Number(reverse)+2*Number(roundTrip);
  if(!trackCache.has(config))trackCache.set(config,new Map());
  const routes=trackCache.get(config);
  if(!routes.has(key))routes.set(key,makeRaceTrack(config,{reverse,roundTrip}));
  return routes.get(key);
}

export async function sampleRivalTime(track,rival,{wet=false,laps=1,startS=24,lane=1.25,gradePhysics=false,turnControl='assisted'}={},leg){
  const race=createRace(rivalCar(rival),track,{mode:'time',aiDriver:rival,wet,laps,gradePhysics,turnControl});
  const timeLimit=rival.targetLegPace?830:800;
  Object.assign(race,{s:startS,lateral:lane,countdown:0,timeLeft:timeLimit});
  const emptyRoad={rival,finished:true,s:-1000,speed:0,lateral:0};
  for(let i=0;!race.finished;i++){
    const previous=race.s;
    updateRace(race,assistedTurn(race)?{}:rivalDriverInput(emptyRoad,race,PHYSICS_STEP),PHYSICS_STEP);
    if(leg==='outbound'&&race.turnSplit!=null)return race.turnSplit;
    if(race.s>=race.finishDistance){
      if(leg==='return')return race.turnExitSplit==null?Infinity:race.elapsed-race.turnExitSplit;
      const lastStep=(race.finishDistance-previous)/(race.s-previous);
      return track.roundTrip||laps>1?race.elapsed:race.elapsed-PHYSICS_STEP*(1-lastStep);
    }
    if(race.elapsed>=timeLimit)return Infinity;
    if(i%3600===3599)await setImmediate();
  }
  return Infinity;
}

async function solvePace(target,measure){
  let fast=1,slow=.18;
  const fastest=await measure(fast);
  if(fastest>=target-TOLERANCE)return {pace:fast,time:fastest};
  let best={pace:fast,time:fastest};
  // Use the measured run as a first guess. Bracket the remaining error with
  // bisection against clean runs through the actual driving controller.
  let pace=Math.max(slow,Math.min(fast,fastest/target));
  for(let iteration=0;iteration<12;iteration++){
    const time=await measure(pace);
    if(Math.abs(time-target)<Math.abs(best.time-target))best={pace,time};
    if(Math.abs(time-target)<=TOLERANCE||pace===slow&&time<target)break;
    if(time>target)slow=pace;
    else fast=pace;
    pace=(slow+fast)/2;
  }
  return best;
}

const reachable=(time,target)=>Number.isFinite(time)&&Math.abs(time-target)<=TOLERANCE;
const rounded=time=>Number.isFinite(time)?Math.round(time*100)/100:null;

async function solve(track,rival,conditions){
  if(!rival.targetLegTimesSec){
    const target=rival.targetTimeSec;
    const {pace,time}=await solvePace(target,pace=>sampleRivalTime(track,{...rival,targetPaceFactor:pace},conditions));
    return {targetPaceFactor:pace,estimatedTimeSec:rounded(time),targetTimeReachable:reachable(time,target)};
  }
  const [outbound,returning]=track.reverse?['uphill','downhill']:['downhill','uphill'];
  const targets=rival.targetLegTimesSec;
  const first=await solvePace(targets[outbound],pace=>sampleRivalTime(track,{...rival,targetLegPace:[pace,1]},conditions,'outbound'));
  const second=await solvePace(targets[returning],pace=>sampleRivalTime(track,{...rival,targetLegPace:[first.pace,pace]},conditions,'return'));
  const targetLegPace=[first.pace,second.pace];
  const total=await sampleRivalTime(track,{...rival,targetLegPace},conditions);
  return {targetLegPace,estimatedTimeSec:rounded(total),estimatedLegTimesSec:{[outbound]:rounded(first.time),[returning]:rounded(second.time)},
    targetTimeReachable:reachable(first.time,targets[outbound])&&reachable(second.time,targets[returning])};
}

export function calibrateRival(track,rival,conditions){
  if(rival.targetTimeSec==null)return rival;
  if(!calibrationCache.has(track))calibrationCache.set(track,new Map());
  const cache=calibrationCache.get(track);
  const key=JSON.stringify([rival.id,rival.car,rival.style,rival.level,rival.ngplus,rival.targetTimeSec,rival.targetLegTimesSec,conditions]);
  if(!cache.has(key)){
    const result=solve(track,rival,conditions).catch(error=>{cache.delete(key);throw error;});
    if(cache.size>=120)cache.delete(cache.keys().next().value);
    cache.set(key,result);
  }
  return cache.get(key).then(result=>({...rival,...result}));
}
