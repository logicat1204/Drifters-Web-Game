import assert from 'node:assert/strict';
import {chromium} from 'playwright';

process.env.DB_BACKEND='sqlite';process.env.DB_PATH=':memory:';
const {server,store}=await import('../server.mjs');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'msedge'})});
 const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/api/health');
 const results=await page.evaluate(async()=>{
  const {DrivingAudio}=await import('/js/driving-audio.js');
  const settings={engineVolume:100,tireVolume:0,weatherVolume:0,camera:0};
  const race=(id,rpm=6500)=>({car:{id},s:500,lateral:0,speed:50,rpm,mode:'time'});
  const stats=buffer=>{let peak=0,sum=0,high=0,count=0;for(let channel=0;channel<buffer.numberOfChannels;channel++){const data=buffer.getChannelData(channel);for(let i=4800;i<data.length;i++){peak=Math.max(peak,Math.abs(data[i]));sum+=data[i]*data[i];high+=(data[i]-data[i-1])**2;count++;}}return {peak,rms:Math.sqrt(sum/count),high:Math.sqrt(high/count)};};
  const levels=[];
  for(const [id,rpm,throttle,interior,tunnel=false] of [['ae86',1000,0,false],['ae86',6500,1,false],['r32',6500,1,false],['fc3s',6500,1,false],['r8',6500,1,false],['ae86',6500,0,false],['ae86',6500,1,true],['ae86',6500,1,false,true],['r8',8100,1,false]]){
   const ctx=new OfflineAudioContext(2,48000*2,48000),audio=new DrivingAudio(ctx,ctx.destination,id);await audio.ready;
   audio.update(race(id,rpm),true,{...settings,camera:interior?3:0},{throttle},tunnel?[{start:450,end:570}]:[]);
   levels.push({id,rpm,throttle,interior,...audio.diagnostics,...stats(await ctx.startRendering())});
  }
  const ctx=new OfflineAudioContext(2,48000*2,48000),audio=new DrivingAudio(ctx,ctx.destination);await audio.ready;
  const initial=audio.diagnostics;
  await audio.prepare(['fc3s']);const first=audio.diagnostics.buffers;
  await audio.prepare(['rx7','rx7amemiya']);const cached=audio.diagnostics.buffers;
  await audio.prepare(['r32','r8']);
  const grid={...race('ae86'),eventKind:'grid',grid:[{}, {}, {}],netOpponents:['rx7','r32','r8'].map((carId,i)=>({carId,s:501+i,lateral:i-1,speed:50}))};
  audio.update(grid,true,settings,{throttle:1});const full=audio.diagnostics;
  grid.netOpponents[2].s=800;audio.update(grid,true,settings,{throttle:1});const distant=audio.diagnostics;
  audio.update(grid,false,settings);const paused=audio.diagnostics;
  audio.update(grid,true,settings,{throttle:1});const resumed=audio.diagnostics;
  const zeroCtx=new OfflineAudioContext(2,24000,24000),zeroAudio=new DrivingAudio(zeroCtx,zeroCtx.destination);await zeroAudio.ready;
  zeroAudio.update(race('ae86'),true,{...settings,engineVolume:0},{throttle:1});const zero=stats(await zeroCtx.startRendering());
  return {levels,initial,first,cached,full,distant,paused,resumed,zero,grid:stats(await ctx.startRendering())};
 });
 assert.deepEqual(results.initial.families,['four']);assert.equal(results.initial.loops,0);
 assert.equal(results.first,29);assert.equal(results.cached,results.first,'RX-7 variants share decoded rotary buffers');
 assert.equal(results.full.loops,31);assert.equal(results.distant.loops,26);assert.equal(results.paused.loops,0);assert.equal(results.resumed.loops,26);
 for(const entry of results.levels){
  assert.equal(entry.format,'v3');assert.equal(entry.status,'recordings');assert.deepEqual(entry.bankErrors,{});
  assert.equal(entry.playerBank,entry.id==='fc3s'?2:3);
  assert.equal(entry.families.length,1);assert.ok(entry.rms>.004&&entry.peak<.98,JSON.stringify(entry));
 }
 assert.equal(results.levels[7].mix.tunnel,1);
 assert.ok(results.levels[5].rms<results.levels[1].rms,'overrun is quieter than acceleration');
 assert.ok(results.levels[6].high<results.levels[1].high,'cabin muffles high frequencies');
 assert.ok(results.zero.rms<1e-6);assert.ok(results.grid.peak<.98);
 // A broken recording only reverts its own family, without muting other cars.
 await page.route('**/assets/engines_v3/bac-on-low.wav',route=>route.fulfill({status:404,body:'missing'}));
 const partial=await page.evaluate(async()=>{
  const {DrivingAudio}=await import('/js/driving-audio.js');
  const ctx=new OfflineAudioContext(2,24000,24000),audio=new DrivingAudio(ctx,ctx.destination);
  await audio.prepare(['r32']);
  return [audio.banks.get('four').version,audio.banks.get('six').version];
 });
 assert.deepEqual(partial,[2,3]);
 await page.route('**/assets/engines_v2_pack/**',route=>route.fulfill({status:404,body:'missing'}));
 const fallback=await page.evaluate(async()=>{const {DrivingAudio}=await import('/js/driving-audio.js');const ctx=new OfflineAudioContext(2,24000,24000),audio=new DrivingAudio(ctx,ctx.destination);await audio.ready;return audio.diagnostics;});
 assert.equal(fallback.status,'recordings');assert.equal(fallback.format,'legacy');assert.equal(fallback.buffers,4);
 await page.route('**/assets/audio/engines/bank.json',route=>route.fulfill({status:404,body:'missing'}));
 const synthetic=await page.evaluate(async()=>{const {DrivingAudio}=await import('/js/driving-audio.js');const ctx=new OfflineAudioContext(2,24000,24000),audio=new DrivingAudio(ctx,ctx.destination);await audio.ready;return audio.diagnostics;});
 assert.equal(synthetic.status,'fallback');assert.equal(synthetic.buffers,0);assert.deepEqual(errors,[]);
 console.log('ENGINE PACK OK',results.levels.map(({id,rpm,rms,peak})=>[id,rpm,rms,peak]));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));store.close();}
