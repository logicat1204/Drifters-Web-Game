import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Renderer} from '../js/renderer.js';
import {makeTrack,ALL_TRACKS} from '../js/sim.mjs';
import {createRoadIndex} from '../js/scenery.mjs';
import {TEXTURES,SCENERY_MODELS} from '../js/scenery-assets.mjs';
import {ENVIRONMENTS,environmentZone} from '../js/environment.mjs';
import {TRACKSIDE_MODELS,TRACKSIDE_TILES} from '../js/trackside-assets.mjs';
import {tracksidePacks} from '../scripts/trackside-pack.mjs';
import {wallClear} from '../js/route-landmarks.mjs';
import {readTrackLayout} from '../js/track-layout.mjs';

const routePack=new URL('../assets/routes_part1/',import.meta.url);
const landmarks=JSON.parse(readFileSync(new URL('assets.json',routePack))).assets;

function checkFinish(env,track){
 const area=env.arrival;
 if(track.closed)return assert.equal(area,null,track.id);
 assert.equal(area.index,Math.ceil(track.length/track.step),track.id);
 assert.equal(area.origin,track.points[area.index]);
 for(const prop of env.props)assert.ok(!area.contains(prop.x,prop.z,prop.radius),track.id+' finish intersects '+prop.kind);
 for(let i=0;i<area.index-4;i++){
  const {x,z}=track.points[i];
  assert.ok(!area.contains(x,z,track.width/2+1),track.id+' finish crosses another road at '+i);
 }
 for(let z=1;z<area.depth;z+=2)for(let x=-area.right+1;x<area.left;x+=2){
  const [u,y,v]=area.point(x,0,z);
  assert.ok(area.contains(u,v));
  const h=env.ground.groundAt(u,v);
  assert.ok(h===null||h<y,track.id+' terrain protrudes at '+x+','+z);
 }
}

function checkHills(env,id){
 const {segments,circleClear}=env.mountains;
 assert.ok(segments.size>0&&env.counts['crest-tree']>0,id);
 assert.equal(env.counts['retaining-wall'],segments.size);
 assert.equal(env.counts['hillside-back'],segments.size);
 assert.equal((env.counts['rock-face']||0)+env.counts.hillside,segments.size);
 for(const [i,{a,b,start,end,crownRadius}] of segments){
  assert.equal(start,!segments.has(i-1));
  assert.equal(end,!segments.has(i+1));
  if(!end)assert.equal(b,segments.get(i+1).a,id+' gap at '+i);
  if(crownRadius)assert.ok(Math.hypot(a[4][0]-a[3][0],a[4][2]-a[3][2])>crownRadius);
  for(const j of [0,6])for(let t=0;t<=1;t+=.125){
   const [x,y,z]=a[j].map((v,k)=>v+(b[j][k]-v)*t);
   const h=env.ground.groundAt(x,z);
   assert.ok(h!==null&&y<h,id+' exposed wall foundation at '+i);
  }
 }
 for(const prop of env.props){
  // A landmark bridge is checked with its oriented footprint, not its bounding circle.
  if(prop.kind==='railway-bridge'&&env.landmarks.some(spot=>spot.file==='usui/usui_megane_bridge'))continue;
  assert.ok(circleClear(prop.x,prop.z,prop.radius),id+' wall intersects '+prop.kind);
 }
}

test('the shared road atlas contains the additional props and preserves its original cells',()=>{
 const tiles=[...Object.values(TEXTURES),...Object.values(TRACKSIDE_TILES)];
 assert.deepEqual(tiles,Array.from({length:tiles.length},(_,i)=>i));
 assert.ok(tiles.length<=64);
 assert.deepEqual(Object.keys(TRACKSIDE_MODELS),Object.values(tracksidePacks).flat());
 for(const [name,{data}] of Object.entries(TRACKSIDE_MODELS)){
  assert.ok(data.length>0&&data.length%42===0&&data.every(Number.isFinite),name);
  for(let i=12;i<data.length;i+=14)for(const tile of [data[i],data[i+1]])assert.ok(tile===-1||tiles.includes(tile),name);
 }
});

test('compiled pack keeps UVs, original props, day/night materials and finite geometry',()=>{
 assert.equal(Object.keys(TEXTURES).length,35);assert.equal(Object.keys(SCENERY_MODELS).length,20);
 for(const name of ['concrete_wall','sprite_tree_autumn','sprite_tree_pine','sky_day','water'])assert.ok(Number.isInteger(TEXTURES[name]));
 for(const [name,model]of Object.entries(SCENERY_MODELS)){
  assert.equal(model.data.length%42,0,name);assert.ok(model.data.every(Number.isFinite),name);
  for(let i=0;i<model.data.length;i+=14){assert.ok(model.data[i]>=model.min[0]-.0001&&model.data[i]<=model.max[0]+.0001);assert.ok(model.data[i+12]>=-1&&model.data[i+12]<35);assert.ok(model.data[i+13]>=-1&&model.data[i+13]<35);}
 }
 const apartment=SCENERY_MODELS.building_apartment.data;assert.ok(apartment.some((v,i)=>i%14===13&&v===TEXTURES.facade_apartment_night));
});

test('terrain footprint checks reject a road through the middle, edge grazing and folded quads',()=>{
 const track={width:10.6,points:[{x:0,z:-100},{x:0,z:100}]},index=createRoadIndex(track);
 assert.equal(index.polygonClear([[-20,0,-20],[20,0,-20],[20,0,20],[-20,0,20]]),false,'enclosing the centerline must be rejected');
 assert.equal(index.polygonClear([[5,0,-10],[9,0,-10],[9,0,10],[5,0,10]]),false,'a strip grazing the driving corridor must be rejected');
 assert.equal(index.polygonClear([[8,0,-10],[12,0,-10],[12,0,10],[8,0,10]]),true);
 assert.equal(index.polygonClear([[10,0,-10],[20,0,10],[10,0,10],[20,0,-10]]),false,'folded strips must be rejected before triangulation');
});

test('all decorated maps retain safe road corridors and sector culling, including expansion roads',()=>{
 const summary={};
 for(const config of ALL_TRACKS){
  const track=makeTrack(config),index=createRoadIndex(track),renderer=Object.create(Renderer.prototype);let uploads=0;
  renderer.detailedScenery=true;
  renderer.gl={createBuffer:()=>({}),bindBuffer(){},bufferData(_target,data){assert.ok(data.every(Number.isFinite),config.id);uploads++;},deleteBuffer(){},ARRAY_BUFFER:1,STATIC_DRAW:2};renderer.setTrack(track);
  const env=renderer.environment;assert.ok(env.profile.name);assert.ok(env.props.length>800);assert.equal(uploads,2,'one world buffer and one backdrop buffer');
  checkHills(env,config.id);
  checkFinish(env,track);
  const folder={iroha:'irohazaka',enna:'ennaskyline'}[config.id]??config.id;
  const expected=landmarks.filter(asset=>asset.folder===folder&&!asset.file.endsWith('_rotor.glb')).map(asset=>asset.file);
  assert.deepEqual([...new Set(env.landmarks.filter(spot=>spot.pack===1).map(spot=>spot.file+'.glb'))],expected,config.id+' route landmarks');
  if(expected.length)assert.ok(env.landmarks.some(spot=>spot.pack===3),config.id+' newer landmark');
  if(config.id==='tsuchisaka')assert.equal(env.landmarks.filter(spot=>spot.portal).length,2);
  for(const spot of env.landmarks)if(!spot.portal){
   assert.ok(index.polygonClear(spot.footprint,.5),config.id+' landmark inside the guardrail');
   assert.ok(wallClear(spot.footprint,spot.y,spot.height,env.blockers),config.id+' landmark intersects a wall');
  }
  const sections=renderer.spectatorSpots.map(spot=>spot.section);
  assert.ok(sections.includes(0)&&sections.includes(1)&&sections.some(section=>section>=2),config.id+' spectator coverage');
  for(const spot of renderer.spectatorSpots){
   assert.ok(index.distance(spot.x,spot.z,16)>6.2,config.id+' crowd inside the guardrail');
   const y=env.ground.groundAt(spot.x,spot.z)??env.ground.heightAt(spot.x,spot.z);
   assert.ok(Math.abs(spot.y+.10-y)<1e-5,config.id+' crowd without ground support');
  }
  assert.equal(renderer.scene.chunks.reduce((n,c)=>n+c.count,6),renderer.scene.count);
  assert.ok(renderer.scene.frontChunks.some(chunk=>chunk.farLod?.count<chunk.count),config.id+' missing lighter foliage');
  for(const prop of env.props)assert.ok(index.distance(prop.x,prop.z,prop.radius+32)>track.width/2+prop.radius+1.79,config.id+' '+prop.kind);
  for(const prop of env.props)if(!['dock','railway-bridge'].includes(prop.kind)){
   const y=env.ground.groundAt(prop.x,prop.z);assert.notEqual(y,null,config.id+' unsupported '+prop.kind);assert.ok(Math.abs(prop.y-y-(prop.kind==='bench'?.5:0))<1e-5,config.id+' floating '+prop.kind);
  }
  // Independently sample accepted surfaces; height is intentionally ignored so
  // lower hairpins stay safe from upper-bank scenery as well.
  for(const {kind,vertices}of env.surfaces){const center=[0,0,0];for(const p of vertices){center[0]+=p[0]/4;center[2]+=p[2]/4;}for(const p of [...vertices,center])assert.ok(index.distance(p[0],p[2],64)>=track.width/2+.14,config.id+' '+kind);}
  for(const tunnel of env.tunnels){assert.ok(tunnel.clearance>5);for(let i=tunnel.first;i<=tunnel.last;i+=3)for(let j=0;j<track.points.length;j++){if(j>=tunnel.first-7&&j<=tunnel.last+7)continue;assert.ok(Math.hypot(track.points[i].x-track.points[j].x,track.points[i].z-track.points[j].z)>=25,config.id+' tunnel crosses another road');}}
  for(const kind of ['canopy','understorey','wire-span','race-flag','marshal']){
   assert.ok(env.counts[kind]>0,config.id+' missing '+kind);
  }
  if(['urban','village','lakeside'].includes(environmentZone(config.id,.95))){
   assert.ok(env.counts.frontage>0,config.id+' missing street façades');
  }
  summary[config.id]=env.counts;
 }
 assert.equal(Object.keys(summary).length,20);assert.ok(summary.iroha['tree-autumn']>1500);assert.ok(summary.atami.building>100);assert.equal(summary.usui['railway-bridge'],1);assert.ok(summary.ashinoko.dock>=1);assert.ok(summary.akagi['tunnel-segment']>10);
});

test('the default scene builds the original structures without preparing route extras',()=>{
 const renderer=Object.create(Renderer.prototype);
 renderer.gl={createBuffer:()=>({}),bindBuffer(){},bufferData(){},deleteBuffer(){},ARRAY_BUFFER:1,STATIC_DRAW:2};
 renderer.setTrack(makeTrack(ALL_TRACKS.find(config=>config.id==='usui')));
 checkHills(renderer.environment,'usui');
 assert.deepEqual(renderer.environment.landmarks,[]);
 assert.deepEqual(renderer.spectatorSpots,[]);
 assert.equal(renderer.environment.counts['railway-bridge'],1);
 assert.ok(renderer.environment.counts['team-tent']>0);
 assert.ok(renderer.environment.counts.canopy>100);
 assert.ok(renderer.scene.nearCount<renderer.scene.count);
});

test('saved structures keep their authored positions clear of new mountain slopes',()=>{
 const root=new URL('../assets/track-layouts/',import.meta.url);
 for(const name of readdirSync(root).filter(name=>name.endsWith('.json'))){
  const raw=JSON.parse(readFileSync(new URL(name,root)));
  const track=makeTrack(ALL_TRACKS.find(c=>c.id===raw.track));
  const renderer=Object.create(Renderer.prototype);
  renderer.detailedScenery=true;
  renderer.gl={createBuffer:()=>({}),bindBuffer(){},bufferData(){},deleteBuffer(){}};
  renderer.setTrack(track,readTrackLayout(raw,track));
  const env=renderer.environment;
  checkHills(env,track.id);
  assert.equal(env.landmarks.length,raw.objects.length);
  for(const spot of env.landmarks)assert.ok(env.mountains.polygonClear(spot.footprint),spot.file);
 }
});

test('course identities and inhabited areas follow authored regional patterns',()=>{
 assert.equal(Object.keys(ENVIRONMENTS).length,20);assert.equal(ENVIRONMENTS.iroha.tree,'autumn');assert.ok(ENVIRONMENTS.ashinoko.lake);assert.ok(ENVIRONMENTS.manazuru.coast);
 assert.equal(environmentZone('atami',.08),'urban');assert.equal(environmentZone('atami',.4),'forest');assert.equal(environmentZone('tsukuba',.5),'orchard');assert.equal(environmentZone('manazuru',.58),'coast');
});
