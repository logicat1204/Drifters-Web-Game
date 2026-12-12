import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {drivingMix,engineFamily,engineSampleMix,musicDucking} from '../js/driving-audio.js';
import {recordings,drivetrainMix,tunnelAmount} from '../js/engine-audio-v3.js';
test('V3 never drops either RPM curve between unequal on/off anchors',async()=>{
 for(const sources of Object.values(recordings)){
  const loops=[{state:'on',rpm:900,reference:900,gain_db:-9},...sources].map(l=>({...l,level:.9*10**(l.gain_db/20)}));
  const bank={version:3,loops};
  for(const loop of sources){
   const wav=await readFile(new URL('../assets/engines_v3/'+loop.file,import.meta.url));
   assert.equal(wav.readUInt32LE(40),wav.length-44);
   assert.ok(wav.length<=44+4*4*48000);
  }
  for(let rpm=900;rpm<=8500;rpm+=10)for(const throttle of [0,.25,.5,.75,1]){
   const mix=engineSampleMix(bank,rpm,throttle);
   assert.ok(Math.hypot(...mix.map(m=>m.gain))>.1);
   assert.ok(mix.every(m=>m.rate>0&&Number.isFinite(m.rate)&&m.gain>=0&&m.gain<1));
   assert.ok(mix.filter(m=>m.gain>0).length<=4);
   if(throttle===1)assert.ok(mix.every((m,i)=>loops[i].state==='on'||m.gain===0));
   if(throttle===0&&rpm>=2600)assert.ok(mix.every((m,i)=>loops[i].state==='off'||m.gain===0));
  }
 }
});
test('transmission, limiter and tunnel reflections follow gameplay',()=>{
 const r={gear:2,speed:33,rpm:8000,track:{closed:true,length:1000}};
 const full=drivetrainMix(r,1,false,false),lift=drivetrainMix(r,0,false,false);
 assert.ok(full.cut.gain>0&&full.drive.gain>0&&full.coast.gain===0);
 assert.ok(lift.cut.gain===0&&lift.drive.gain===0&&lift.coast.gain>0);
 assert.equal(drivetrainMix({...r,speed:0,rpm:1000},1,false,false).drive.gain,0);
 assert.ok(drivetrainMix(r,1,false,true).drive.gain<full.drive.gain);
 assert.ok(drivetrainMix(r,1,true,false).drive.gain>full.drive.gain);
 assert.equal(drivetrainMix({...r,rpm:7300},1,false,false).cut.gain,0);
 const depth=s=>tunnelAmount({...r,s},[{start:100,end:170}]);
 assert.deepEqual([94,107,130,163,188,1130].map(depth),[0,.5,1,.5,0,1]);
});
test('audio reflects actual controls for any input device, soft slip, wet grip and interior damping',()=>{
 const r={rpm:6500,speed:50,drift:.65,understeer:0,wet:false},outside=drivingMix(r,{throttle:1,brake:true}),inside=drivingMix(r,{throttle:1,brake:true},true),wet=drivingMix({...r,wet:true},{brake:true});assert.ok(outside.load>drivingMix(r,{}).load);assert.ok(outside.brake>0);assert.ok(inside.wind<outside.wind);assert.ok(wet.tires<outside.tires);assert.equal(wet.rain,1);assert.ok(inside.tires<=1);assert.equal(drivingMix({...r,speed:0},{brake:true}).brake,0);
 for(const mix of [outside,inside,wet,drivingMix(null,{})])for(const v of Object.values(mix))if(typeof v==='number')assert.ok(Number.isFinite(v)&&v>=0&&v<=2);
 assert.equal(engineFamily('rx7'),'rotary');assert.equal(engineFamily('r32'),'six');assert.equal(engineFamily('ae86'),'four');assert.equal(engineFamily('r8'),'exotic');
});

test('the new engine banks match expanded car families, including campaign variants',()=>{
 for(const id of ['rx7','rx7amemiya','fc3s'])assert.equal(engineFamily(id),'rotary',id);
 for(const id of ['r32','r32v2','er34','r34','supra','grsupra','nsx','z33','exige','gt3','gt3rs','cayman'])assert.equal(engineFamily(id),'six',id);
 for(const id of ['r8','ferrari488','m6f13','amggtr'])assert.equal(engineFamily(id),'exotic',id);
 for(const id of ['ae86','eg6','ek9','evo6','a110','gt86','gt86turbo','sxe10'])assert.equal(engineFamily(id),'four',id);
});

test('pack samples exist and RPM crossfades cover idle, acceleration and overrun without gaps',async()=>{
 const root=new URL('../assets/engines_v2_pack/engines_v2/',import.meta.url);
 const index=JSON.parse(await readFile(new URL('banks.json',root),'utf8'));
 assert.equal(index.version,2);
 for(const path of Object.values(index.families)){
  const bank=JSON.parse(await readFile(new URL(path,root),'utf8'));
  for(const file of [...bank.loops.map(loop=>loop.file),...bank.pops]){
   const data=await readFile(new URL(file,root));
   assert.equal(data.toString('ascii',0,4),'RIFF',file);assert.equal(data.toString('ascii',8,12),'WAVE',file);
  }
  for(let rpm=bank.idle_rpm;rpm<=bank.redline_rpm;rpm+=137)for(const throttle of [0,.5,1]){
   const layers=engineSampleMix(bank,rpm,throttle);
   assert.ok(layers.some(layer=>layer.gain>0));
   assert.ok(layers.every(layer=>Number.isFinite(layer.gain)&&layer.gain>=0&&layer.gain<=1&&layer.rate>=.5&&layer.rate<=2));
   assert.ok(layers.filter(layer=>layer.gain>0).length<=4,'only adjacent RPM bands should be audible');
  }
  const on=engineSampleMix(bank,bank.redline_rpm*.7,1),off=engineSampleMix(bank,bank.redline_rpm*.7,0);
  assert.ok(on.every((layer,i)=>bank.loops[i].state!=='off'||layer.gain===0));
  assert.ok(off.every((layer,i)=>bank.loops[i].state!=='on'||layer.gain===0));
  const atRedline=engineSampleMix(bank,bank.redline_rpm,1),aboveRedline=engineSampleMix(bank,bank.redline_rpm*1.15,1);
  assert.ok(aboveRedline.find(layer=>layer.gain>0).rate>atRedline.find(layer=>layer.gain>0).rate,'high-revving cars keep increasing pitch');
 }
});
test('tires become audible during loaded grip corners and modest slip without squealing on a straight',()=>{
 const straight={rpm:6000,speed:45,drift:0,understeer:0,slipAngle:0,gripUsage:0};
 const corner=drivingMix({...straight,gripUsage:.85}),slide=drivingMix({...straight,slipAngle:.14});
 assert.equal(drivingMix(straight).tires,0);
 assert.ok(corner.tires>.2);
 assert.ok(slide.tires>corner.tires);
 assert.equal(drivingMix({...straight,speed:0,slipAngle:.4},{handbrake:true}).tires,0);
 assert.ok(drivingMix({...straight,braking:true}).brake>0);
 assert.equal(drivingMix({...straight,braking:true},{brake:false}).brake,0);
});
test('music gives modest headroom to cornering effects and returns to its full menu level',()=>{
 const straight=drivingMix({speed:45,rpm:6000});
 const corner=drivingMix({speed:45,rpm:6000,slipAngle:.2,skill:{intensity:1}},{brake:true});
 assert.equal(musicDucking(corner,false),1);
 assert.ok(musicDucking(corner,true)<musicDucking(straight,true));
 assert.ok(musicDucking(corner,true)>=.62);
 assert.equal(musicDucking(null,false),1);
});
