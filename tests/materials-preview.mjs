import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
process.env.DB_PATH=':memory:';
const {server,store}=await import('../server.mjs');
const label=process.argv[2]??'current';
assert.match(label,/^[a-z0-9-]+$/);
const root='data/materials/'+label;
await mkdir(root,{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/api/health');
 await page.evaluate(async()=>{
  const [{Renderer},sim,{CornerEffects}]=await Promise.all([import('/js/renderer.js'),import('/js/sim.mjs'),import('/js/effects.js')]);
  document.body.style.margin='0';
  document.body.innerHTML='<canvas style="display:block;width:100vw;height:100vh"></canvas><canvas id="fx" style="position:absolute;inset:0;width:100%;height:100%"></canvas>';
  const effects=new CornerEffects(document.querySelector('#fx'));
  const renderer=new Renderer(document.querySelector('canvas'));
  renderer.quality=1;
  renderer.setCar(sim.CARS[0]);
  if(!await renderer.atlasReady)throw Error('Missing environment atlas');
  window.prepare=async([id,t,day,wet,level,extras,camera=0])=>{
   renderer.cameraMode=camera;
   renderer.setEnvironmentDetail(level);
   renderer.renderDistance=['short','normal','long'][level];
   renderer.setDetailedScenery(extras);
   const track=sim.makeTrack(sim.ALL_TRACKS.find(c=>c.id===id));
   renderer.setTrack(track);
   const r=sim.createRace(sim.CARS[0],track,{night:!day,wet});
   const s=t==='tunnel'?renderer.environment.tunnels[0].start+55:track.length*t;
   Object.assign(r,{s,countdown:0,speed:32,lateral:0});
   renderer.time=2.4;
   renderer.particles.length=0;
   window.paint=()=>{
    renderer.resetCamera=true;
    renderer.render(r,'race',1/60,{day,shake:false});
    effects.draw(r,true,1/60,true,camera===3,renderer.time,renderer.cabinActive?renderer.cabin.mirrorBounds:null,level,renderer.rainExposure);
    if(renderer.weatherPass.failed)throw renderer.weatherPass.failed;
    return {gl:renderer.gl.getError(),aux:renderer.weatherPass.size,exposure:renderer.rainExposure,calls:renderer.stats.drawCalls,vertices:renderer.stats.vertices,sky:renderer.courseSkyLoaded,materials:renderer.materials?.level};
   };
   window.paint();
   if(!await renderer.materials.ready)throw Error('Missing environment materials');
   window.loaded=()=>renderer.courseSkyLoaded&&(!extras||renderer.roadEffectsLoaded);
  };
 });
 const results={};
 const weather={
  storm:['akina',.18,true,true,2,false],night:['akina',.18,false,true,2,false],
  street:['atami',.07,true,true,2,false],lamps:['atami',.07,false,true,2,false],
  start:['akina',.001,true,false,2,false],sun:['akina',.18,true,false,2,false],
  low:['akina',.18,true,true,0,false],medium:['akina',.18,true,true,1,false],
  cabin:['akina',.18,true,true,2,true,3],tunnel:['akagi','tunnel',true,true,2,false]
 };
 for(const [name,config] of Object.entries(process.argv.includes('--weather')?weather:{
  day:['akina',.18,true,false,2,false],night:['akina',.18,false,false,2,false],
  rain:['akina',.18,false,true,2,false],low:['akina',.18,true,false,0,false],medium:['akina',.18,true,false,1,false],
  autumn:['iroha',.36,true,false,2,true],coast:['manazuru',.58,true,false,2,true],
  town:['atami',.07,false,false,1,false],forest:['usui',.15,true,false,2,false],start:['akina',.001,true,false,2,false]
 })){
  await page.evaluate(c=>window.prepare(c),config);
  await page.waitForFunction(()=>window.loaded());
  const info=await page.evaluate(()=>window.paint());
  assert.equal(info.gl,0);
  assert.ok(info.vertices>0);
  assert.equal(info.materials,config[4]);
  const [,position,day,wet,detail]=config;
  assert.equal(info.exposure,position==='tunnel'?0:1);
  assert.equal(info.aux,wet?[0,0,384][detail]:day?[0,512,1024][detail]:0);
  results[name]=info;
  await page.screenshot({path:root+'/'+name+'.png'});
 }
 assert.deepEqual(errors,[]);
 await writeFile(root+'/metrics.json',JSON.stringify(results,null,2));
 console.log(results);
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));store.close();}
