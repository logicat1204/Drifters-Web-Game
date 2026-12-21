import {TRACKSIDE_TILES as T} from './trackside-assets.mjs';
import {TEXTURES} from './scenery-assets.mjs';

const sides=[-1,1],pi=Math.PI;
const parking=['car_parked_silver','car_parked_blue','car_parked_white','car_parked_red'];
const shopfronts=['house_japanese_b','ramen_shop','house_japanese_a','house_japanese_b','konbini','house_japanese_a'];

// Sampled by distance, independently of the main tree generator and graphics preset.
export function createTrackside(track,g,{profile,stamp,emit,point,place,inc,lights,roadIndex,mountains}){
 const hill=profile.uphill;
 const origin=track.seed;
 const hash=i=>((Math.imul(i^origin,2654435761)>>>0)/4294967296);
 let pole=null;
 function powerLine(a,side,urban){
  const l=side*(urban?10:11),p=point(a,l);
  if(!stamp('utility_pole',p,a.heading,[1,1,.32],'utility-pole'))return;
  const last=pole;
  pole={...a,l,y:p[1],s:a.s};
  if(!last||last.l!==l||a.s-last.s>74||Math.cos(last.heading-a.heading)<.73)return;
  // Split each span at the low point. Reject chords crossing neighbouring hairpins.
  const sag=(p[1]+last.y)/2+7.45;
  const corridor=[point(last,l-1.2),point(a,l-1.2),point(a,l+1.2),point(last,l+1.2)];
  if(!roadIndex.polygonClear(corridor)||!mountains.polygonClear(corridor))return;
  for(const dx of [-1,0,1]){
   const u=point(last,l+dx,8.1),v=point(pole,l+dx,8.1);
   const m=[(u[0]+v[0])/2,sag,(u[2]+v[2])/2];
   for(const [b,c] of [[u,m],[m,v]])g.quad(b,c,[c[0],c[1]+.047,c[2]],[b[0],b[1]+.047,b[2]],'#222931');
  }
  inc('wire-span');
 }
 function festival(a,i,finish){
  const side=i%2?hill:-hill,at=(d)=>point(a,d*side),face=a.heading-side*pi/2;
  if(i%4===0){
   stamp('event_tent',at(13),face,1.22,'team-tent');
   stamp('person_marshal',at(8.4),face,1,'marshal');
   stamp('toolbox_small',at(-8.3),face+pi,1.3);
   stamp('oil_barrel',at(17.6),face,.95);
   stamp('flag_pole_checkered',at(-11.7),a.heading+pi,1.3,'race-flag');
  }else if(i%4===1){
   stamp(parking[(i+origin)%4],at(14),a.heading+.18,1,'parked-car');
   stamp(finish?'person_cheer':'person_flag',at(8.8),face,1,'spectator');
   stamp('barrier_fence_banner',at(-9.3),face+pi,1.15,'event-banner');
  }else if(i%4===2){
   stamp('person_photo',at(8.3),face,1,'spectator');
   stamp('person_cheer',at(-8.4),face+pi,1,'spectator');
   stamp('traffic_cone',at(10),a.heading,1);
   stamp('tire_stack',at(12.2),a.heading,.85);
  }else{
   stamp('flag_pole_checkered',at(9.9),a.heading+pi,1.15,'race-flag');
   stamp('person_marshal',at(-8.3),face+pi,1,'marshal');
  }
 }
 function street(a,i,city){
  // Stagger façades on opposing sides, leaving gaps for parking and bus stops.
  const side=i%2?1:-1,h=a.heading-side*pi/2;
  const n=(Math.floor(i/2)+origin+(side>0?2:0))%shopfronts.length;
  const kind=shopfronts[n],scale=kind==='konbini'?.74:.86;
  const p=point(a,side*(kind==='konbini'?17:14.4+hash(i)*1.4));
  if((!city||i%3!==0)&&stamp(kind,p,h,scale,'frontage')){
   // Attached details use the exact local axes and scale of their parent shop.
   const local=(x,y,z)=>[p[0]+scale*(x*Math.cos(h)+z*Math.sin(h)),p[1]+scale*y,p[2]+scale*(z*Math.cos(h)-x*Math.sin(h))];
   if(kind==='ramen_shop'){
    emit('chochin_string_6',local(0,3.5,3.72),h,.52);
    emit('neon_sign_ramen',local(0,4,3.76),h,1.42);
   }else if(city&&kind==='house_japanese_b')emit('neon_sign_hotel',local(-.55,4.1,2.85),h,1.7);
   // Skirt foundations cover the downhill edge on sloping plots.
   const w=kind==='konbini'?6:kind==='ramen_shop'?3.5:4.5,d=kind==='ramen_shop'?3:kind==='konbini'?4.5:3.5;
   const corners=[[-w,-d],[-w,d],[w,d],[w,-d]];
   for(let j=0;j<4;j++){
    const [x,z]=corners[j],[xx,zz]=corners[(j+1)%4];
    g.quad(local(x,0,z),local(xx,0,zz),local(xx,-2,zz),local(x,-2,z),'#53595a');
   }
   if(kind==='konbini'||kind==='ramen_shop'){
    const lens=local(0,2.7,kind==='konbini'?4.85:3.37);
    lights.push({x:lens[0],y:lens[1]-5.8,z:lens[2],power:.54,s:a.s});
   }
  }else if(i%6===0||i%9===3)stamp(parking[(i+origin)%4],point(a,side*11.5),a.heading,1,'parked-car');
  const item=['mailbox_japan','bus_stop_sign','vending_machine_lit','fire_hydrant'][i%4];
  if(i%3!==1){
   const stop=point(a,-side*8.3);
   if(stamp(item,stop,h+pi,1.08,'street-furniture')&&item==='bus_stop_sign'){
    const shelter=point(a,-side*11.1);
    if(place('bus-shelter',shelter,2.25,true)){
     const v=(x,y,z)=>[shelter[0]+x*Math.cos(h)+z*Math.sin(h),shelter[1]+y,shelter[2]-x*Math.sin(h)+z*Math.cos(h)];
     g.quad(v(-2,2.6,-1),v(2,2.6,-1),v(2,2.4,1),v(-2,2.4,1),'#385363');
     g.quad(v(-2,2.6,-1),v(2,2.6,-1),v(2,2.43,-1),v(-2,2.43,-1),'#51b8b1');
     for(const x of [-1.8,1.8])g.box(...v(x,1.14,.65),.12,2.65,.12,'#526467');
     g.quad(v(-1.8,.2,.65),v(1.8,.2,.65),v(1.8,2.1,.65),v(-1.8,2.1,.65),'#80969c');
     g.quad(v(-1.6,.5,.65),v(1.6,.5,.65),v(1.6,.5,-.1),v(-1.6,.5,-.1),'#996437');
    }
   }
  }
  if(i%26===7)stamp('street_sign_blue',point(a,-side*9),a.heading+(track.reverseScenery?0:pi),1);
 }
 function verge(a,i,zone){
  const water=zone==='coast'||zone==='lakeside',town=zone==='urban'||zone==='village'||zone==='lakeside';
  if(a.s>track.length)return;
  const festivalArea=a.s<88||a.s>track.length-72;
  if(festivalArea)festival(a,i,track.reverseScenery?a.s<track.length/2:a.s>track.length/2);
  if(i%(town?4:7)===1)powerLine(a,-hill,town);
  if(town&&!festivalArea&&(zone!=='lakeside'||i%2===1||i%8===2))street(a,i,zone==='urban');
  if(!town&&!festivalArea){
   if(i%61===14)stamp('power_pylon',point(a,hill*38),a.heading,1.6,'pylon');
   if(i%42===11)stamp('roadside_shrine',point(a,-hill*10),a.heading+hill*pi/2,1.3);
   const facing=a.heading+(track.reverseScenery?0:pi);
   if(i%27===17)stamp(i%2?'sign_slippery':'sign_falling_rocks',point(a,-hill*8.2),facing,1.15,'warning');
   if(i%9===5&&Math.abs(a.curve)>.006)stamp('curve_mirror',point(a,-Math.sign(a.curve)*8.2),facing,1);
   if(i%22===7)stamp('boulder_c',point(a,hill*15),a.heading,1.45,'outcrop');
   if(zone==='orchard'||water){
    if(i%13===5)stamp('storage_shed',point(a,hill*19),a.heading-hill*pi/2,1.2);
    if(i%5<3)stamp('wooden_fence',point(a,-hill*10.5),a.heading+pi/2,1.32);
   }
  }
 }
 // Crossed foliage cards with different scales, grouped by grove instead of white noise.
 function grove(a,i,zone){
  if(a.s<88||a.s>track.length-72)return;
  const town=zone==='urban'||zone==='village'||zone==='lakeside',water=zone==='coast'||zone==='lakeside';
  const autumn=profile.tree==='autumn',group=Math.floor(i/11)+origin;
  for(const side of sides){
   const r=hash(i*17+side*31),opening=water&&side===-hill;
   if(!town&&!opening){
    const height=10+8*r,dist=side===hill?16:13;
    const tile=autumn?(group%3?T.sprite_maple_red:T.sprite_ginkgo):
     group%7===0?T.sprite_bamboo:group%9===2?T.sprite_sakura:TEXTURES['sprite_tree_'+profile.tree];
    const d=dist+hash(i*11+side)*4,p=point(a,side*d);
    const width=height*(tile===T.sprite_bamboo?.7:.68);
    const canopy=mountains.circleClear(p[0],p[2],width/2)?p:point(a,side*(31+5*r));
    if(place('canopy',canopy,width/2)){
     card(canopy,a.heading+.24,height,width,tile,[.95,.99,.9,0]);
     card(canopy,a.heading+1.81,height,width,tile,[.83,.93,.84,0]);
    }
   }
   if(town&&i%3!==0)continue;
   const p=point(a,side*(9+r*.7));
   if(!place('understorey',p,1.85))continue;
   const flower=(town||group%5===1||track.id==='tsubaki'&&i%3===0)&&r>.32;
   const tile=flower?T.sprite_hydrangea:opening||autumn?T.sprite_susuki:T.sprite_fern;
   const h=opening?.9+r*.6:1.15+r*1.28;
   card(p,a.heading+side*.4,h,2.85,tile,[.81,.88,.82,0]);
   card(p,a.heading+pi/2,h*.84,3.65,tile,[.74,.8,.72,0]);
  }
 }
 function card(p,heading,h,w,tile,tint){
  const x=Math.cos(heading)*w/2,z=-Math.sin(heading)*w/2,y=p[1]-.1;
  g.surface([p[0]-x,y,p[2]-z],[p[0]+x,y,p[2]+z],[p[0]+x,y+h,p[2]+z],[p[0]-x,y+h,p[2]-z],tile,undefined,tint);
 }
 return {verge,grove};
}

// Road-attached geometry uses the same bank and longitudinal samples as the asphalt.
export function dressRoad(track,g,env,point,strip,a,b,i,zone,inside){
 const city=zone==='urban'||zone==='village'||zone==='lakeside';
 const coastal=zone==='coast'||zone==='lakeside';
 const bend=Math.abs(a.curve)>.008,outer=-Math.sign(a.curve);
 const finish=track.renderSegments??Math.ceil(track.length/track.step);
 const event=a.s<82||a.s>track.length-80;
 const rhythm=Math.round(8/track.step);
 const accent=coastal?[.13,.73,.71,.1]:env.profile.tree==='autumn'?[.94,.38,.09,.08]:[.85,.17,.12,.08];
 const band=(l,h,y,w,color)=>g.quad(point(a,l,h),point(b,l,h),point(b,y,w),point(a,y,w),color);
 const faced=(l,h,y,w,tile,low=0,high=1,tint)=>{
  const s=a.s/4,t=b.s/4;
  g.surface(point(a,l,h),point(b,l,h),point(b,y,w),point(a,y,w),tile,[[s,low],[t,low],[t,high],[s,high]],tint);
 };
 if(!track.closed&&i===0){
  const back={...a,x:a.x-24*Math.sin(a.heading),z:a.z-24*Math.cos(a.heading)};
  strip(back,a,-13,13,0,'#454850');
  for(const side of sides)strip(back,a,side*4.78,side*4.9,.02,'#d0d2bb');
 }
 const startIndex=Math.round((track.roundTripScenery?12:36)/track.step);
 if(i===startIndex||!track.roundTripScenery&&i===finish-1){
  const start=i===startIndex;
  env.emit(start?'race_start_gate':'race_finish_gate',point(a,0,-.32),a.heading+pi,[1.29,1.15,1]);
  const panel=(x,y)=>[a.x+x*Math.cos(a.heading)-.38*Math.sin(a.heading),a.y+y,a.z-x*Math.sin(a.heading)-.38*Math.cos(a.heading)];
  const y=start?5.68:5.8,h=start?1.79:1.34,w=start?6.18:4.4;
  g.surface(panel(w,y),panel(-w,y),panel(-w,y+h),panel(w,y+h),T.race_logo,undefined,[1,1,1,.42]);
  for(const side of sides){
   const p=point(a,side*6.6,-.48);
   g.box(...p,.84,1.55,.78,'#414853');
  }
 }
 if(a.s>track.length)return;
 // Keep the light source under its actual luminaire, including on banked roads.
 if(!inside&&(city||event)&&i%(rhythm*4)===rhythm*2){
  const side=i%(rhythm*8)===rhythm*2?1:-1;
  const base=point(a,side*6.14,-.17),lens=point(a,side*4.18);
  env.emit('streetlight',base,a.heading+(side>0?pi:0),[1.17,.93,1]);
  env.lights.push({x:lens[0],y:base[1]+.5,z:lens[2],power:.94,s:a.s});
 }
 if(inside){
  for(const side of sides){
   band(side*5.72,-.1,side*5.9,.68,'#717b84');
   band(side*5.9,.68,side*7.1,.68,'#a3a49e');
   band(side*5.78,.36,side*5.81,.48,[.99,.62,.21,.35]);
  }
  return;
 }
 for(const side of sides){
  const wall=event||city||coastal||bend&&side===outer;
  if(wall){
   faced(side*5.58,-.08,side*5.67,1.02,TEXTURES.concrete_wall,0,.58,[1.2,1.23,1.25,0]);
   band(side*5.67,1.02,side*5.98,1.02,'#e2e1d5');
   const stripe=event&&i%2?[.95,.96,.89,.08]:accent;
   faced(side*5.585,.37,side*5.605,.65,TEXTURES.concrete_wall,.22,.39,
    [stripe[0]*1.45,stripe[1]*1.45,stripe[2]*1.45,stripe[3]]);
   if(city)strip(a,b,side*5.62,side*7.6,-.07,'#8b8a80');
   if(event&&i%3===0){
    const pa=point(a,side*5.55,.15),pb=point(b,side*5.55,.15);
    const top=p=>[p[0],p[1]+.8,p[2]];
    const [u,v]=side>0?[pa,pb]:[pb,pa];
    g.surface(u,v,top(v),top(u),T.race_logo,undefined,[1,1,1,.25]);
   }
  }else{
   faced(side*5.67,.58,side*5.62,.81,TEXTURES.guardrail_metal,0,.65);
   faced(side*5.62,.81,side*5.69,.93,TEXTURES.guardrail_metal,.65,1);
   band(side*5.69,.93,side*5.83,.93,'#e0dfd6');
  }
  if(i%rhythm===0){
   const p=point(a,side*5.78,.39);
   if(!wall){
    const c=Math.cos(a.heading)*.095,s=Math.sin(a.heading)*.095;
    g.quad([p[0]-c,p[1]-.46,p[2]+s],[p[0]+c,p[1]-.46,p[2]-s],[p[0]+c,p[1]+.43,p[2]-s],[p[0]-c,p[1]+.43,p[2]+s],'#717d79');
   }
   if(i%(rhythm*2)===0){
    const q=point(a,side*5.68,wall?1.08:.96);
    g.box(...q,.13,.13,.15,side<0?[1,.32,.09,.51]:[1,.9,.55,.56]);
   }
   if(bend&&side===outer&&i%(rhythm*2)===0){
    const lateral=side*6.25;
    const p=point(a,lateral,1.07);
    g.box(...p,.08,1.04,.08,'#677176');
    const c=(dx,y)=>point(a,lateral+dx*side,y);
    g.surface(c(.72,1.59),c(-.72,1.59),c(-.72,2.43),c(.72,2.43),TEXTURES.sign_chevron,undefined,[1,1,1,.31]);
   }
  }
  if(city||coastal)strip(a,b,side*4.94,side*5.29,.018,coastal?'#5eac9e':'#578d81');
  else if(bend&&side!==outer)strip(a,b,side*4.94,side*5.29,.018,i%2?'#c45a46':'#e1dbcc');
 }
}
