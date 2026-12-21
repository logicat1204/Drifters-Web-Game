import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weatherBudget,tunnelExposure,reflectionPlanes,WeatherPass} from '../js/weather-pass.mjs';
import {chunkVisible} from '../js/render-performance.mjs';
import {rainSamples} from '../js/effects.js';
import {Geometry} from '../js/renderer.js';
import {roadsideModel} from '../js/roadside-models.mjs';

test('one weather target per detail setting, none in the mirror',()=>{
 for(const [level,sun,rain] of [[0,0,0],[1,512,0],[2,1024,384]]){
  assert.equal(weatherBudget(level,true,false),sun);
  assert.equal(weatherBudget(level,false,false),0);
  for(const day of [false,true]){
   assert.equal(weatherBudget(level,day,true),rain);
   for(const wet of [true,false])assert.equal(weatherBudget(level,day,wet,true),0);
  }
 }
});
test('rain fades smoothly and symmetrically at both tunnel portals',()=>{
 const tunnels=[{start:30,end:65},{start:110,end:160}];
 for(const s of [0,30,65,83,160,195])assert.equal(tunnelExposure(tunnels,s),1);
 for(const s of [39,55,134])assert.equal(tunnelExposure(tunnels,s),0);
 for(const s of [34.5,60.5,114.5])assert.equal(tunnelExposure(tunnels,s),.5);
});
test('reflected frustum tracks the road grade',()=>{
 const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],origin=[0,3,0];
 for(const grade of [-.2,0,.2]){
  const planes=reflectionPlanes(I,I,origin,grade,grade);
  for(const x of [-.9,.9])for(const y of [4.9,5.8,6,7.1,8]){
   const p=[x,y,.2];
   assert.equal(chunkVisible({min:p,max:p},planes,origin,20),Math.abs(6+2*(x+.2)*grade-y)<=1);
  }
 }
});
test('sun cache follows the car, mirror keeps the target, tunnel skips reflection work',()=>{
 const w=new WeatherPass(null),renderer={environmentDetail:2,scene:{},atlasLoaded:true,rainExposure:1};
 let draws=0;
 w.resize=size=>{w.size=size;w.texture={};w.scene=null;};
 w.draw=()=>draws++;
 w.bind=(_,level,mode)=>{w.mode=mode;};
 const frame=(x,wet=false,mirror=false)=>w.update(renderer,null,null,{x,y:3,z:0,heading:0},0,true,wet,mirror,true);
 frame(0);frame(5);assert.equal(draws,1);
 frame(12);assert.equal(draws,2);
 frame(12,true);frame(13,true);assert.equal(draws,4);
 frame(13,true,true);assert.equal(w.mode,0);assert.equal(w.size,384);
 renderer.rainExposure=0;
 frame(18,true);assert.equal(draws,4);assert.equal(w.mode,0);
 renderer.rainExposure=1;
 frame(19,true);assert.equal(draws,5);assert.equal(w.mode,2);
});
test('drops remain stable when the density changes',()=>{
 const samples=rainSamples(720);
 assert.deepEqual(samples.slice(0,55),rainSamples(55));
 assert.ok(samples.every(s=>Object.values(s).every(v=>v>=0&&v<1)));
});
test('roadside upgrades reuse finite triangle buffers and retain placement metadata',()=>{
 const base={data:[],radius:3};
 for(const name of ['streetlight','race_start_gate','race_finish_gate','house_japanese_a','house_japanese_b',
  'konbini','ramen_shop','building_shop',...['red','blue','silver','white'].map(c=>'car_parked_'+c)]){
  const model=roadsideModel(name,base,Geometry);
  assert.equal(model.radius,3);
  assert.ok(model.data.length>0&&model.data.length%42===0&&model.data.every(Number.isFinite),name);
  assert.ok(model.data.length/14<1600,name);
  assert.equal(roadsideModel(name,base,Geometry),model);
 }
 assert.equal(roadsideModel('unrelated',base,Geometry),base);
 assert.equal(base.data.length,0);
});
