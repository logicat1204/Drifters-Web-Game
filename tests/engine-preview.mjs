// Render the production Web Audio graph. No microphone or system playback.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
process.env.DB_PATH=':memory:';
process.env.DB_BACKEND='sqlite';
const {server,store}=await import('../server.mjs');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:'msedge'})});
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port+'/api/health');
 const hz=44100,seconds=7,clips=[];
 for(const id of ['ae86','r32','r8','rx7']){
  const clip=await page.evaluate(async({hz,seconds,id})=>{
   const {DrivingAudio}=await import('/js/driving-audio.js');
   const ctx=new OfflineAudioContext(2,hz*seconds,hz);
   const audio=new DrivingAudio(ctx,ctx.destination,id);
   await audio.ready;
   const update=t=>{
    const rpm=t<.45?1000:t<2.6?1000+6300*(t-.45)/2.15:t<4.8?4750+3250*(t-2.6)/2.2:
     t<5.1?8000:8000-2650*(t-5.1);
    const race={car:{id},rpm,gear:t<2.6?1:2,speed:(rpm-1000)/7000*(t<2.6?20:33),s:t*30,mode:'time'};
    audio.update(race,t<6.65,{engineVolume:87,tireVolume:0,weatherVolume:0,camera:0},
     {throttle:t>=.45&&t<5.1?1:0},[{start:89,end:151}]);
   };
   update(0);
   const points=Array.from({length:seconds*40-1},(_,i)=>ctx.suspend((i+1)/40));
   const rendering=ctx.startRendering();
   for(const [i,point] of points.entries()){
    await point;update((i+1)/40);await ctx.resume();
   }
   const rendered=await rendering,pcm=new Uint8Array(hz*seconds*4),view=new DataView(pcm.buffer);
   let peak=0;
   for(let ch=0;ch<2;ch++){
    const samples=rendered.getChannelData(ch);
    for(let i=0;i<samples.length;i++){
     peak=Math.max(peak,Math.abs(samples[i]));
     view.setInt16(i*4+ch*2,Math.round(samples[i]*32767),true);
    }
   }
   let bytes='';
   for(let i=0;i<pcm.length;i+=16384)bytes+=String.fromCharCode(...pcm.subarray(i,i+16384));
   return {data:btoa(bytes),peak,errors:audio.diagnostics.bankErrors};
  },{id,hz,seconds});
  console.log(id,clip.peak);assert.deepEqual(clip.errors,{});assert.ok(clip.peak>.1&&clip.peak<1);
  clips.push(Buffer.from(clip.data,'base64'));
 }
 const header=Buffer.alloc(44),size=hz*seconds*4*clips.length;
 header.write('RIFF');header.writeUInt32LE(size+36,4);header.write('WAVEfmt ',8);
 header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22);
 header.writeUInt32LE(hz,24);header.writeUInt32LE(hz*4,28);header.writeUInt16LE(4,32);
 header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(size,40);
 await mkdir('data',{recursive:true});
 await writeFile('data/R-Dream-motores-v3.wav',Buffer.concat([header,...clips]));
}finally{
 await browser?.close();await new Promise(resolve=>server.close(resolve));store.close();
}
