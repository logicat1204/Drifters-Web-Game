import {TEXTURES as T} from './scenery-assets.mjs';
import {TRACKSIDE_TILES as A} from './trackside-assets.mjs';

// Local +z follows the finish tangent, +x is the driver's left. Each route
// selects a destination, parking side and offset for the main building.
const destinations={
 akina:['station',1,-3],nagao:['station',-1,6],sadamine:['station',1,4],
 akagi:['tea',-1,8],myogi:['tea',1,-8],nanamagari:['tea',-1,-6],momiji:['tea',1,7],
 iroha:['lookout',1,-7],happogahara:['lookout',-1,8],turnpike:['lookout',1,1],
 tsukuba:['town',1,-4],tsuchisaka:['town',-1,5],yabitsu:['town',1,3],
 atami:['coast',1,5],tsubaki:['coast',-1,-5],enna:['court',-1,1]
};

export function planFinishArea(track,{turnaround=false}={}){
 if(track.closed)return null;
 const index=track.renderSegments??Math.min(track.points.length-1,Math.ceil(track.length/track.step));
 const origin=track.points[index],c=Math.cos(origin.heading),s=Math.sin(origin.heading);
 const [kind,side,offset]=track.reverse?[['lookout',1,0],['tea',-1,6],['station',1,-3]][track.seed%3]:destinations[track.id]??['station',1,0];
 // Two finishes sit inside a hairpin. Leave room for the upper road.
 const [left,right,depth]=!track.reverse&&track.id==='enna'?[8,24,23]:!track.reverse&&track.id==='momiji'?[32,14,45]:[38,38,74];
 const point=(x,y,z)=>[origin.x+x*c+z*s,origin.y+y,origin.z-x*s+z*c];
 function contains(x,z,r=0){
  const dx=x-origin.x,dz=z-origin.z,u=dx*c-dz*s,v=dx*s+dz*c;
  return u>=-right-r&&u<=left+r&&v>=-r&&v<=depth+r;
 }
 return {index,origin,point,contains,kind,side,offset,left,right,depth,compact:depth<74,turnaround};
}

// Static geometry only. No extra driveable segments, colliders or per-frame work.
export function buildFinishArea(g,env,layer,roadPoint){
 const {origin,point:p,kind,side,offset,left,right,depth,compact,turnaround}=env.arrival;
 const court=kind==='court',coast=kind==='coast',town=kind==='town',lookout=kind==='lookout';
 const junction=court?8:compact?19:26,front=court?18:junction+12;
 const pi=Math.PI,paint='#e3e0cc',steel='#576574',stone='#999a92',timber='#614336';
 const model=(name,x,z,yaw=pi,scale=1,y=0)=>env.emit(name,p(x,y,z),origin.heading+yaw,scale);
 const rect=(x,z,w,d,y,color)=>g.quad(p(x-w/2,y,z-d/2),p(x-w/2,y,z+d/2),p(x+w/2,y,z+d/2),p(x+w/2,y,z-d/2),color);
 function box(x,y,z,w,h,d,color){
  const a=x-w/2,b=x+w/2,f=z-d/2,r=z+d/2,t=y+h;
  rect(x,z,w,d,t,color);
  for(const [u,v,m,n] of [[a,f,b,f],[b,f,b,r],[b,r,a,r],[a,r,a,f]])
   g.quad(p(u,y,v),p(u,t,v),p(m,t,n),p(m,y,n),color);
 }
 function panel(x,y,z,w,h,tile,row=null,glow=.36){
  const lo=row===null?.003:1-(row+1)/4+.005,hi=row===null?.997:1-row/4-.005;
  g.surface(p(x+w/2,y,z),p(x-w/2,y,z),p(x-w/2,y+h,z),p(x+w/2,y+h,z),
   tile,[[.005,lo],[.995,lo],[.995,hi],[.005,hi]],[1,1,1,glow]);
 }
 function sign(x,z,w,y,tile,row){
  box(x,0,z,.13,y,.13,steel);
  // One face avoids competing depth values at large world coordinates.
  panel(x,y,z-.13,w,w/4,tile,row,.46);
 }
 function lamp(x,z){
  model('streetlight',x,z,x>0?pi:0);
  const [lx,ly,lz]=p(x*.72,0,z);
  env.lights.push({x:lx,y:ly,z:lz,s:origin.s+z,power:.74});
 }
 const tree=(x,z,scale=1)=>model(env.profile.tree==='autumn'?'tree_maple':'tree_'+(env.profile.tree==='pine'?'pine':'cedar'),x,z,x,scale);
 function planting(x,z,w,d){
  box(x,0,z,w,.18,d,stone);
  box(x,.18,z,w-.27,.34,d-.27,'#365438');
  for(let i=0;i<Math.floor(w/1.3);i++){
   const u=x-w/2+.28+i*1.3,v=z-d/2+.35;
   g.surface(p(u+1.36,.26,v),p(u,.26,v),p(u,1.12,v),p(u+1.36,1.12,v),A.sprite_hydrangea);
  }
 }
 layer('road');
 // Match the banking of the last two asphalt corners exactly, then level out.
 const base=(a,b,start,end,tile,tint)=>g.surface(
  start===0&&a===-5.3?roadPoint(origin,a):p(a,0,start),p(a,0,end),p(b,0,end),
  start===0&&b===5.3?roadPoint(origin,b):p(b,0,start),
  tile,[[0,0],[0,(end-start)/5],[(b-a)/4,(end-start)/5],[(b-a)/4,0]],tint);
 const asphalt=[1.22,1.22,1.22,-.21];
 if(turnaround){
  const parkSide=left>=right?1:-1;
  base(-5.3,5.3,0,depth,T.asphalt,asphalt);
  base(-right,-5.3,0,depth,T.asphalt,asphalt);
  base(5.3,left,0,depth,T.asphalt,asphalt);
  retainingWalls();
  rect(0,depth-.6,Math.min(14,left+right-2),.18,.032,paint);
  for(let k=0;k<4;k++){
   const z=3+k*3.3;
   rect(parkSide*14,z,5.3,.1,.028,paint);
   if(k%2===0)model('car_parked_'+(k===0?'white':'blue'),parkSide*14,z+1.6,pi/2);
  }
  lamp(parkSide*10,8);
  lamp(parkSide*10,19);
  sign(parkSide*10,3,3,2.5,A.arrival_signs,1);
  model('person_marshal',parkSide*10,6);
  model(court?'ramen_shop':'house_japanese_b',parkSide*19,depth<30?17:25);
  if(!compact){
   planting(parkSide*25,5,7,6);
   tree(parkSide*25,5);
   model('guardrail_segment',0,depth-.5);
  }
  return;
 }
 base(-5.3,5.3,0,junction,T.asphalt,asphalt);
 base(-right,-5.3,0,junction,T.asphalt,[1,1.04,1.08,0]);
 base(5.3,left,0,junction,T.asphalt,[1,1.04,1.08,0]);
 base(-right,left,junction,front-3,T.asphalt,asphalt);
 base(-right,left,front-3,depth,T.gravel,[.81,.83,.8,0]);
 retainingWalls();
 function retainingWalls(){
  const bottom=(x,z)=>{const [u,y,v]=p(x,0,z);return [u,Math.min(y-1,env.ground.heightAt(u,v)-4),v];};
  for(const [a,b,c,d] of [[-right,0,-5.3,0],[5.3,0,left,0],[left,0,left,depth],[left,depth,-right,depth],[-right,depth,-right,0]]){
   g.surface(p(a,0,b),p(c,0,d),bottom(c,d),bottom(a,b),T.concrete_wall,[[0,4],[10,4],[10,0],[0,0]]);
  }
 }
 for(const s of [-1,1]){
  rect(s*4.84,junction/2,.15,junction,.028,paint);
  if(s===side||court)box(s*5.6,0,1.4,.55,.17,2.8,stone);
 }
 rect(0,(junction-2)/2,.15,junction-2,.032,'#efa245');
 rect(2.4,junction-1,4.5,.36,.034,paint);
 rect((left-right)/2,front-3.4,left+right,.16,.03,paint);
 if(!court){
  for(let i=-right+2;i<left-1;i+=4)rect(i,junction+4.5,2,.14,.03,paint);
  for(let k=-5;k<=5;k++)rect(k*.86,junction-3,.47,2.7,.03,paint);
  if(town)model('traffic_light',5.9,junction-.6,pi);
  lamp(-5.9,junction-1);
 }
 // Transverse parking bays. The painted apron leaves a turning aisle.
 const slots=court?4:compact?5:7;
 for(let k=0;k<=slots;k++){
  const z=3+k*2.85;
  rect(side*10.4,z,5.6,.12,.028,paint);
  if(k===slots)break;
  box(side*12.5,0,z+1.42,.19,.13,1.7,stone);
  if((k+Math.abs(offset))%4!==2){
   rect(side*10.15,z+1.42,4.7,2.2,.024,'#292c31');
   model('car_parked_'+['white','silver','blue','red'][k%4],side*10.15,z+1.42,(k%2?-1:1)*side*pi/2);
  }
 }
 sign(side*7.5,3,3,2.5,A.arrival_signs,1);
 lamp(side*6.5,court?6:11);
 if(court){
  model('ramen_shop',offset,18.7);
  model('house_japanese_b',-9.5,18.5);
  box(offset,3.23,15.14,7.6,.23,1.9,timber);
  for(const i of [-3.35,3.35])box(offset+i,0,14.46,.17,3.23,.17,timber);
  panel(offset,.1,15.5,2,1.8,A.arrival_windows);
  model('chochin_string_6',offset,14.26,pi,.58,3.2);
  model('tree_cedar',6.6,16,0,.67);
  planting(6.68,6,2.2,4.4);
  planting(-18,6.5,7,11);
  tree(-17,8,.92);
  model('tree_cedar',-16.4,18,0,1.1);
  model('vending_machine_lit',-3.6,14.1);
  model('person_cheer',-4.7,13.5);
  model('person_marshal',5.6,3);
  sign(5.8,10,3.7,2.6,A.arrival_signs,2);
  return;
 }
 const promenade=-side;
 // A planted verge and a raised pedestrian path separate the parking and
 // pedestrian areas from the entry lane. Keep the cross street clear.
 const walk=coast?9:compact?7.6:8.4;
 box(promenade*walk,0,junction/2,2*(walk-5.36),.12,junction,'#b6aca1');
 rect(promenade*6.1,junction/2,.26,junction,.15,'#e1b54b');
 planting(side*(compact?22:25),2,compact?17:23,3.6);
 if(!compact){
  planting(promenade*19.8,2,15,3.6);
  planting(side*15.2,13,2.6,18);
  if(!coast){
   for(const s of [-1,1]){
    tree(s*19,2.1,.92);
    tree(s*25,1.9,1.25);
    tree(s*30,12,1.7);
    tree(s*29,23,1.3);
    tree(s*32,35,1.5);
   }
   planting(promenade*18,23,17,4);
   tree(promenade*13,23,.81);
   tree(promenade*22,22,1.2);
  }
 }else{
  tree(19,3,1);
  tree(26,2,1.2);
  planting(-11,2,5,3);
 }
 if(coast){
  for(let k=0;k<3;k++)palm(promenade*10,5+8*k,6+k%3);
  for(let k=0;k<4;k++)palm(promenade*(10+6*k),front+2,6+k%3);
  planting(promenade*11,13,3.2,23);
  planting(promenade*24,15,18,21);
  for(let k=0;k<3;k++)palm(promenade*17,6+8*k,8);
  for(let k=0;k<5;k++)model('guardrail_segment',promenade*14,3+k*4,pi/2);
  for(let k=0;k<3;k++)model('building_apartment',side*(23+k*2),13+k*21,side*pi/2,[1,.55+k*.3,1]);
  model('building_office',side*9,62,pi,[1,.74,1]);
  model('building_shop',offset,front+5);
  model('building_apartment',offset,front+15,pi,[1,.64,1]);
  panel(offset,4.9,front+.64,7.5,1.88,A.arrival_signs,3);
  panel(offset,.22,front+.62,7.5,3.1,A.arrival_windows);
  sign(promenade*6.4,18,5.6,3.6,A.arrival_boards,3);
  for(let k=0;k<6;k++)model('guardrail_segment',promenade*(5+k*4),front);
 }else if(town){
  model('konbini',offset,front+7);
  // Break up the shop's luminous window band with framed doors and posters.
  for(let i=-4;i<=4;i++)box(offset+i,.55,front+2.21,.085,2.3,.11,steel);
  box(offset,.05,front+2.13,1.95,2.74,.12,'#405364');
  for(const s of [-1,1]){
   box(offset+s*.48,.3,front+2,.81,2.23,.09,[.51,.72,.75,.37]);
   panel(offset+s*3.5,.89,front+2,.83,1.46,s===1?A.noren_red:A.neon_ramen);
  }
  box(offset,2.91,front+1.9,11,.28,1.24,'#2e805d');
  box(offset,2.81,front+1.84,11,.1,1.27,'#ed9441');
  model('ramen_shop',offset+12,front+4);
  model('building_shop',offset-12,front+5);
  for(let k=-2;k<=2;k++){
   const height=.46+((k+3+Math.abs(offset))%4)*.15;
   model(k===side?'building_office':'building_apartment',k*15,58+(k%2)*4,pi,[.88,height,1]);
  }
  model('house_japanese_b',promenade*16,14,side*pi/2);
  for(const s of [-1,1]){
   model('building_shop',s*24,front+6);
   tree(s*21,front,.75);
  }
  model('utility_pole',promenade*7.3,7,0);
  model('utility_pole',side*17,21,0);
  sign(promenade*8.6,18,5.6,3.6,A.arrival_signs,0);
 }else{
  pavilion(offset,front,lookout,kind==='tea');
  const gateX=offset>0?offset-15:offset+15;
  if(kind==='tea'){
   model('torii_gate',gateX,front-1,pi,1.2);
   model('roadside_shrine',gateX,front+6,pi,1.7);
  }else if(lookout){
   for(let k=0;k<5;k++)model('guardrail_segment',gateX+k*4*Math.sign(gateX),front-2);
   model('person_flag',gateX,front-2.6);
  }else model('house_japanese_b',gateX,front+5);
  if(!compact){
   if(lookout){
    // Open viewing deck, timber benches and a timber canopy facing the road.
    const x=promenade*16;
    box(x,0,13,9,.33,13,timber);
    for(const dx of [-3.75,3.75])for(const dz of [-5,0,5])
     box(x+dx,.33,13+dz,.26,3.9,.26,timber);
    for(let i=0;i<3;i++)model('wooden_fence',promenade*20.2,9+4*i,pi/2,1,.33);
    box(x,4.19,13,9.6,.36,13.6,'#314858');
    box(x,4.05,13,9.3,.15,13.4,'#b57943');
    for(const dz of [-3,3]){
     box(x,.33,13+dz,.71,.5,3.3,'#a7623d');
     model('person_cheer',x+side*1.5,13+dz,side*pi/2,1,.33);
    }
   }else model('ramen_shop',promenade*16,14,side*(pi/2+.74));
   model('house_japanese_a',side*23,14,pi);
   for(let i=-5;i<=5;i++){
    if(lookout&&Math.abs(i*6-gateX)<9)continue;
    tree(i*6,54+(i%2)*3,1.12+.27*Math.cos(i*4+offset));
   }
  }
  for(const s of [-1,1])if(!compact||s===1){
   for(let k=0;k<4;k++)tree(s*(25+2*(k%2)),front-2+k*4,1+.14*k);
  }
  if(compact)tree(-10,11,1.1);
  else sign(promenade*8.5,13.5,3.6,2.8,A.arrival_signs,2);
 }
 layer('detail');
 model('person_flag',side*6.4,6);
 model('person_cheer',side*6.8,7.8);
 model('person_marshal',promenade*6.3,4,pi,1,.12);
 model('vending_machine_lit',promenade*7.5,9.2,side*(pi/2+.87),1,.12);
 model('mailbox_japan',promenade*7,10.5,side*pi/2,1,.12);
 model('bus_stop_sign',promenade*6.8,14,pi,1,.12);
 model('person_cheer',offset+2,front-1.5);
 model('person_marshal',offset+3,front-1.2);

 function pavilion(x,z,modern,tea){
  const wall=modern?'#445363':timber;
  box(x,0,z+5,17,4.3,9,wall);
  box(x,0,z+4,19,.26,11,stone);
  for(let i=-1;i<=1;i++)panel(x+i*5.5,.26,z+.18,5.2,3.3,A.arrival_windows,null,.48);
  for(const i of [-8,-2.7,2.7,8])box(x+i,.26,z-1,.27,3.7,.27,wall);
  box(x,3.85,z+4,20,.45,12,wall);
  if(modern){
   box(x,4.3,z+4.5,18,3.8,10,'#466774');
   for(let i=-6;i<=6;i+=3){
    panel(x+i,4.5,z-.86,2.92,3.2,T.facade_office,null,.16);
    box(x+i-1.5,4.3,z-.62,.12,3.8,.26,steel);
   }
   box(x,8,z+4.5,21,.5,13,'#d9ded9');
   box(x,4.2,z-1.4,20,.19,1.9,'#c4ced2');
   box(x,5.2,z-2.2,20,.1,.1,steel);
   for(let i=-10;i<=10;i+=2)box(x+i,4.36,z-2.2,.08,.84,.08,steel);
  }else{
   for(const s of [-1,1]){
    const edge=z+4+s*6;
    g.surface(p(x-10,4.3,edge),p(x-7,7,z+4),p(x+7,7,z+4),p(x+10,4.3,edge),A.roof_tile,[[0,0],[.75,2],[4.25,2],[5,0]]);
    g.triangle(p(x+s*10,4.3,z-2),p(x+s*10,4.3,z+10),p(x+s*7,7,z+4),'#414453');
   }
   box(x,7,z+4,14.6,.26,.38,'#303440');
   model('chochin_string_6',x,z-1.4,pi,1.3,3.86);
  }
  panel(x,3.57,z-2.65,7.4,1.85,A.arrival_boards,modern?2:tea?1:0,.53);
 }
 function palm(x,z,h){
  box(x,0,z,.37,h,.37,'#82603e');
  for(let j=0;j<10;j++){
   const a=j*2.4,c=Math.cos(a),s=Math.sin(a);
   const leaf=(u,v,w)=>p(x+c*u+s*w,h+v,z+s*u-c*w);
   const peak=j%2?.8:1.5;
   for(const dir of [-1,1]){
    const m=leaf(1.65,peak-.42,.55*dir),ridge=leaf(1.65,peak,0);
    g.triangle(leaf(0,0,0),ridge,m,'#328457');
    g.triangle(m,ridge,leaf(3.4,peak-1.7,0),'#4a9961');
   }
  }
 }
}
