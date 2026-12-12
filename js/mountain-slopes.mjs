import {overlaps} from './route-landmarks.mjs';
import {pointInTerrainPolygon,terrainEdgeDistance} from './terrain-patches.mjs';

// Reserve whole hills in plan view, even beside a different turn of the same road.
const CELL=32,FOOT=7.7;
function spatialIndex(){
 const cells=new Map();
 function visit(x0,z0,x1,z1,fn){
  for(let x=Math.floor(x0/CELL);x<=Math.floor(x1/CELL);x++)
   for(let z=Math.floor(z0/CELL);z<=Math.floor(z1/CELL);z++)
    if(fn(x+','+z))return true;
  return false;
 }
 function add(item){
  const {min,max}=item;
  visit(min[0],min[2],max[0],max[2],key=>{
   if(!cells.has(key))cells.set(key,[]);
   cells.get(key).push(item);
  });
 }
 function intersects(x0,z0,x1,z1,test){
  return visit(x0,z0,x1,z1,key=>cells.get(key)?.some(o=>
   x1>=o.min[0]&&x0<=o.max[0]&&z1>=o.min[2]&&z0<=o.max[2]&&test(o)));
 }
 function circleClear(x,z,r){
  const radius=r+.28;
  return !intersects(x-radius,z-radius,x+radius,z+radius,({outline})=>
   pointInTerrainPolygon(outline,x,z)||terrainEdgeDistance(outline,x,z)<=radius);
 }
 function polygonClear(vertices,skip=-1){
  const xs=vertices.map(v=>v[0]),zs=vertices.map(v=>v[2]);
  return !intersects(Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs),
   o=>o.index!==skip&&overlaps(vertices,o.vertices));
 }
 return {add,circleClear,polygonClear};
}

function bounds(index,vertices,points=vertices){
 const extent=fn=>[0,1,2].map(k=>fn(...points.map(v=>v[k])));
 return {index,vertices,min:extent(Math.min),max:extent(Math.max),outline:vertices.map(([x,,z])=>[x,z])};
}

export function planMountainSlopes(track,ground,roadIndex,side,tunnels,authored,zoneAt){
 const count=track.renderSegments??track.points.length-1;
 const index=spatialIndex(),reserved=spatialIndex(),widths=new Float32Array(count);
 const blockers=[],segments=new Map();
 const at=(p,d)=>[p.x+side*Math.cos(p.heading)*d,p.y,p.z-side*Math.sin(p.heading)*d];
 // A saved placement takes priority over procedural earthworks.
 for(const spot of authored)reserved.add(bounds(-2,spot.footprint));
 for(let i=0;i<count;i++){
  const a=track.points[i],b=track.points[i+1];
  if(a.s<96||a.s>track.length-84||Math.floor(a.s/140)%5===4)continue;
  if(['urban','village','lakeside'].includes(zoneAt(track.id,a.s/track.length)))continue;
  if(tunnels.some(t=>i>=t.first-2&&i<=t.last+2))continue;
  for(const depth of [24,18,13.5]){
   const footprint=[at(a,FOOT),at(b,FOOT),at(b,depth),at(a,depth)];
   if(!roadIndex.polygonClear(footprint,1.8)||!reserved.polygonClear(footprint,i-1))continue;
   widths[i]=depth;
   reserved.add(bounds(i,footprint));
   break;
  }
 }
 // Freeze shared widths before rejecting any unsupported section. Recomputing
 // them after a rejection would move a neighbouring edge off the sampled line.
 const depths=new Float32Array(count+1),foundations=new Float64Array(count+1).fill(Infinity);
 for(let i=0;i<=count;i++)depths[i]=Math.min(widths[i-1]||Infinity,widths[i]||Infinity);
 if(ground)for(let i=0;i<count;i++)if(widths[i]){
  const a=track.points[i],b=track.points[i+1];
  let low=Infinity;
  for(const outer of [false,true]){
   const p=at(a,outer?depths[i]:FOOT),q=at(b,outer?depths[i+1]:FOOT);
   const steps=Math.max(8,8*Math.ceil(Math.hypot(q[0]-p[0],q[2]-p[2])/8));
   for(let j=0;j<=steps;j++){
    const t=j/steps,h=ground.groundAt(p[0]+t*(q[0]-p[0]),p[2]+t*(q[2]-p[2]));
    if(h===null){widths[i]=0;break;}
    low=Math.min(low,h);
   }
   if(!widths[i])break;
  }
  if(!widths[i])continue;
  foundations[i]=Math.min(foundations[i],low);
  foundations[i+1]=Math.min(foundations[i+1],low);
 }
 // Adjacent segments share the very same cross section. A short ramp at either
 // end replaces a full-height cut, including at a tunnel or a tight switchback.
 const sections=new Map();
 function section(i){
  if(sections.has(i))return sections.get(i);
  const p=track.points[i],s=p.s;
  const depth=depths[i];
  const elevation=v=>ground?.groundAt(v[0],v[2])??ground?.heightAt(v[0],v[2])??p.y;
  const toe=at(p,FOOT),back=at(p,depth);
  toe[1]=elevation(toe)-.32;
  back[1]=elevation(back)-.55;
  let ramp=0;
  while(ramp<4&&widths[i-1-ramp]&&widths[i+ramp])ramp++;
  const blend=ramp/4;
  const high=at(p,10.25),lip=at(p,10.8);
  high[1]=lip[1]=toe[1]+.65+blend*(3.8+.65*Math.sin(s/83));
  const ridge=at(p,10.8+(depth-10.8)*(.43+.07*Math.sin(s/28)));
  const relief=Math.min(1,(depth-10.8)/10);
  ridge[1]=Math.max(high[1],elevation(ridge),back[1])+.2+
   blend*relief*(6.7+2.6*Math.sin(s/57)+1.5*Math.sin(s/17)+.5*Math.sin(s/5));
  const bottom=Math.min(toe[1],back[1],p.y,foundations[i])-2;
  const row=[[toe[0],bottom,toe[2]],toe,high,lip,ridge,back,[back[0],bottom,back[2]]];
  sections.set(i,row);
  return row;
 }
 for(let i=0;i<count;i++)if(widths[i]){
  const a=section(i),b=section(i+1);
  const footprint=[a[1],b[1],b[5],a[5]];
  const obstacle=bounds(i,footprint,[...a,...b]);
  blockers.push(obstacle);
  index.add(obstacle);
  const segment={a,b,start:!widths[i-1],end:!widths[i+1]};
  // A tree rooted at the crest must fit entirely between the wall's lip and
  // the downhill edge, even where two consecutive cross sections turn sharply.
  const previous=segments.get(i-1);
  if(previous&&widths[i-1]>=18&&widths[i]>=18){
   const [x,,z]=a[4];
   const crown=[previous.a[3],a[3],b[3],b[5],a[5],previous.a[5]].map(v=>[v[0],v[2]]);
   const clearance=terrainEdgeDistance(crown,x,z)-.4;
   if(clearance>1.6&&pointInTerrainPolygon(crown,x,z))segment.crownRadius=clearance;
  }
  segments.set(i,segment);
 }
 return {segments,blockers,circleClear:index.circleClear,polygonClear:index.polygonClear};
}

export function drawMountainSlope(g,patch,segment,s,t){
 const {a,b,start,end}=segment;
 const band=j=>[a[j],b[j],b[j+1],a[j+1]];
 const uv=(w,h)=>[[s/w,0],[t/w,0],[t/w,h],[s/w,h]];
 const finish=['concrete_wall','wall_mossy','concrete_wall','slope_lattice'][Math.floor(s/112)%4];
 const rocky=Math.floor(s/180)%4===2;
 // Both skirts extend below the ground mesh, including between terrain samples.
 g.quad(...band(0),'#554f41');
 patch('retaining-wall',band(1),finish,uv(4,1.5),undefined,true);
 g.quad(...band(2),'#81877b');
 patch(rocky?'rock-face':'hillside',band(3),rocky?'rock_cliff':'grass',uv(7,1.5),
  rocky?[.87,.92,.84,0]:[.83,.9,.76,0],true);
 patch('hillside-back',band(4),'grass',uv(8,1.4),[.79,.86,.71,0],true);
 g.quad(...band(5),'#4c503c');
 function close(row){
  const base=row[0].map((n,k)=>(n+row[6][k])*.5);
  for(let j=0;j<6;j++)g.triangle(base,row[j],row[j+1],j===1?'#797969':'#485934');
 }
 if(start)close(a);
 if(end)close(b);
}
