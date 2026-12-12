// A shared world-space ground surface, rather than independent suspended ribbons.
import {pointInTerrainPolygon,polygonBounds,terrainEdgeDistance} from './terrain-patches.mjs';

const CELL=16,BUCKET=64,RADIUS=128;
const REPAIR_STEP=1,ROAD_MARGIN=.18;
export function createTerrainField(track,roadIndex,{fills=[],arrival=null}={}){
 const count=track.renderSegments??Math.min(track.points.length-1,Math.ceil(track.length/track.step)),buckets=new Map(),tiles=new Map();
 const floor=Math.min(...track.points.map(p=>p.y))-35;
 for(let i=0;i<count;i++){
  const p=track.points[i],key=Math.floor(p.x/BUCKET)+','+Math.floor(p.z/BUCKET);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(i);
  if(i%Math.max(1,Math.round(16/track.step)))continue;
  for(let x=Math.floor((p.x-RADIUS)/96);x<=Math.floor((p.x+RADIUS)/96);x++)for(let z=Math.floor((p.z-RADIUS)/96);z<=Math.floor((p.z+RADIUS)/96);z++)tiles.set(x+','+z,[x,z]);
 }
 const query=(x,z)=>{
  const candidates=[];
  for(let gx=Math.floor(x/BUCKET)-3;gx<=Math.floor(x/BUCKET)+3;gx++)for(let gz=Math.floor(z/BUCKET)-3;gz<=Math.floor(z/BUCKET)+3;gz++)for(const i of buckets.get(gx+','+gz)||[]){
   const a=track.points[i],b=track.points[i+1],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1))),px=a.x+t*dx,pz=a.z+t*dz,d=Math.hypot(x-px,z-pz);if(candidates.length<12||d<candidates.at(-1).d){let at=candidates.findIndex(p=>p.d>d);if(at<0)at=candidates.length;candidates.splice(at,0,{d,y:a.y+(b.y-a.y)*t});if(candidates.length>12)candidates.pop();}
  }
  if(!candidates.length)return {y:floor,d:Infinity};
  const nearest=candidates[0];let sum=0,weight=0;
  for(const p of candidates.slice(0,12)){const w=1/(p.d*p.d+16)**2;sum+=p.y*w;weight+=w;}
  const distance=nearest.d,blend=Math.max(0,Math.min(1,(distance-72)/(RADIUS-72))),smooth=blend*blend*(3-2*blend);
  let y=(sum/weight-Math.min(8,distance*.12))*(1-smooth)+floor*smooth;
  // Grade the grid up to the apron, including all four corners of edge cells.
  // The next ring of triangles slopes back into the natural terrain.
  if(arrival?.contains(x,z,CELL*Math.SQRT2))y=arrival.origin.y-.22;
  return {y,d:distance};
 };
 const nodes=new Map(),node=(x,z)=>{const key=x+','+z;if(!nodes.has(key))nodes.set(key,query(x*CELL,z*CELL));return nodes.get(key);};
 const heightAt=(x,z)=>{
  const gx=Math.floor(x/CELL),gz=Math.floor(z/CELL),u=x/CELL-gx,v=z/CELL-gz,a=node(gx,gz).y,b=node(gx+1,gz).y,c=node(gx+1,gz+1).y,d=node(gx,gz+1).y;
  return v<=u?a+(b-a)*u+(c-b)*v:a+(c-d)*u+(d-a)*v;
 };
 const waterHeight=['atami','tsubaki','odawara','manazuru','ashinoko'].includes(track.id)?floor+23:null;
 const surfaces=[],support=new Map();
 function register(vertices,kind){const face={kind,vertices};surfaces.push(face);for(let x=Math.floor(Math.min(...vertices.map(p=>p[0]))/CELL);x<=Math.floor(Math.max(...vertices.map(p=>p[0]))/CELL);x++)for(let z=Math.floor(Math.min(...vertices.map(p=>p[2]))/CELL);z<=Math.floor(Math.max(...vertices.map(p=>p[2]))/CELL);z++){const key=x+','+z;if(!support.has(key))support.set(key,[]);support.get(key).push(face);}}
 function triangleHeight(a,b,c,x,z){
   const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(den)<1e-8)return null;
   const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den,w=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den,t=1-u-w;
   return Math.min(u,w,t)>=-1e-6?a[1]*u+b[1]*w+c[1]*t:null;
 }
 function groundAt(x,z,includeRepairs=true){
  const faces=support.get(Math.floor(x/CELL)+','+Math.floor(z/CELL));
  if(!faces)return null;
  for(const {vertices:[a,b,c,d],kind} of faces){
   if(!includeRepairs&&(kind==='ground-repair'||kind==='ground-fill'))continue;
   const height=triangleHeight(a,b,c,x,z)??triangleHeight(a,c,d,x,z);
   if(height!==null)return height;
  }
  return null;
 }
 const repairCounts={automatic:0,manual:0};
 function build(g,beginTile,texture){
 let id=0;
 const removed=new Map(),tint=[.76,.83,.71,0];
 const paint=(vertices,kind)=>{
  g.surface(...vertices,texture,vertices.map(p=>[p[0]/8,p[2]/8]),tint);
  register(vertices,kind);
 };
 for(const [tx,tz]of tiles.values()){
  const tileId=id++,tileY=heightAt(tx*96,tz*96);
  beginTile(tileId,tileY);
  const rejected=[];
  for(let x=tx*6;x<(tx+1)*6;x++)for(let z=tz*6;z<(tz+1)*6;z++){
   const a=node(x,z),b=node(x+1,z),c=node(x+1,z+1),d=node(x,z+1);if(Math.min(a.d,b.d,c.d,d.d)>RADIUS+24)continue;
   const vertices=[[x*CELL,a.y,z*CELL],[x*CELL,d.y,(z+1)*CELL],[(x+1)*CELL,c.y,(z+1)*CELL],[(x+1)*CELL,b.y,z*CELL]];
   if(!roadIndex.polygonClear(vertices)){rejected.push([x*CELL,z*CELL]);continue;}
   // Match heightAt's diagonal (southwest to northeast).
   paint(vertices,'ground-field');
  }
  if(rejected.length)removed.set([tileId,tileY],rejected);
 }
 // Exact roadside collar seals grid cells removed to protect the driving corridor.
 for(let i=0;i<count;i++){
  const a=track.points[i],b=track.points[i+1];if(i%Math.max(1,Math.round(96/track.step))===0)beginTile(id++,a.y);
  const point=(p,l)=>{const x=p.x+Math.cos(p.heading)*l,z=p.z-Math.sin(p.heading)*l;return [x,Math.abs(l)<6.21?p.y-.04:heightAt(x,z),z];};
  for(const side of [-1,1])for(const [lo,hi]of [[5.55,6.2],[6.2,12],[12,28]]){
   const calm=p=>Math.abs(p.curve||0)<.02;
   if(lo>6&&i%2===1&&calm(a)&&calm(track.points[i-1]))continue;
   const end=lo>6&&i%2===0&&calm(a)&&calm(b)?track.points[Math.min(count,i+2)]:b;
   let v=[point(a,side*lo),point(end,side*lo),point(end,side*hi),point(a,side*hi)];if(!roadIndex.polygonClear(v,.12))continue;if(side<0)v=[v[0],v[3],v[2],v[1]];
   paint(v,'ground-collar');
  }
 }
 // Revisit the coarse cells rejected by the road test. Split only along the
 // road or an existing surface, keeping the surrounding 16 m grid intact.
 function repair(x,z,size,fill){
  const half=size/2,cx=x+half,cz=z+half,halfDiagonal=half*Math.SQRT2;
  const centerRoad=roadIndex.distance(cx,cz,Math.max(16,size*1.2));
  if(centerRoad+halfDiagonal<track.width/2+ROAD_MARGIN)return;
  const inside=fill&&pointInTerrainPolygon(fill.points,cx,cz);
  const edge=fill?terrainEdgeDistance(fill.points,cx,cz):Infinity;
  if(fill&&!inside&&edge>halfDiagonal)return;
  const leaf=size<=REPAIR_STEP/(fill?2:1);
  const coveredCenter=groundAt(cx,cz)!==null;
  if(leaf&&coveredCenter)return;
  let allCovered=coveredCenter,noneCovered=!coveredCenter;
  if(!leaf){
   const inset=size*.04,offsets=[inset,half,size-inset];
   samples:for(const u of offsets)for(const v of offsets){
    if(u===half&&v===half)continue;
    if(groundAt(x+u,z+v)===null)allCovered=false;
    else noneCovered=false;
    if(!allCovered&&!noneCovered)break samples;
   }
  }
  if(allCovered)return;
  const fullZone=!fill||inside&&edge>=halfDiagonal;
  if(noneCovered&&fullZone||leaf&&(!fill||inside)){
   const plane=[[x,0,z],[x,0,z+size],[x+size,0,z+size],[x+size,0,z]];
   if(centerRoad-halfDiagonal>=track.width/2+ROAD_MARGIN||roadIndex.polygonClear(plane,ROAD_MARGIN)){
    const vertices=plane.map(([a,,b])=>{
     const factor=fill?.lift&&pointInTerrainPolygon(fill.points,a,b)?Math.min(1,terrainEdgeDistance(fill.points,a,b)/8):0;
     return [a,heightAt(a,b)-.045+(fill?.lift??0)*factor,b];
    });
    paint(vertices,fill?'ground-fill':'ground-repair');
    repairCounts[fill?'manual':'automatic']++;
    return;
   }
  }
  if(leaf)return;
  repair(x,z,half,fill);repair(x+half,z,half,fill);repair(x,z+half,half,fill);repair(x+half,z+half,half,fill);
 }
 // Authored fills take precedence over procedural repairs in their footprint.
 for(const fill of fills){
  const [x0,z0,x1,z1]=polygonBounds(fill.points);
  beginTile(id++,heightAt((x0+x1)/2,(z0+z1)/2));
  for(let x=Math.floor(x0/CELL)*CELL;x<x1;x+=CELL)for(let z=Math.floor(z0/CELL)*CELL;z<z1;z+=CELL)repair(x,z,CELL,fill);
 }
 for(const [[tileId,tileY],cells] of removed){
  beginTile(tileId,tileY);
  for(const [x,z] of cells)repair(x,z,CELL);
 }
 }
 return {heightAt,groundAt,surfaces,register,build,waterHeight,repairCounts};
}
