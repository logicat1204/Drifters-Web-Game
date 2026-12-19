import { COURSE_LAYOUTS, TRACKS, RIVALS } from './courses.mjs';
import {createSkillState,penalizeImpact,updateCornerSkill} from './skill.mjs';
import {FOCUS,focusType,createFocus,cancelFocus,updateFocus} from './focus.mjs';
import {EXTRA_CARS} from './vehicles.mjs';
import {CAMPAIGN_TRACKS} from './campaign.mjs';
import {createBossState,updateBossState} from './bosses.mjs';
import {driveRival,createAIDriver,rivalLevel,rivalStyle,timedRivalCar} from './rival-ai.mjs';
import {createDraft,clearDraft,updateSlipstream,draftSpeedMultiplier,SLIPSTREAM,vehiclePose,resolveVehicleContact} from './traffic.mjs';
import {applyBuild} from './tuning.mjs';
import {balanceCar} from './car-balance.mjs';
import {AUTHORED_COURSES as TRACED_COURSES} from './authored-courses.mjs';
import {ASHINOKO_COURSE} from './ashinoko-course.mjs';
import {EXPANSION_TRACKS} from './expansion-courses.mjs';
import {EXPANSION_PATHS} from './expansion-paths.mjs';
import {EXPANSION_DRIVERS} from './expansion-drivers.mjs';
import {buildAuthoredTrack} from './track-geometry.mjs';
import {ROUND_TRIP_START,ROUND_TRIP_RIVAL,TURN_LANE_EDGE,TURN_TIMING_SECONDS,turnaroundPath,turningAround,assistedTurn,turnLaneAmount} from './round-trip.mjs';
const AUTHORED_COURSES={...TRACED_COURSES,...EXPANSION_PATHS,ashinoko:ASHINOKO_COURSE};
const guestRivals=Object.fromEntries(EXPANSION_DRIVERS.map(([,id,name,car,color,level,style])=>[id,{id,name,short:name,car,color,level,style}]));
Object.assign(RIVALS,guestRivals);
export { TRACKS, RIVALS };
export const ALL_TRACKS=[...TRACKS,...CAMPAIGN_TRACKS,...EXPANSION_TRACKS];
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const HANDLING_VERSION='v11';
export function steeringAngle(speed,race){
  const corner=race?.turnControl==='manual'?turnLaneAmount(race.track,race.s):0;
  return .5/(1+Math.max(0,speed)*.045)+corner*.24*clamp((17-speed)/8,0,1);
}
export function steeringAlignment(r,brake=0,handbrake=false){
  const turning=Math.abs(r.steer)>.32&&r.speed>16;
  const alignment=r.aiDriver?9.5-(turning&&r.aiDriver.style!=='Grip'?3.3*brake:0):turning&&brake?6.2:9.5;
  return (handbrake?2.7:alignment)*(1-r.driftAssist*.28);
}
export const HANDLING_PROFILES=Object.freeze({
  power:Object.freeze({grip:1.16,throttleGrip:.97,driftGrip:.03,steering:18,driftDecay:1.35,slideLoss:1.08,handbrakeDrag:21}),
  balanced:Object.freeze({grip:1.02,throttleGrip:.94,driftGrip:.17,steering:19,driftDecay:.85,slideLoss:.82,handbrakeDrag:20}),
  agile:Object.freeze({grip:.95,throttleGrip:.95,driftGrip:.36,steering:22,driftDecay:.55,slideLoss:.55,handbrakeDrag:19})
});
const handling=car=>HANDLING_PROFILES[car.profile]||HANDLING_PROFILES.balanced;
export function lateralGrip(car,wet=false){return 20*car.grip*handling(car).grip*(wet?(car.aiWetGripRetention??.75):1);}
export function cornerSpeed(car,curve,wet=false){return Math.sqrt(lateralGrip(car,wet)/Math.max(.00001,Math.abs(curve)));}
export function roadEdge(track,s){
  const width=Math.max(1.8,(track.width||10.6)/2-.65);
  return Number.isFinite(s)?mix(width,TURN_LANE_EDGE,turnLaneAmount(track,s)):width;
}
export function cornerTechnique(r,curve,handbrake=false){
  if(handbrake||r.driftAssist<=.08||r.speed<12||r.collision>0||r.wallTouch>0||Math.abs(curve)<.0012)return 0;
  const slip=Math.abs(r.slipAngle||0),entry=clamp((slip-.025)/.10,0,1),control=clamp((.48-slip)/.20,0,1);
  const alignment=clamp((.24-Math.abs(r.travelYaw||0))/.14,0,1);
  const space=clamp((roadEdge(r.track,r.s)-.25-Math.abs(r.lateral))/.6,0,1);
  return entry*control*alignment*space;
}
export function toggleHeadlights(r){r.headlights=!r.headlights;return r.headlights;}
export function repositionRace(r){
  if(r.finished||r.countdown>0||r.resetCooldown>0||r.turnTiming?.time<TURN_TIMING_SECONDS||assistedTurn(r))return false;
  cancelFocus(r);clearDraft(r);r.contactCooldown=0;
  Object.assign(r,{lateral:0,speed:0,yaw:0,yawRate:0,travelYaw:0,lateralV:0,steer:0,gripUsage:0,understeer:0,driftAssist:0,slipAngle:0,drift:0,combo:0,gear:1,rpm:1000,handbrakeDown:false,handbrakeTime:0,braking:true,collision:0,wallCooldown:0,wallContact:0,wallTouch:0,blindArmed:false,blindTime:0,resetHold:.45,resetCooldown:2,resetId:(r.resetId||0)+1});
  Object.assign(r.skill,{chain:0,intensity:0,level:0,corner:false,clean:false,quiet:0,cornerPoints:0,peak:0,award:null,flash:0});
  return true;
}
export const CAR_PROFILES={
  agile:{name:'SKILLER',description:'Ataca la entrada de la curva y haz rotar el auto con un derrape controlado. Una entrada precisa te ayuda a conservar el impulso en curvas enlazadas.'},
  balanced:{name:'BALANCE',description:'Combina agarre, derrape y aceleración. Puedes seguir una trazada limpia o dejar deslizar el auto lo justo para enlazar la siguiente curva.'},
  power:{name:'GRIP',description:'Controla la potencia con una trazada firme. Frena antes de girar, mantén el agarre en el vértice y aprovecha el empuje al enderezar el auto.'}
};
export const CARS = [
  { id:'ae86',price:750,name:'SPRINTER TRUENO',code:'AE86',brand:'TOYOTA',year:'1983',drive:'FR',power:'130',weight:'940',color:'#e5e5dc',accel:13.8,max:62,grip:1.16,profile:'agile',label:'El maestro de las curvas' },
  { id:'rx7',price:1100,name:'RX-7 TYPE R',code:'FD3S',brand:'MAZDA',year:'1991',drive:'FR',power:'255',weight:'1260',color:'#e7b948',accel:15.3,max:68,grip:1.10,profile:'balanced',label:'El equilibrio rotativo' },
  { id:'r32',price:1200,name:'SKYLINE GT-R',code:'BNR32',brand:'NISSAN',year:'1989',drive:'4WD',power:'280',weight:'1430',color:'#8794a2',accel:16.1,max:71,grip:1.04,profile:'power',label:'Potencia en las rectas' },
  { id:'mr2',price:850,name:'MR2 G-LIMITED',code:'SW20',brand:'TOYOTA',year:'1989',drive:'MR',power:'165',weight:'1180',color:'#e5e2d5',accel:13.9,max:61,grip:1.18,profile:'agile',label:'Precisión de motor central' },
  { id:'s2000',price:950,name:'S2000',code:'AP1',brand:'HONDA',year:'1999',drive:'FR',power:'250',weight:'1240',color:'#bf3e37',accel:14.2,max:63,grip:1.17,profile:'agile',label:'Agilidad a altas vueltas' },
  { id:'silvia',price:850,name:"SILVIA K’S",code:'S13',brand:'NISSAN',year:'1989',drive:'FR',power:'175',weight:'1120',color:'#6e9796',accel:15.0,max:67,grip:1.11,profile:'balanced',label:'Control y respuesta turbo' },
  { id:'supra',price:1300,name:'SUPRA RZ',code:'JZA80',brand:'TOYOTA',year:'1993',drive:'FR',power:'280',weight:'1490',color:'#bdc4c8',accel:16.4,max:73,grip:1.02,profile:'power',label:'El empuje del biturbo' }
].map(balanceCar);
export const ALL_CARS=[...CARS,...EXTRA_CARS.map(balanceCar)];
export const STARTER_CARS=CARS.slice(0,3);
export function routeDirection(id,reverse=false){
  return AUTHORED_COURSES[id]?.closed ? (reverse?'Inverso':'Normal') : (reverse?'Subida':'Bajada');
}
// Original record keys stay valid in local saves. Only the alternate route
// needs a new key, shared by the verifier, rankings and pilot licenses.
export const recordTrack=(id,reverse=false,roundTrip=false,turnControl='assisted')=>{
  const key=roundTrip?id+':round-trip'+(turnControl==='manual'?'-manual':''):id;
  return reverse?key+':reverse':key;
};
export function recordRouteName(key,translate){
  const [id,kind,direction]=key.split(':');
  const route=ALL_TRACKS.find(t=>t.id===id);
  if(!route)return key;
  if(kind==='laps-2')return route.name+' · '+translate('2 vueltas');
  if(kind==='round-trip'||kind==='round-trip-manual'){
    const label=translate(direction==='reverse'?'Subida → Bajada':'Bajada → Subida');
    return route.name+' · '+label+(kind==='round-trip-manual'?' · '+translate('Giro manual'):'');
  }
  return route.name+' · '+translate(routeDirection(id,kind==='reverse'));
}
export function makeTrack(config,reverse=false) {
  if(reverse)return reverseTrack(makeTrack(config));
  const authored=config.referencePath||(!config.layout&&AUTHORED_COURSES[config.id]);
  if(authored)return buildAuthoredTrack(config,authored);
  const step = 8, points = [];
  const recipe=config.layout||COURSE_LAYOUTS[config.id],total=recipe.reduce((sum,p)=>sum+p[0],0);
  let cursor=0;const sectors=recipe.map(([weight,degrees])=>{const start=cursor,length=weight/total*config.length;cursor+=length;return {start,end:cursor,length,radians:degrees*Math.PI/180};});
  let x = 0, z = 0, heading = 0;
  for (let i = 0; i <= Math.ceil(config.length / step) + 80; i++) {
    const s = i * step;
    const sector=sectors.find(p=>s>=p.start&&s<p.end);
    const t=sector?(s-sector.start)/sector.length:0;
    const curve=sector?sector.radians/sector.length*(1-Math.cos(t*Math.PI*2)):0;
    heading += curve * step;
    x += Math.sin(heading) * step;
    z += Math.cos(heading) * step;
    const y = -s * config.elevation / config.length + Math.sin(s / 210) * 2.5;
    points.push({ x, y, z, heading, curve, s });
  }
  const result={ ...config, step, points, width: 10.6 };
  return result;
}
// Progress always increases. Keep the original road for static scenery, and
// reverse the driving frame (including signed curvature and lateral offset).
export function reverseTrack(forward){
  if(forward.forward)return forward.forward;
  const {length,closed}=forward,renderSegments=forward.renderSegments??Math.ceil(length/forward.step);
  const step=length/renderSegments,points=[];
  for(let i=0;i<=renderSegments+80;i++){
    const s=i*step;
    if(!closed&&i>renderSegments){
      const p=points[renderSegments],extra=s-length;
      points.push({...p,s,x:p.x+extra*Math.sin(p.heading),z:p.z+extra*Math.cos(p.heading),curve:0});
    }else{
      const p=sample(forward,length-s);
      points.push({...p,s,heading:p.heading+Math.PI,curve:-p.curve});
    }
  }
  const sectionLengths=forward.sectionLengths?.slice().reverse();
  let end=0;
  return {...forward,forward,reverse:true,points,renderSegments,step,elevation:-forward.elevation,
    sectionLengths,sectionEnds:sectionLengths?.map(n=>end+=n)};
}
export function sample(track, s) {
  if(track.roundTrip){
    const {outbound,inbound,turnStart,returnStart,turn}=track.roundTrip;
    if(s<turnStart)return sample(outbound,s);
    if(s<returnStart)return turn.at(s-turnStart);
    const p=sample(inbound,s-returnStart);
    if(outbound.reverse)p.heading+=2*Math.PI;
    return p;
  }
  // Legacy layouts such as Atami end between two samples. Mirror their
  // original interpolation exactly, even at the fractional last segment.
  if(track.forward&&!track.forward.renderSegments&&s<=track.length){
    const p=sample(track.forward,track.length-Math.max(0,s));
    return {...p,heading:p.heading+Math.PI,curve:-p.curve};
  }
  const lap=track.closed?Math.floor(s/track.length):0;
  s-=lap*track.length;
  const f = clamp(s / track.step, 0, track.points.length - 1.001), i = Math.floor(f), t = f - i;
  const a = track.points[i], b = track.points[i + 1];
  const turn=lap?track.points[track.renderSegments].heading-track.points[0].heading:0;
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t), heading: mix(a.heading, b.heading, t)+lap*turn, curve: mix(a.curve, b.curve, t) };
}
export function worldAt(track, s, lateral = 0) {
  const p = sample(track, s);
  p.x += Math.cos(p.heading) * lateral; p.z -= Math.sin(p.heading) * lateral;
  return p;
}
export function makeRoundTripTrack(config,reverse=false){
  const outbound=makeTrack(config,reverse);
  if(outbound.closed)throw Error('El duelo ida y vuelta requiere un trayecto abierto.');
  const inbound=reverseTrack(outbound),turnStart=outbound.length,apron=sample(outbound,turnStart);
  const turn=turnaroundPath(apron),returnStart=turnStart+turn.length;
  const length=returnStart+inbound.length,renderSegments=Math.ceil(length/4);
  const track={...outbound,closed:false,length,renderSegments,step:length/renderSegments,
    roundTrip:{outbound,inbound,turnStart,returnStart,apron,turn,finish:length-ROUND_TRIP_START}};
  const splits=route=>route.sectionEnds?.slice(0,-1)||[.25,.5,.75].map(f=>f*route.length);
  track.sectionEnds=[...splits(outbound),turnStart,returnStart,...splits(inbound).map(s=>returnStart+s),length];
  track.points=Array.from({length:renderSegments+1},(_,i)=>{
    const s=i*track.step;
    return {...sample(track,s),s};
  });
  return track;
}
export function makeRaceTrack(config,{roundTrip=false,reverse=false}={}){
  return roundTrip?makeRoundTripTrack(config,reverse):makeTrack(config,reverse);
}

export const raceFinishDistance=(track,laps=1)=>track.roundTrip?.finish??track.length*(track.closed?laps:1);
export function campaignRivalStart(gridIndex){
  return gridIndex===undefined?{s:24,lateral:1.25}:{s:gridIndex<2?22:12,lateral:gridIndex%2===0?1.7:-1.7};
}
export function roadGrade(track,s){
  const a=track.closed?s-8:Math.max(0,s-8),b=track.closed?s+8:Math.min(track.length,s+8);
  return clamp((sample(track,b).y-sample(track,a).y)/Math.max(1,b-a),-.18,.18);
}
export function createRace(car, track, opts = {}) {
  if(opts.build)car=applyBuild(car,opts.build);
  const mode=opts.mode||'battle',rival=opts.rival||(track.roundTrip?ROUND_TRIP_RIVAL:RIVALS[track.rival]);
  const laps=track.closed?(opts.laps||1):1,finishDistance=raceFinishDistance(track,laps);
  const race={ car, track, rival,draft:createDraft(),contactCooldown:0,boss:createBossState(rival),aiDriver:opts.aiDriver?createAIDriver(opts.aiDriver):null, campaignStage:opts.campaignStage||null, eventKind:opts.eventKind||null,campaignRules:!!opts.campaignRules,laps,finishDistance,targetTime:opts.targetTime||null,rematch:opts.rematch===true,fog:!!opts.fog,s: 12, lateral: -1.7, speed: 0, yaw: 0, yawRate:0, travelYaw:0, lateralV: 0, steer: 0, gripUsage:0, understeer:0, cornerSpeed:car.max, handbrakeDown:false,handbrakeTime:0, driftAssist:0, slipAngle:0, gear: 1, rpm: 1000, elapsed: 0, countdown: 3, rivalS: 24, rivalSpeed: 0, rivalLateral:1.5,rivalYaw:0,rivalFinished:false, opponent:null,rivalBraking:false,rivalSteer:0,headlights:true,night:opts.night!==false,blindTime:0,blindPasses:0,blindAward:0,blindArmed:false,braking:false,skill:createSkillState(),focus:createFocus(opts.focusType,opts.focusEnabled!==false),resetId:0,resetHold:0,resetCooldown:0,wallContact:0,wallTouch:0, drift: 0, driftPoints: 0, combo: 0, bestCombo: 0, wallCooldown: 0, collision: 0, checkpoints: 0, timeLeft: Math.ceil(finishDistance/22)+35, finished: false, won: false, manual: !!opts.manual, wet: !!opts.wet, mode, rivalLevel:rivalLevel(rival) };
  race.gradePhysics=opts.gradePhysics===true;
  if(track.roundTrip){
    race.turnControl=opts.turnControl==='manual'?'manual':'assisted';
    race.s=race.rivalS=ROUND_TRIP_START;
    race.turnSplit=race.rivalTurnSplit=null;
    race.turnExitSplit=race.rivalTurnExitSplit=null;
    race.timeLeft=Math.ceil(finishDistance/23)+75;
  }
  if(race.eventKind==='trial'){race.lateral=0;race.boss=null;race.timeLeft=Math.max(race.timeLeft,race.targetTime+30);}
  if(race.eventKind==='grid'){
    race.boss=null;race.place=opts.rivals.length+1;race.fieldSize=race.place;
    race.grid=opts.rivals.map((driver,index)=>{
      const opponent=createRace(rivalCar(driver),track,{mode:'time',rival:driver,wet:race.wet,night:race.night,focusEnabled:false,aiDriver:driver,laps});
      return Object.assign(opponent,campaignRivalStart(index),{countdown:0,timeLeft:10000});
    });
    race.netOpponents=race.grid.map(gridPose);
  }
  if(mode==='campaign'&&opts.eventKind!=='trial'){
    const times=(opts.rivals||[rival]).map(driver=>driver.estimatedTimeSec??driver.targetTimeSec??0);
    if(times.some(Boolean))race.timeLeft=Math.max(race.timeLeft,Math.min(830,Math.max(...times)+30));
  }
  return race;
}
function gridPose(o){return {...vehiclePose(o),id:'grid-'+o.rival.id,carId:o.car.id,steer:o.steer,headlights:o.headlights,braking:o.braking,drift:o.drift,slipAngle:o.slipAngle};}
export function rivalCar(rival){
 const car=ALL_CARS.find(c=>c.id===rival.car)||CARS[0],style=rivalStyle(rival);
 const timed=timedRivalCar(rival);
 if(timed)return {...car,...timed,color:rival.color||car.color};
 // Campaign tuning uses the rival's preparation, independent of the dealership build.
 const base={...car,...car.rivalSetup};
 const tune={Grip:{accel:1.15,max:1.09,grip:1,brakes:1.30},Complete:{accel:1.09,max:1.025,grip:1.04,brakes:1.16},Skiller:{accel:1.055,max:.96,grip:1.08,brakes:1.08}}[style];
 const ng=rival.ngplus;
 return {...base,accel:base.accel*tune.accel*(ng?1.22:1),max:base.max*tune.max*(ng?1.10:1),grip:base.grip*tune.grip*(ng?1.16:1),brakePower:(base.brakePower||1)*tune.brakes*(ng?1.20:1),aiWetGripRetention:.96,color:rival.color||base.color};
}
export function rivalDriverInput(r,o,dt){return driveRival(r,o,dt,{sample,lateralGrip,steeringAngle,steeringAlignment,clamp});}
const precision=100000;
const continuousMotion=['s','lateral','speed','yaw','yawRate','travelYaw','lateralV','steer','driftAssist','understeer','slipAngle','drift','targetLine'];
const continuousPedals=['slide','slip','slipRate','pedal','brake','throttle'];
function stabilizeDuel(r){
  // Browser and server builds of V8 can differ by a few ULPs in trig and
  // easing. Repeated contact amplifies those differences over a long duel.
  const atExit=r.s===r.track.roundTrip.returnStart;
  for(const key of continuousMotion)
    if(Number.isFinite(r[key])&&(key!=='s'||!atExit))r[key]=Math.round(r[key]*precision)/precision;
  if(r.aiDriver)for(const key of continuousPedals)
    if(Number.isFinite(r.aiDriver[key]))r.aiDriver[key]=Math.round(r.aiDriver[key]*precision)/precision;
  r.draft.strength=Math.round(r.draft.strength*precision)/precision;
}
function stepTurnApproach(r,input,dt){
  const {turnStart}=r.track.roundTrip;
  const q=r.turnTiming??={start:r.s,lateral:r.lateral,yaw:r.yaw,time:0,index:0,hits:0,results:[],
    sequence:r.track.reverse?[1,-1,1]:[-1,1,-1]};
  if(input.turnTap&&q.index<3){
    const hit=input.turnTap===q.sequence[q.index++];
    q.results.push(hit);
    q.hits+=Number(hit);
  }
  q.time=q.time+dt>=TURN_TIMING_SECONDS-1e-9?TURN_TIMING_SECONDS:q.time+dt;
  const blend=q.time/TURN_TIMING_SECONDS;
  r.s=mix(q.start,turnStart,blend*(1.35-.35*blend));
  r.speed=(turnStart-q.start)/TURN_TIMING_SECONDS*(1.35-.7*blend);
  r.lateral=q.lateral*(1-blend);
  r.yaw=r.travelYaw=q.yaw*(1-blend);
  r.yawRate=r.lateralV=r.steer=r.drift=r.slipAngle=0;
  r.braking=true;r.throttlePressure=0;r.rpm=2000+r.speed*125;
}
function stepTurn(r,dt){
  const {turnStart,returnStart}=r.track.roundTrip;
  if(!r.turnEntry){
    r.turnEntry={speed:clamp(r.speed,9,15),lateral:r.lateral,yaw:r.yaw};
    clearDraft(r);
  }
  const progress=(r.s-turnStart)/(returnStart-turnStart);
  const merge=clamp(progress*6,0,1),ease=merge*merge*(3-2*merge);
  const hitCount=r.turnTiming?.hits;
  const exit=clamp((progress-.65)/.35,0,1);
  const speed=(10-2.5*Math.sin(Math.PI*progress))*
    ([.64,.83,1,1.5][hitCount]??1)+exit*exit*([0,1,2,6][hitCount]??0);
  r.speed=mix(r.turnEntry.speed,speed,ease);
  r.lateral=r.turnEntry.lateral*(1-ease);
  r.yaw=r.travelYaw=r.turnEntry.yaw*(1-ease);
  r.yawRate=r.lateralV=r.steer=r.slipAngle=r.drift=r.driftAssist=0;
  r.braking=progress<.5;
  r.throttlePressure=hitCount===3?exit:0;
  r.rpm=2000+r.speed*125;
  if(!r.manual)r.gear=1;
  r.s=Math.min(returnStart,r.s+r.speed*dt);
}
export function updateRace(r, input, dt, traffic=null) {
  if (r.finished) return;
  dt = clamp(dt, 0, .05);
  if (r.countdown > 0) { r.countdown = Math.max(0, r.countdown - dt); return; }
  const beforePlayer=vehiclePose(r),frameStartS=r.s;
  const duel=r.mode!=='time'&&!['trial','grid'].includes(r.eventKind);
  const roundTrip=r.track.roundTrip,turning=turningAround(r),assisted=assistedTurn(r);
  const approach=roundTrip&&!r.aiDriver&&r.turnControl==='assisted'&&
    r.s<roundTrip.turnStart&&r.s>=roundTrip.turnStart-40;
  if(duel&&!r.opponent){
    r.opponent=createRace(rivalCar(r.rival),r.track,{mode:'time',wet:r.wet,night:r.night,focusEnabled:false,aiDriver:r.rival,laps:r.laps,gradePhysics:r.gradePhysics,turnControl:r.turnControl});
    const start=roundTrip?{s:ROUND_TRIP_START,lateral:1.7}:campaignRivalStart();
    Object.assign(r.opponent,start,{countdown:0,timeLeft:10000});
  }
  const beforeOpponent=r.opponent?vehiclePose(r.opponent):null;
  const gridBefore=r.grid?.map(vehiclePose);
  r.contactCooldown=Math.max(0,(r.contactCooldown||0)-dt);
  updateSlipstream(r,traffic||gridBefore||(r.opponent?[beforeOpponent]:[]),dt,worldAt);
  r.elapsed += dt; r.timeLeft -= dt; r.collision = Math.max(0, r.collision - dt * 2); r.wallCooldown -= dt;
  if(approach){
    stepTurnApproach(r,input,dt);
    updateFocus(r,dt,0,lateralGrip(r.car,r.wet));
  }else if(assisted){
    stepTurn(r,dt);
    updateFocus(r,dt,0,lateralGrip(r.car,r.wet));
  }else{
  const manualTurn=turning&&r.turnControl==='manual';
  const resetHeld=r.resetHold>0;r.resetHold=Math.max(0,r.resetHold-dt);r.resetCooldown=Math.max(0,r.resetCooldown-dt);
  if(resetHeld)input={steer:0,throttle:false,brake:true,handbrake:false};
  r.wallTouch=Math.max(0,r.wallTouch-dt);if(r.wallTouch===0)r.wallContact=0;
  const concentrating=r.focus.remaining>0&&r.focus.enabled!==false&&r.collision===0,power=focusType(r),counter=r.aiDriver?.counter,undraftedMax=r.car.max*(concentrating?power.topSpeed:1)*(counter?.topSpeed||1),maxSpeed=undraftedMax*draftSpeedMultiplier(r);
  const p = sample(r.track, r.s), speed = r.speed,profile=handling(r.car),edge=roadEdge(r.track,r.s);
  if(roundTrip&&r.turnControl==='assisted'&&r.s<roundTrip.turnStart){
    const remaining=roundTrip.turnStart-r.s;
    if(remaining<65&&speed>Math.sqrt(12**2+2*14*remaining))input={...input,throttle:false,brake:true};
  }
  // The +Z camera sees world +X on its left; positive player input is screen-right.
  const targetSteer = -clamp(input.steer || 0, -1, 1);
  r.steer = mix(r.steer, targetSteer, 1 - Math.exp(-dt * profile.steering));
  const ai=!!r.aiDriver,throttle=ai?clamp(Number(input.throttle)||0,0,1):Number(!!input.throttle),brake=ai?clamp(Number(input.brake)||0,0,1):Number(!!input.brake);
  const handbrake=!!input.handbrake&&speed>8,braking=brake>0;
  r.handbrakeTime=handbrake?(r.handbrakeTime||0)+dt:0;
  r.braking=ai?brake>(r.braking?.035:.075):braking;
  r.brakePressure=brake;r.throttlePressure=throttle;
  const baseGrip=lateralGrip(r.car,r.wet)*(counter?.grip||1),technique=cornerTechnique(r,p.curve,handbrake);
  const driftGrip=r.aiDriver?.style==='Skiller'?Math.max(.32,profile.driftGrip):profile.driftGrip;
  const grip=baseGrip*(1+driftGrip*technique)*(concentrating?power.grip:1),wheelbase=r.car.wheelbase??(r.car.id==='r32'?2.62:r.car.id==='rx7'?2.43:2.4);
  const brakeInitiation=(ai?brake>.18&&r.aiDriver.style!=='Grip':braking)&&Math.abs(r.steer)>.32&&speed>16;
  if(handbrake&&!r.handbrakeDown&&Math.abs(targetSteer)>.15){r.driftAssist=1;r.yawRate+=Math.sign(targetSteer)*1.1;}
  if(handbrake&&Math.abs(r.steer)>.15)r.driftAssist=1;
  else if(brakeInitiation)r.driftAssist=Math.max(r.driftAssist,ai&&r.aiDriver.style==='Complete'?.2:.45);
  r.handbrakeDown=handbrake;
  if(r.aiDriver?.style==='Skiller')r.driftAssist=Math.max(r.driftAssist,r.aiDriver.slide*.85);
  if(!handbrake)r.driftAssist=Math.max(0,r.driftAssist-dt*profile.driftDecay);
  // The friction budget limits the *velocity direction*, independently of body
  // rotation. More steering cannot create more lateral force at excessive speed.
  const budget=grip*(ai?1-throttle*(1-profile.throttleGrip)-brake*.04:input.throttle?profile.throttleGrip:braking?.96:1)*(handbrake?.66:1);
  const requestedRate=speed/wheelbase*Math.tan(r.steer*steeringAngle(speed,r));
  const yawBudget=budget/Math.max(6,speed)*(1+r.driftAssist*(r.aiDriver?.style==='Skiller'?1.35:.75));
  const bodyRate=clamp(requestedRate,-yawBudget,yawBudget);
  r.yawRate=mix(r.yawRate,bodyRate,1-Math.exp(-dt*(r.aiDriver?.style==='Skiller'?24:r.aiDriver?.style==='Complete'?18:r.driftAssist>0?14:11)));
  const alignment=steeringAlignment(r,brake,handbrake)*(concentrating?power.alignment:1);
  const travelRate=clamp((r.yaw-r.travelYaw-(r.aiDriver?.slip||0))*alignment,-budget/Math.max(6,speed),budget/Math.max(6,speed));
  const progressRate=speed*Math.cos(r.travelYaw)/clamp(1-p.curve*r.lateral,.65,1.35);
  const roadRate=p.curve*Math.max(0,progressRate);
  const yawLimit=manualTurn?Math.PI:1.4;
  r.yaw=clamp(r.yaw+(r.yawRate-roadRate)*dt,-yawLimit,yawLimit);
  r.travelYaw=clamp(r.travelYaw+(travelRate-roadRate)*dt,-yawLimit,yawLimit);
  r.slipAngle=r.yaw-r.travelYaw;
  // Sliding requires a rear-axle release. Ordinary steering is grip driving.
  const slide=clamp((Math.abs(r.slipAngle)-.08)*4,0,1);
  r.drift=mix(r.drift,r.driftAssist>0?Math.max(slide,r.driftAssist*.65):slide*.3,1-Math.exp(-dt*8));
  r.gripUsage=Math.abs(requestedRate)*speed/Math.max(1,budget);
  const roadDemand=Math.abs(p.curve)*speed*speed/Math.max(1,budget);
  r.understeer=mix(r.understeer,clamp(Math.max(roadDemand-1,(r.gripUsage-1)*.35),0,1),1-Math.exp(-dt*8));
  r.cornerSpeed=Math.sqrt(grip/Math.max(.00001,Math.abs(p.curve)));
  r.lateralV=Math.sin(r.travelYaw)*speed;
  r.lateral+=r.lateralV*dt;
  if(r.manual&&input.gearEpoch===r.resetId&&Number.isInteger(input.gear)&&input.gear>=1&&input.gear<=5)r.gear=input.gear;
  const gearMax = [0, 20, 33, 44, 55, maxSpeed];
  if (!r.manual) { while (r.gear < 5 && speed > gearMax[r.gear] * .91) r.gear++; while (r.gear > 1 && speed < gearMax[r.gear - 1] * .72) r.gear--; }
  const accel = r.car.accel * Math.max(.15, 1 - speed / (maxSpeed * 1.13))*(concentrating?power.acceleration:1)*(counter?.acceleration||1);
  const overrev = r.manual && speed > gearMax[r.gear] ? 0 : 1;
  const handbrakeTapDrag=r.car.profile==='agile'?4:6;
  const handbrakeDrag=handbrake?(r.handbrakeTime<=.18?handbrakeTapDrag:profile.handbrakeDrag):0;
  const slideLoss=profile.slideLoss*(1-technique*.45)*(r.aiDriver?.style==='Skiller'?1-r.aiDriver.level*.08:1);
  const driveForce=ai?throttle*(accel*overrev+1.05)-1.05:input.throttle&&!braking?accel*overrev:-1.05;
  if(r.gradePhysics){
    const grade=r.grade=roadGrade(r.track,r.s);
    // Gravity acts equally on all cars. Heavier cars retain a little more
    // momentum under braking for the same brake setup. Hold still at rest.
    const mass=clamp((Number(r.car.weight)||1200)/1200,.75,1.5);
    const gravity=-9.81*grade/Math.hypot(1,grade);
    const inertia=braking?brake*19*(1-1/Math.sqrt(mass))*.32:0;
    r.speed+=(gravity*(input.throttle?1:Math.min(1,speed/2))+inertia)*dt;
  }
  r.speed += (driveForce - (braking ? brake*19*(r.car.brakePower||1)*(concentrating?power.braking:1)*(counter?.braking||1) : 0) - handbrakeDrag - .00048 * speed * speed * (1-r.draft.strength*SLIPSTREAM.dragReduction) - r.understeer*3.2 - (Math.abs(r.slipAngle)*speed*.10+r.drift*1.2)*slideLoss) * dt;
  if (Math.abs(r.lateral) > edge-.55) r.speed -= dt * 5;
  const wallSide=Math.sign(r.lateral),scraping=r.wallTouch>0&&r.wallContact===wallSide&&Math.abs(r.lateral)>edge-.2&&wallSide*(r.travelYaw+r.yaw)>0;
  if (Math.abs(r.lateral)>=edge || scraping) {
    const fresh=r.wallContact!==wallSide||r.wallTouch===0;
    r.lateral=wallSide*Math.min(Math.abs(r.lateral),edge);
    if(fresh&&r.wallCooldown<=0){r.speed*=.69;r.collision=1;r.wallCooldown=.85;penalizeImpact(r);}
    r.wallContact=wallSide;r.wallTouch=.18;
    // Friction only while physically touching the wall, with no speed cap.
    if(!fresh)r.speed-=Math.max(0,r.speed)*(manualTurn?4:.18)*dt;
    // Slide along the barrier: discard only motion and rotation into the wall.
    // Keeping an outward body yaw used to turn every correction back into it.
    if(!manualTurn){
      r.travelYaw=wallSide*Math.min(0,wallSide*r.travelYaw);r.yaw=wallSide*Math.min(0,wallSide*r.yaw);r.yawRate=wallSide*Math.min(0,wallSide*r.yawRate);
    }
    r.lateralV=Math.sin(r.travelYaw)*Math.max(0,r.speed);r.slipAngle=r.yaw-r.travelYaw;r.driftAssist=0;r.drift=Math.min(r.drift,.15);r.understeer=Math.min(r.understeer,.35);
  }
  // Leaving the wake removes its force, not the momentum already earned.
  // Extra speed coasts down; it cannot grow or exceed the 5% draft ceiling.
  const draftCoast=r.draft.strength>0?Math.min(undraftedMax*(1+SLIPSTREAM.topSpeed),speed-dt*.25):0;
  r.speed = clamp(r.speed, 0, Math.max(maxSpeed,draftCoast));
  r.rpm = clamp(1000 + r.speed / gearMax[r.gear] * 7000, 900, 8500);
  r.s+=r.speed*Math.max(manualTurn?0:.12,Math.cos(r.travelYaw))/clamp(1-p.curve*r.lateral,.65,1.35)*dt;
  if(roundTrip&&r.turnControl==='assisted'&&frameStartS<roundTrip.turnStart&&r.s>=roundTrip.turnStart)r.s=roundTrip.turnStart;
  if (r.drift > .25 && Math.abs(r.slipAngle)>.09 && r.speed > 12 && Math.abs(r.lateral) < edge-.45) { r.combo += dt * r.speed * r.drift * 7; r.driftPoints += dt * r.speed * r.drift * 7; r.bestCombo = Math.max(r.bestCombo, r.combo); } else r.combo = Math.max(0, r.combo - dt * 180);
  updateCornerSkill(r,dt,p.curve,grip);
  updateFocus(r,dt,p.curve,baseGrip);
  }
  if(roundTrip){
    stabilizeDuel(r);
    const splitAt=gate=>r.elapsed-dt*(1-clamp((gate-frameStartS)/Math.max(.00001,r.s-frameStartS),0,1));
    if(r.turnSplit==null&&r.s>=roundTrip.turnStart)r.turnSplit=splitAt(roundTrip.turnStart);
    if(r.turnExitSplit==null&&r.s>=roundTrip.returnStart)r.turnExitSplit=splitAt(roundTrip.returnStart);
  }
  const lap=Math.min(r.laps-1,Math.floor(r.s/r.track.length)),lapS=r.s-lap*r.track.length;
  const checkpoint=4*lap+(r.track.sectionEnds?r.track.sectionEnds.slice(0,-1).filter(s=>lapS>=s).length:Math.min(3,Math.floor(lapS/(r.track.length/4))));
  if(checkpoint>r.checkpoints){r.timeLeft+=14;r.checkpoints=checkpoint;}
  r.blindAward=Math.max(0,r.blindAward-dt);
  if(duel){
    const previousGap=r.rivalS-r.s;
    const opponentStartS=r.opponent.s;
    const sensedPlayer={...beforePlayer,lateralV:Math.sin(beforePlayer.travelYaw)*beforePlayer.speed,rival:r.rival,boss:r.boss,night:r.night,headlights:r.headlights,rematch:r.rematch};
    const o=r.opponent,opponentTurning=turningAround(o);
    const sameLeg=!roundTrip||turning===opponentTurning&&(frameStartS<roundTrip.turnStart)===(o.s<roundTrip.turnStart);
    const approaching=!sameLeg&&!turning&&!opponentTurning&&roundTrip?
      roundTrip.returnStart+roundTrip.turnStart-frameStartS-o.s:Infinity;
    const observed=sameLeg?sensedPlayer:{...sensedPlayer,s:o.s-200,finished:true,
      oncoming:clamp(1-Math.abs(approaching)/75,0,1)};
    const canContact=sameLeg&&!assisted&&!approach&&!assistedTurn(o);
    updateRace(o,assistedTurn(o)?{}:rivalDriverInput(observed,o,dt),dt,canContact?[beforePlayer]:[]);
    if(canContact&&turningAround(r)===turningAround(o)&&!assistedTurn(r)&&!assistedTurn(o)){
      const contact=resolveVehicleContact(r,o,beforePlayer,beforeOpponent);
      if(contact&&roundTrip){stabilizeDuel(r);stabilizeDuel(o);}
    }
    r.rivalS=o.s;r.rivalSpeed=o.speed;r.rivalLateral=o.lateral;r.rivalYaw=o.yaw;r.rivalBraking=o.braking;r.rivalSteer=o.steer;r.rivalFinished=o.finished;r.rivalTurnSplit=o.turnSplit;
    if(roundTrip)r.rivalTurnExitSplit=o.turnExitSplit;
    r.rivalFinishFraction=o.s>=r.finishDistance?clamp((r.finishDistance-opponentStartS)/Math.max(.00001,o.s-opponentStartS),0,1):1;
    r.rivalDrift=o.drift;r.rivalSlip=o.slipAngle;updateBossState(r,dt,sample(o.track,o.s).curve);
    if(r.night&&!r.headlights&&r.speed>18&&previousGap>4.5&&previousGap<45&&r.collision===0){r.blindTime+=dt;if(r.blindTime>1)r.blindArmed=true;}
    else r.blindTime=Math.max(0,r.blindTime-dt*2);
    if(r.blindArmed&&!r.headlights&&r.night&&r.s>r.rivalS+6&&r.collision===0){r.blindPasses++;r.blindAward=2.5;r.skill.points+=600;r.blindArmed=false;}
    if(r.headlights||!r.night||r.collision>0||r.rivalS-r.s>65){r.blindArmed=false;r.blindTime=0;}
  }
  if(r.grid)updateGrid(r,dt,beforePlayer,gridBefore,frameStartS);
  if (r.s >= r.finishDistance || r.timeLeft <= 0 || (duel&&r.rivalFinished)) {
    r.finished=true;
    const crossed=r.s>=r.finishDistance;
    const fraction=crossed?clamp((r.finishDistance-frameStartS)/Math.max(.00001,r.s-frameStartS),0,1):1;
    if(crossed&&(r.eventKind||r.laps>1||roundTrip))r.elapsed-=dt*(1-fraction);
    else if(duel&&roundTrip&&r.rivalFinished)r.elapsed-=dt*(1-r.rivalFinishFraction);
    r.won=crossed&&(r.eventKind==='trial'?r.elapsed<=r.targetTime:r.eventKind==='grid'?r.place===1:!duel||!r.rivalFinished||fraction<r.rivalFinishFraction);
  }
}

function updateGrid(r,dt,beforePlayer,before,frameStartS){
  const poses=[beforePlayer,...before],cars=[r,...r.grid];
  for(const [index,opponent] of r.grid.entries()){
    if(opponent.finished)continue;
    const prior=before[index],traffic=poses.filter(p=>p!==prior);
    const obstruction=traffic.filter(p=>!p.finished&&p.s>prior.s)
      .sort((a,b)=>(a.s-prior.s)+Math.abs(a.lateral-prior.lateral)*8-((b.s-prior.s)+Math.abs(b.lateral-prior.lateral)*8))[0];
    const sensed={...(obstruction||{...prior,finished:true}),rival:opponent.rival,night:r.night,headlights:r.headlights};
    updateRace(opponent,rivalDriverInput(sensed,opponent,dt),dt,traffic);
  }
  for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++)resolveVehicleContact(cars[i],cars[j],poses[i],poses[j]);
  const finishFraction=(car,start)=>clamp((r.finishDistance-start)/Math.max(.00001,car.s-start),0,1);
  r.place=1+r.grid.filter((opponent,i)=>r.s<r.finishDistance?opponent.s>r.s:
    opponent.s>=r.finishDistance&&(before[i].finished||finishFraction(opponent,before[i].s)<=finishFraction(r,frameStartS))).length;
  r.netOpponents=r.grid.map(gridPose);
}
