// Local coordinates match the existing asset pack. Only the render mesh changes.
// Placement, reservations, scales, ground contact and sector packing stay intact.
import {TEXTURES as T} from './scenery-assets.mjs';
import {TRACKSIDE_TILES as P} from './trackside-assets.mjs';

const paint={red:'#a82331',white:'#e1e4e1',blue:'#225190',silver:'#a1abb4'};
const graphite='#232932',steel='#737f88',chrome='#c6ced1',glass='#263b50';
const cache=new Map();

function parkedCar(g,color){
 const enamel=paint[color],wagon=color==='white',sport=color==='blue'||color==='red';
 const shell=([z,w,y])=>[[-w*.92,.18,z],[w*.92,.18,z],[w,.32,z],[w,y-.09,z],[w*.87,y,z],[-w*.87,y,z],[-w,y-.09,z],[-w,.32,z]];
 const rings=[[-2.14,.79,.71],[-1.86,.893,.79],[-1.37,.908,.81],[.94,.894,.76],[1.67,.88,.71],[2.13,.79,.59]].map(shell);
 for(let i=1;i<rings.length;i++)for(let k=0;k<8;k++){
  const a=rings[i-1],b=rings[i],j=(k+1)%8;
  g.quad(a[k],a[j],b[j],b[k],k===0||k===1||k===7?graphite:enamel);
 }
 for(const ring of [rings[0],rings.at(-1)])for(let i=1;i<7;i++)g.triangle(ring[0],ring[i],ring[i+1],enamel);
 const roof=sport?1.17:1.255,rear=wagon?-1.55:-.94,end=wagon?-1.89:-1.54;
 g.box(0,roof+.018,(rear+.19)*.5,1.36,.052,.19-rear,enamel);
 g.quad([-.76,.744,1.02],[.76,.744,1.02],[.665,roof,.19],[-.665,roof,.19],'#536777');
 g.quad([-.67,roof,rear],[.67,roof,rear],[.76,.803,end],[-.76,.803,end],glass);
 for(const side of [-1,1]){
  const p=(x,y,z)=>[side*x,y,z];
  g.quad(p(.794,.758,1.04),p(.68,roof,.19),p(.68,roof,rear),p(.794,.795,end),glass);
  for(const [base,top] of [[1.04,.19],[-.4,-.4],[end,rear]]){
   g.quad(p(.80,.765,base-.043),p(.80,.765,base+.043),p(.683,roof,top+.039),p(.683,roof,top-.039),base<-.5?enamel:graphite);
  }
  g.box(side*.92,.805,.71,.16,.09,.165,enamel);
  for(const z of [-1.36,1.32]){
   // Only the outer disc and tread are visible from the road.
   const v=(x,r,a)=>p(x,.33+r*Math.cos(a),z+r*Math.sin(a));
   for(let i=0;i<10;i++){
    const a=i*Math.PI/5,b=(i+1)*Math.PI/5;
    g.quad(v(.77,.33,a),v(.77,.33,b),v(.94,.33,b),v(.94,.33,a),'#181920');
    g.quad(v(.94,.33,a),v(.94,.33,b),v(.94,.216,b),v(.94,.216,a),'#15191d');
    g.triangle(v(.944,.216,a),v(.944,.216,b),p(.944,.33,z),i%2?chrome:steel);
   }
  }
  g.box(side*.553,.61,-2.151,.452,.115,.035,[.72,.035,.046,.26]);
  g.box(side*.55,.517,2.14,.46,.105,.03,[.82,.88,.91,.14]);
  g.box(side*.54,.59,-2.171,.32,.025,.009,'#fe7a4e');
 }
 g.box(0,.325,-2.14,1.54,.087,.072,graphite);
 g.box(0,.407,2.136,1.03,.162,.047,graphite);
 g.box(0,.552,-2.151,.384,.167,.02,'#ebeee3');
 g.box(0,.324,2.164,.365,.145,.012,'#dddcd6');
 if(sport)g.box(0,.827,-1.965,1.57,.05,.18,graphite);
}

function lamp(g){
 const sides=6;
 const ring=(i,y,r)=>[Math.cos(i*Math.PI*2/sides)*r,y,Math.sin(i*Math.PI*2/sides)*r];
 for(let i=0;i<sides;i++){
  g.quad(ring(i,0,.077),ring(i+1,0,.077),ring(i+1,6.34,.05),ring(i,6.34,.05),steel);
  g.quad(ring(i,0,.137),ring(i+1,0,.137),ring(i+1,.64,.104),ring(i,.64,.104),graphite);
 }
 // Bent arm, pressed reflector housing and recessed LED lens.
 for(const z of [-.047,.047]){
  g.quad([-.05,6.31,z],[.05,6.31,z],[.46,6.83,z],[.399,6.927,z],steel);
  g.quad([.399,6.927,z],[.46,6.83,z],[1.69,6.83,z],[1.69,6.93,z],steel);
 }
 g.box(1.65,6.86,0,.8,.14,.28,graphite);
 g.box(1.67,6.773,0,.66,.059,.24,[1,.88,.65,1]);
}

function shop(g,kind){
 const size=kind==='konbini'?6:kind==='building_shop'?4:3.5;
 const z=kind==='konbini'?4.57:kind==='building_shop'?4.04:3.09;
 const width=size*.82;
 const trim=kind==='ramen_shop'?'#674735':graphite;
 g.surface([-width,.24,z],[width,.24,z],[width,2.73,z],[-width,2.73,z],
  T.facade_shop,[[0,.01],[1,.01],[1,.48],[0,.48]],[.94,.95,.98,.16],T.facade_shop_night);
 for(let i=-2;i<=2;i++)g.box(width*i*.5,1.5,z+.034,.074,2.6,.1,trim);
 g.box(0,2.84,z+.18,size*1.81,.18,.73,trim);
 g.box(0,2.744,z+.28,width*1.94,.046,.23,[1,.84,.57,.82]);
 g.box(0,.119,z+.182,size*1.84,.216,.68,steel);
}
function home(g,tall){
 const timber='#4d392e';
 const windowUV=[[0,.01],[.49,.01],[.49,.4],[0,.4]],tint=[.95,.97,.96,0];
 for(const side of [-1,1]){
  const x=side*2.36;
  g.box(x,2.45,3.75,2.98,.085,.77,timber);
  g.surface([x-1.33,1.11,3.56],[x+1.33,1.11,3.56],[x+1.33,2.31,3.56],[x-1.33,2.31,3.56],
   T.facade_apartment,windowUV,tint,T.facade_apartment_night);
  for(let i=-2;i<=2;i++){
   const a=x+i*.615;
   g.quad([a,1.1,3.59],[a+.047,1.1,3.59],[a+.047,2.33,3.59],[a,2.33,3.59],timber);
  }
  g.box(x,1.06,3.625,2.82,.1,.31,'#302e2b');
  for(const z of [-1.68,1.68]){
   const a=side*4.52;
   g.surface([a,1,z+side],[a,1,z-side],[a,2.29,z-side],[a,2.29,z+side],
    T.facade_apartment,windowUV,tint,T.facade_apartment_night);
   g.box(a,2.38,z,.49,.09,2.27,timber);
   g.quad([a,.95,z-1.07],[a,.95,z+1.07],[a,1.03,z+1.07],[a,1.03,z-1.07],timber);
  }
  if(tall){
   // The upper floor of house B is narrower and offset from the ground floor.
   const b=side*1.63-.6;
   g.surface([b-1.32,3.48,2.73],[b+1.32,3.48,2.73],[b+1.32,4.96,2.73],[b-1.32,4.96,2.73],
    T.facade_apartment,windowUV,tint,T.facade_apartment_night);
   g.box(b,3.43,3.18,3.05,.12,.98,timber);
   g.box(b,4.08,3.62,3.05,.06,.06,steel);
   for(let i=-2;i<=2;i++){
    const a=b+i*.702;
    g.quad([a,3.48,3.62],[a+.04,3.48,3.62],[a+.04,4.08,3.62],[a,4.08,3.62],graphite);
   }
  }
 }
 g.surface([-.63,.1,3.59],[.63,.1,3.59],[.63,2.4,3.59],[-.63,2.4,3.59],P.wood_planks);
 g.box(0,.09,3.84,1.73,.17,.94,'#868680');
 g.box(0,2.54,3.85,1.94,.16,1.06,graphite);
}
function gate(g){
 for(const side of [-1,1]){
  const x=side*5.16;
  for(let j=0;j<6;j++){
   const w=j%2?.246:-.246;
   for(const z of [-.311,.311])g.quad([x-w,j*.86,z],[x-w+.083,j*.86,z],[x+w+.083,j*.86+.86,z],[x+w,j*.86+.86,z],chrome);
  }
  g.box(x,.45,0,.63,.9,.65,graphite);
  for(const z of [-.33,.33])g.box(x,2.7,z,.06,3.27,.03,[.18,.75,.89,.75]);
 }
 g.box(0,5.105,0,9.62,.13,.69,graphite);
 for(const z of [-.375,.375])g.box(0,5.12,z,9.42,.049,.04,[.49,.82,.98,.83]);
}

export function roadsideModel(name,base,Geometry){
 const existing=cache.get(name);
 if(existing)return existing;
 const car=name.startsWith('car_parked_'),light=name==='streetlight';
 const house=name==='house_japanese_a'||name==='house_japanese_b';
 const start=name==='race_start_gate'||name==='race_finish_gate';
 const retail=['konbini','ramen_shop','building_shop'].includes(name);
 if(!(car||light||house||start||retail))return base;
 const g=new Geometry();
 if(car)parkedCar(g,name.slice(11));
 else if(light)lamp(g);
 else if(house)home(g,name.endsWith('_b'));
 else if(start)gate(g);
 else shop(g,name);
 const mesh={...base,data:car||light?g.data:base.data.concat(g.data)};
 cache.set(name,mesh);
 return mesh;
}
