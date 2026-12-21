import {COMPLEMENT_MODELS} from './roadside-complements.mjs';
import {createTerrainField} from './terrain-field.mjs';
import {planFinishArea,buildFinishArea} from './finish-area.mjs';
import {ROUND_TRIP_TRACK} from './round-trip.mjs';
import {PART2_MODELS} from './scenery-part2.mjs';
import {packScene,boundsDistance} from './scene-batches.mjs';
import {applyBuild,appearanceKey} from './tuning.mjs';
import { ALL_CARS as CARS, STARTER_CARS, sample, worldAt, mix, clamp,roadEdge } from './sim.mjs';
import { createRoadIndex } from './scenery.mjs';
import {FOCUS_TYPES} from './focus.mjs';
import {chunkVisible,viewPlanes,mirrorLayout,SCENERY_DISTANCES,fadeBetween} from './render-performance.mjs';
import {dressRoad} from './trackside.mjs';
import {TRACKSIDE_TILES} from './trackside-assets.mjs';
import {createEnvironment,environmentZone} from './environment.mjs';
import {TEXTURES} from './scenery-assets.mjs';
import {StaticSceneModel,parseStaticSceneModel} from './static-scene-model.mjs';
import {chooseOverlook,buildOverlookDecor} from './menu-overlook.mjs';
import {VehicleModels,ORIGINAL_CARS} from './vehicle-model.mjs';
import {CabinView} from './cabin-view.js';
import {cabinProfile} from './cabin-geometry.mjs';
import {DriverCamera} from './driver-camera.mjs';
import {TURBINE_ROTOR} from './route-landmarks.mjs';
import {placementModelKey,sceneryAssetUrl,sceneryModelRoot} from './scenery-models.mjs';
import {layoutUrl,readTrackLayout} from './track-layout.mjs';
import {HEADLIGHT_GLSL} from './headlights.mjs';
import {EnvironmentMaterials,surfaceGLSL} from './environment-materials.mjs';
import {WeatherPass,WEATHER_GLSL,tunnelExposure} from './weather-pass.mjs';

const V = (x=0,y=0,z=0) => [x,y,z];
const sceneryModel=(pack,name)=>new URL(`../assets/touge_city_assets_part${pack}/models/${name}.glb`,import.meta.url);
const SKID_SEGMENTS=256, SKID_VERTICES=12, SKID_BYTES=SKID_VERTICES*14*4;
const OVERLOOK_CAR=[2.0,0,3.15],OVERLOOK_HEADING=.18;
const OVERLOOK_LAMPS=[-17.1,5.6,-7,1.1,1.9,5.6,-7,1.1,0,0,0,0];
const NO_LIGHTS=new Float32Array(12);
const GARAGE_FIXTURES=[
  ['workbench_pegboard',1.35,[-4.3,0,-6.6]],
  ['toolbox_small',1.22,[-4.02,1.3,-6.55]],
  ['toolbox_rolling_chest',1.4,[3.4,0,-5.1]],
  ['tire_rack_3x4',1.28,[.3,0,-7.85]],
  ['tire_stack_4',1.4,[-6.65,0,-.75]],
  ['shelf_parts',1.3,[4.5,0,-7.65]],
  ['crate_parts',1.42,[2.3,0,-6.3]],
  ['sign_garage_hanging',1.55,[-.7,4.1,-8.85]],
  ['poster_frame_a',1.4,[4.7,3.55,-8.84]]
];
const WORKSHOP_FIXTURES=[
  ['tire_changer',1.4,[-5.9,0,-3.65]],
  ['hydraulic_jack',1.25,[3.1,.446,-1.6]],
  ['work_light_stand',1.3,[-6.4,0,-.1]],
  ['air_compressor',1.32,[5.55,0,-5.6]],
  ['wheel_rim_loose',1.3,[3.85,0,-5.15]]
];
function roadBankHeight(track,curve,lateral){
  if(!track.visualBank)return 0;
  const fade=clamp(1-(Math.abs(lateral)-4.5)*.5,0,1);
  return lateral*clamp(-curve*2.6,-track.visualBank,track.visualBank)*fade;
}
function visualRoadPose(track,s,lateral=0){
  const p=worldAt(track,s,lateral);
  const turn=track.roundTrip;
  if(!turn||s<turn.turnStart||s>=turn.returnStart)p.y+=roadBankHeight(track,p.curve,lateral);
  return p;
}
const sub = (a,b) => a.map((v,i)=>v-b[i]);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm = a => { const l = Math.hypot(...a)||1; return a.map(v=>v/l); };
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
export function courseSky(trackId,day,wet){
  if(wet)return day?'rain':'nightrain';
  if(!day)return 'night';
  return ['tsubaki','manazuru'].includes(trackId)?'sunset':'day';
}
export function raceVisibility(race,day){
  // Ashinoko is a short-range navigation challenge. Measure from the car so
  // chase, bonnet, cockpit and mirrors all share the same world visibility.
  if(race?.fog&&race.track?.id==='ashinoko')return {near:8,far:60,color:[.64,.68,.72],fromCar:true};
  if(race?.fog)return {near:35,far:185,color:[.55,.62,.69],fromCar:false};
  if(race?.wet)return day?{near:75,far:640,color:[.35,.44,.52],fromCar:false}:{near:55,far:340,color:[.032,.050,.069],fromCar:false};
  return day?{near:210,far:1350,color:[.39,.55,.60],fromCar:false}:{near:85,far:440,color:[.012,.022,.034],fromCar:false};
}
export function rearCameraPose(track,race){
  const p=worldAt(track,race.s,race.lateral),angle=p.heading+race.yaw,grade=sample(track,race.s-32);
  const eye=[p.x-Math.sin(angle)*1.1,p.y+1.22,p.z-Math.cos(angle)*1.1];
  return {eye,target:[eye[0]-Math.sin(angle)*32,grade.y+1.22,eye[2]-Math.cos(angle)*32]};
}
const rgb = c => typeof c === 'string' ? [parseInt(c.slice(1,3),16)/255,parseInt(c.slice(3,5),16)/255,parseInt(c.slice(5,7),16)/255,0] : [...c,0].slice(0,4);
const identity = () => new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const IDENTITY=identity();
function transform(x,y,z,r=0,scale=1) { const c=Math.cos(r)*scale,s=Math.sin(r)*scale; return new Float32Array([c,0,-s,0,0,scale,0,0,s,0,c,0,x,y,z,1]); }
function perspective(fov,aspect,near,far) { const f=1/Math.tan(fov/2),q=1/(near-far); return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*q,-1,0,0,2*far*near*q,0]); }
function lookAt(eye,target,up=[0,1,0]) { const z=norm(sub(eye,target)),x=norm(cross(up,z)),y=cross(z,x); return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]); }

export class Geometry {
  constructor() { this.data=[]; }
  triangle(a,b,c,color,uv=null,tiles=[-1,-1]) { const n=norm(cross(sub(b,a),sub(c,a))),col=rgb(color);let i=0;for(const p of [a,b,c])this.data.push(...p,...n,...col,...(uv?.[i++]||[0,0]),...tiles); }
  quad(a,b,c,d,color,tiles) { this.triangle(a,b,c,color,null,tiles); this.triangle(a,c,d,color,null,tiles); }
  surface(a,b,c,d,texture,uv=[[0,0],[1,0],[1,1],[0,1]],tint=[1,1,1,0],night=texture){this.triangle(a,b,c,tint,[uv[0],uv[1],uv[2]],[texture,night]);this.triangle(a,c,d,tint,[uv[0],uv[2],uv[3]],[texture,night]);}
  box(x,y,z,w,h,d,c,tiles) {
    const x0=x-w/2,x1=x+w/2,y0=y-h/2,y1=y+h/2,z0=z-d/2,z1=z+d/2;
    this.quad(V(x0,y1,z0),V(x0,y1,z1),V(x1,y1,z1),V(x1,y1,z0),c,tiles);
    this.quad(V(x0,y0,z1),V(x0,y1,z1),V(x0,y1,z0),V(x0,y0,z0),c,tiles);
    this.quad(V(x1,y0,z0),V(x1,y1,z0),V(x1,y1,z1),V(x1,y0,z1),c,tiles);
    this.quad(V(x0,y0,z1),V(x1,y0,z1),V(x1,y1,z1),V(x0,y1,z1),c,tiles);
    this.quad(V(x1,y0,z0),V(x0,y0,z0),V(x0,y1,z0),V(x1,y1,z0),c,tiles);
    this.quad(V(x0,y0,z0),V(x1,y0,z0),V(x1,y0,z1),V(x0,y0,z1),c,tiles);
  }
  cone(x,y,z,r,h,c,sides=7) { for(let i=0;i<sides;i++) {const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2; this.triangle(V(x+Math.cos(a)*r,y,z+Math.sin(a)*r),V(x,y+h,z),V(x+Math.cos(b)*r,y,z+Math.sin(b)*r),c); } }
  cylinderX(x,y,z,r,w,c,sides=12) {
    for(let i=0;i<sides;i++) { const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2;
      const p=(dx,t)=>V(x+dx,y+Math.cos(t)*r,z+Math.sin(t)*r);
      this.quad(p(-w/2,a),p(w/2,a),p(w/2,b),p(-w/2,b),c);
      this.triangle(V(x-w/2,y,z),p(-w/2,a),p(-w/2,b),c); this.triangle(V(x+w/2,y,z),p(w/2,b),p(w/2,a),c);
    }
  }
  cylinderZ(x,y,z,r,w,c,sides=12) {
    for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2,p=(dz,t)=>V(x+Math.cos(t)*r,y+Math.sin(t)*r,z+dz);this.quad(p(-w/2,a),p(-w/2,b),p(w/2,b),p(w/2,a),c);this.triangle(V(x,y,z-w/2),p(-w/2,b),p(-w/2,a),c);this.triangle(V(x,y,z+w/2),p(w/2,a),p(w/2,b),c);}
  }
  upload(gl) { const buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffer); gl.bufferData(gl.ARRAY_BUFFER,this.data instanceof Float32Array?this.data:new Float32Array(this.data),gl.STATIC_DRAW); const mesh={buffer,count:this.data.length/14}; this.data=[]; return mesh; }
}
function meshCar(gl,color,modelId,build={}) {
  const spec=CARS.find(c=>c.id===modelId),id=spec?.mesh||modelId;
  const g=new Geometry(),body=rgb(color),black='#151c21',glass='#253e48',trim='#22262b',silver='#adb1ae';
  const supra=id==='supra',silvia=id==='silvia',roadster=id==='s2000',midship=id==='mr2';
  const rim=build.wheels==='gold'?'#c7a45c':build.wheels==='black'?'#272d35':'#929a9e';
  let hoodSections=null;
  const variant=spec?.body,hatch=variant==='hatch',sport=['rx7','mr2','s2000','gt86','supra'].includes(id),wide=id==='r32',coupe=id==='ae86coupe'||silvia,sileighty=id==='sileighty',w=spec?.width||(wide?1.88:supra?1.84:roadster?1.75:1.72);
  if(sport){
    const sections=supra?[[-2.1,.77,.65],[-1.65,.92,.80],[-.65,.93,.79],[.65,.91,.76],[1.5,.88,.66],[2.1,.74,.53]]:midship?[[-2.1,.74,.66],[-1.65,.87,.80],[-.65,.87,.78],[.65,.85,.70],[1.5,.82,.57],[2.1,.70,.47]]:roadster?[[-2.1,.71,.61],[-1.65,.86,.72],[-.65,.87,.75],[.65,.85,.70],[1.5,.81,.61],[2.1,.68,.48]]:[[-2.1,.70,.58],[-1.65,.88,.74],[-.65,.91,.77],[.65,.89,.72],[1.5,.86,.63],[2.1,.70,.50]];
    hoodSections=sections;
    const ring=([z,r,h])=>[V(-r*.85,.30,z),V(r*.85,.30,z),V(r,.39,z),V(r,h-.10,z),V(r*.79,h,z),V(-r*.79,h,z),V(-r,h-.10,z),V(-r,.39,z)];
    for(let i=0;i<sections.length-1;i++){const a=ring(sections[i]),b=ring(sections[i+1]);for(let j=0;j<8;j++)g.quad(a[j],a[(j+1)%8],b[(j+1)%8],b[j],body);}
    for(const section of [sections[0],sections.at(-1)]){const r=ring(section);for(let i=1;i<r.length-1;i++)g.triangle(r[0],r[i],r[i+1],body);}
  }else g.box(0,.52,0,w,.43,4.12,body);
  g.box(0,.32,0,w+.025,.16,4.18,black);
  if(!sport){g.box(0,.61,1.51,w,.16,1.02,body);g.box(0,wide?.75:.65,-1.56,w,.19,.93,body);}
  g.box(0,.40,2.11,w+.04,.22,.11,trim); g.box(0,.39,-2.11,w+.04,.24,.12,trim);
  // Angular greenhouse, windscreen and hatch.
  const roofY=hatch?1.34:roadster?1.14:supra?1.19:sport?1.10:wide?1.32:silvia?1.23:1.27,roofW=w*(sport?.67:.73),rearGlassEnd=hatch?-1.93:wide||coupe||midship?-1.28:roadster?-1.0:-1.61;
  const roofRear=hatch?-1.40:roadster?-.70:midship?-.60:-.94;
  g.quad(V(-w*.46,.77,.82),V(w*.46,.77,.82),V(roofW/2,roofY,.23),V(-roofW/2,roofY,.23),glass);
  g.quad(V(-roofW/2,roofY,roofRear),V(roofW/2,roofY,roofRear),V(w*.45,.78,rearGlassEnd),V(-w*.45,.78,rearGlassEnd),glass);
  g.box(0,roofY+.025,(roofRear+.23)/2,roofW+.06,.065,.23-roofRear,roadster?black:body);
  for(const side of [-1,1]) {
    g.quad(V(side*w*.46,.77,.82),V(side*roofW/2,roofY,.23),V(side*roofW/2,roofY,roofRear),V(side*w*.45,.78,rearGlassEnd),glass);
    g.box(side*(roofW/2+.01),1.04,-.49,.065,.45,.07,body);
    g.box(side*(w/2+.015),.67,-.22,.025,.018,1.68,trim);
    g.box(side*(w/2+.015),.78,.83,.20,.12,.23,trim);
    g.box(side*(w/2+.012),.73,-.62,.025,.035,.17,trim);
    g.box(side*(w/2+.014),.47,.0,.026,sport?.055:.115,2.3,sport?body:black);
    for(const z of [-1.28,1.22]) {
      g.cylinderX(side*w/2,.34,z,.355,.22,'#101418',14);
      g.cylinderX(side*(w/2+.115),.34,z,.225,.018,rim,12);
      g.cylinderX(side*(w/2+.13),.34,z,.16,.023,'#323942',8);
      g.cylinderX(side*(w/2+.15),.34,z,.065,.03,silver,8);
    }
  }
  g.box(0,.52,-2.18,.48,.15,.02,'#d4d4b8');
  g.box(0,.54,2.17,.43,.12,.02,'#d4d4b8');
  g.box(0,.70,-2.08,w*.87,.10,.045,black);
  if(wide||sport) { for(const x of [-.62,-.36,.36,.62]) { g.cylinderZ(x,.67,-2.13,wide?.095:.082,.035,[1,.075,.045,1]); } }
  else for(const side of [-1,1]) {g.box(side*.58,.68,-2.12,.46,.13,.04,[.85,.055,.035,1]); g.box(side*.75,.68,-2.145,.10,.1,.025,[1,.33,.04,.8]);}
  for(const side of [-1,1]) {
    if(supra){g.box(side*.59,.69,2.08,.45,.19,.045,black);for(let i=0;i<3;i++)g.cylinderZ(side*(.44+i*.14),.70,2.11,.058,.025,[.85,.93,.8,1]);}
    else if(!wide&&!sileighty&&!silvia&&!['s2000','gt86'].includes(id)) {g.box(side*.58,.83,1.56,.42,.19,.38,body);g.box(side*.58,.84,1.765,.34,.13,.025,[.85,.93,.8,1]);}
    else g.box(side*.60,.70,2.075,.40,.15,.04,[.85,.93,.8,1]);
    g.box(side*.72,.47,2.155,.14,.07,.025,[1,.5,.09,.6]);
  }
  if((sport||wide||sileighty||silvia)&&!['roadster','hatch','sedan','integra'].includes(variant)) {const wingY=supra?1.29:roadster?.83:id==='gt86'?.83:1.04;g.box(0,wingY,-1.9,w*.96,.065,.24,body);for(const x of [-.6,.6])g.box(x,(wingY+.76)/2,-1.9,.06,wingY-.76,.1,trim);}
  if(hatch)g.box(0,1.31,-1.47,w*.69,.062,.22,trim);
  if(['evo','gt'].includes(variant)){
    g.box(0,.46,2.176,w*.57,.19,.022,black);
    g.box(0,variant==='evo'?.745:.70,variant==='evo'?1.47:1.81,.55,.026,.18,trim);
    g.box(0,1.29,-1.88,w*.90,.065,.25,body);
    for(const side of [-1,1])g.box(side*.58,1.04,-1.88,.06,.5,.11,trim);
  }
  if(variant==='integra')for(const x of [-.66,-.48,.48,.66])g.cylinderZ(x,.68,2.142,.073,.027,[.85,.93,.8,1]);
  if(variant==='fc')g.box(0,.664,-2.159,w*.82,.135,.022,'#3f1118');
  if(modelId==='ek9spoon')g.box(0,.747,1.48,w*.74,.025,1.05,'#263650');
  if(midship){for(const side of [-1,1])g.box(side*(w/2+.014),.66,-.78,.026,.16,.40,black);for(let i=0;i<6;i++)g.box(0,.82,-1.25-i*.085,.88,.018,.035,trim);g.box(0,roofY+.06,-.15,.065,.02,.75,trim);}
  if(supra)g.box(0,.42,2.18,.74,.19,.025,black);
  if(silvia){g.box(0,.72,2.13,.45,.075,.04,black);g.box(0,.69,-2.15,.52,.07,.025,body);}
  if(id==='ae86') { // Door typography rendered as small geometric strokes.
    for(const side of [-1,1])for(let i=0;i<9;i++) {const z=-.55+i*.105;g.box(side*(w/2+.018),.64,z,.016,.075,.024,trim);g.box(side*(w/2+.02),.65,z,.016,.014,.072,trim);}
  }
  if(modelId==='ae86carbon')g.box(0,.742,1.37,1.64,.023,1.18,'#22252c');
  if(['alfa4c','a110','gt3rs'].includes(modelId))for(const x of [-.56,.56])g.cylinderZ(x,.66,2.12,.12,.05,'#e8e9d4');
  if(['ferrari488','r8','cayman'].includes(modelId))for(const side of [-1,1])g.box(side*.87,.56,-.66,.03,.29,.52,'#171d25');
  if(['r34','gt3rs','rx7amemiya','civic'].includes(modelId)){g.box(0,1.18,-1.91,1.72,.075,.29,body);for(const x of [-.64,.64])g.box(x,.97,-1.9,.06,.4,.08,trim);}
  if(modelId==='r8')for(const side of [-1,1])g.box(side*.88,.77,-.81,.025,.40,.30,'#1c252c');
  const hoodY=z=>{
    if(!hoodSections)return .742;
    const i=Math.max(0,hoodSections.findIndex(section=>section[0]>=z)-1),a=hoodSections[i],b=hoodSections[Math.min(i+1,hoodSections.length-1)],t=Math.max(0,Math.min(1,(z-a[0])/(b[0]-a[0]||1)));
    return a[2]+(b[2]-a[2])*t+.009;
  };
  if(build.hood==='carbon')for(let z=.88;z<1.99;z+=.08)g.quad(V(-w*.35,hoodY(z)+.006,z),V(w*.35,hoodY(z)+.006,z),V(w*.35,hoodY(z+.08)+.006,z+.08),V(-w*.35,hoodY(z+.08)+.006,z+.08),'#232a32');
  if(build.vinyl==='twin')for(const side of [-1,1]){
    g.box(side*roofW*.18,roofY+.063,(roofRear+.23)/2,.12,.009,.23-roofRear,'#edf2f4');
    for(let z=.9;z<2;z+=.08)g.quad(V(side*.22-.065,hoodY(z)+.016,z),V(side*.22+.065,hoodY(z)+.016,z),V(side*.22+.065,hoodY(z+.08)+.016,z+.08),V(side*.22-.065,hoodY(z+.08)+.016,z+.08),'#edf2f4');
  }
  if(build.vinyl==='apex')for(const side of [-1,1]){
    const x=side*(w/2+.035);g.quad(V(x,.42,-1.1),V(x,.42,1.2),V(x,.6,.62),V(x,.6,-1.6),'#dfe9f4');
    g.quad(V(x+side*.002,.48,-1.6),V(x+side*.002,.48,.35),V(x+side*.002,.63,-.15),V(x+side*.002,.63,-1.8),'#397dbb');
  }
  if(build.spoiler==='gt'){g.box(0,1.48,-1.91,w*1.06,.07,.38,'#232b35');for(const x of [-.59,.59])g.box(x,1.12,-1.91,.055,.68,.09,'#313a42');for(const side of [-1,1])g.box(side*w*.53,1.50,-1.91,.035,.18,.42,'#232b35');}
  if(spec?.lengthScale)for(let i=0;i<g.data.length;i+=14)g.data[i+2]*=spec.lengthScale;
  const mesh=g.upload(gl);mesh.vehicle={id:modelId,color,build};return mesh;
}

export class Renderer {
  constructor(canvas,{detailedScenery=false}={}) {
    this.canvas=canvas;
    const gl=this.gl=canvas.getContext('webgl',{antialias:true,alpha:false,powerPreference:'high-performance'});
    if(!gl) throw new Error('Tu navegador no ofrece WebGL. Activa la aceleración gráfica y vuelve a cargar.');
    this.detailedScenery=detailedScenery===true;
    this.scenePrograms=new Map();
    this.textureGrad=!!(gl.getExtension('OES_standard_derivatives')&&gl.getExtension('EXT_shader_texture_lod'));
    this.sceneMultiDraw=gl.getExtension('WEBGL_multi_draw');
    this.selectSceneProgram();
    this.materials=new EnvironmentMaterials(gl,this.textureGrad);
    this.weatherPass=new WeatherPass(gl);
    this.rainExposure=1;
    this.atlasReady=this.materials.atlasReady.then(ok=>{
      this.atlasLoaded=ok;
      this.atlasError=!ok;
      return ok;
    });
    this.courseSkyTexture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D,this.courseSkyTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    this.cars={};this.vehicleModels=new VehicleModels(gl);this.cabin=new CabinView(gl);this.driverCamera=new DriverCamera();this.eye=[0,0,0];this.target=[0,0,0];this.time=0;this.quality=1.4;this.cameraMode=0;
    this.resolutionScale=1;this.environmentDetail=2;this.culling=true;this.planes=new Float32Array(24);this.stats={drawCalls:0,vertices:0,chunks:0,totalChunks:0,mirrorPasses:0};
    const shadow=new Geometry();for(let i=0;i<24;i++){const a=i/24*Math.PI*2,b=(i+1)/24*Math.PI*2;shadow.triangle(V(0,.045,0),V(Math.cos(a)*1.22,.045,Math.sin(a)*2.55),V(Math.cos(b)*1.22,.045,Math.sin(b)*2.55),'#000000');}this.shadow=shadow.upload(gl);
    const moon=new Geometry();for(let i=0;i<32;i++){const a=i/32*Math.PI*2,b=(i+1)/32*Math.PI*2;moon.triangle(V(0,0,0),V(Math.cos(a)*30,Math.sin(a)*30,0),V(Math.cos(b)*30,Math.sin(b)*30,0),[.92,.94,.81,1]);}this.moon=moon.upload(gl);
    const smoke=new Geometry();smoke.box(0,0,0,1,1,1,'#b7c2bd');this.smoke=smoke.upload(gl);
    const cast=new Geometry();
    cast.surface(V(-2.4,0,-3.8),V(2.4,0,-3.8),V(2.4,0,3.8),V(-2.4,0,3.8),-23);
    this.carShadow=cast.upload(gl);
    // Two feathered fans behind the tyres, one draw per moving vehicle.
    const spray=new Geometry();
    for(const side of [-1,1]){
      const x=side*.78;
      for(const h of [.54,1.13])spray.surface(V(x-.22,.11,-1.32),V(x+.22,.11,-1.32),
        V(x+side*.5+1.08,h,-6.35),V(x+side*.5-1.08,h,-6.35),-22);
    }
    this.spray=spray.upload(gl);
    this.particles=[];
    this.focusAuras={};for(const type of Object.values(FOCUS_TYPES)){
      const aura=new Geometry();for(let i=0;i<24;i++){const a=i/24*Math.PI*2,b=(i+1)/24*Math.PI*2,tip=(a+b)/2;const color=type.id==='time'&&i%3===0?type.color:type.aura;const col=[parseInt(color.slice(1,3),16)/255,parseInt(color.slice(3,5),16)/255,parseInt(color.slice(5,7),16)/255,1];aura.triangle(V(Math.cos(a)*1.18,0,Math.sin(a)*2.35),V(Math.cos(b)*1.18,0,Math.sin(b)*2.35),V(Math.cos(tip)*1.04,.65+i%3*.22,Math.sin(tip)*2.15),col);}
      if(type.id==='drift')for(const side of [-1,1])for(let i=0;i<5;i++)aura.triangle(V(side*.7,.6,-1),V(side*(2+i*.13),1.5-i*.15,-1.5),V(side*1.2,.45,-1.65),[.65,.94,1,1]);this.focusAuras[type.id]=aura.upload(gl);
    }
    this.reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.buildBossMeshes();
    this.buildMenuScene();
    this.setNetworkPlayers([{car:'rx7'},{car:'r32'}]);
  }
  selectSceneProgram(){
    const gl=this.gl,key=this.detailedScenery;
    const previous=this.scenePrograms.get(key);
    this.boundBuffer=null;
    if(previous){Object.assign(this,previous);return;}
    const vertex=`attribute vec3 aPos;attribute vec3 aNormal;attribute vec4 aColor,aSurface;uniform mat4 uModel,uView,uProjection;varying vec4 vColor,vSurface;varying vec3 vNormal,vWorld;void main(){vec4 p=uModel*vec4(aPos,1.);vWorld=p.xyz;vNormal=mat3(uModel)*aNormal;vColor=aColor;vSurface=aSurface;gl_Position=uProjection*uView*p;}`;
    const fragment=`${this.textureGrad?'#extension GL_OES_standard_derivatives : enable\n#extension GL_EXT_shader_texture_lod : enable':''}
      ${this.detailedScenery?'#define ROUTE_EXTRAS 1':''}
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec4 vColor,vSurface;varying vec3 vNormal,vWorld;
      uniform sampler2D uAtlas,uCourseSky;uniform float uAtlasReady,uTunnel,uBackdrop,uTerrain,uCourseSkyReady;
      #ifdef ROUTE_EXTRAS
      uniform sampler2D uRoadEffects;uniform float uRoadEffectsReady;
      #endif
      uniform vec4 uStreetLights[3];
      uniform float uFoliageFade;
      uniform vec2 uShadowCast;
      uniform vec3 uFog,uEye,uCar,uRivalCar;uniform vec2 uForward,uRivalForward;
      uniform vec4 uNetCars[3];uniform vec2 uNetForward[3];uniform vec3 uNetSlopes;
      uniform float uCarSlope,uRivalSlope;
      uniform float uDay,uWet,uWeatherTime,uAlpha,uFogStart,uFogEnd,uFogFromCar,uHeadlights,uRivalLights,uLampState,uBrake;
      uniform float uVehicle,uCarbon;uniform vec3 uVehiclePaint,uWheelColor;
      ${HEADLIGHT_GLSL}
      ${surfaceGLSL(this.textureGrad)}
      ${WEATHER_GLSL}
      float hashRain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      #ifdef ROUTE_EXTRAS
      // Dry rubber, wet rubber and four ripple frames.
      vec4 roadEffect(float tile,vec2 uv){
        return texture2D(uRoadEffects,(vec2(tile*256.+2.5,2.5)+uv*251.)/vec2(1024.,256.));
      }
      #endif
      float rearReflection(vec3 car,vec2 forward){
        vec2 delta=vWorld.xz-car.xz;
        float depth=-dot(delta,forward),offset=abs(delta.x*forward.y-delta.y*forward.x);
        float streak=1.-smoothstep(.11,.40+max(0.,depth)*.011,abs(offset-.64));
        return streak*smoothstep(1.,3.,depth)*(1.-smoothstep(7.,27.,depth))*(1.-smoothstep(1.1,4.,abs(vWorld.y-car.y)));
      }
      void main(){
        if(uFoliageFade!=0.){
          float pattern=fract(dot(floor(gl_FragCoord.xy),vec2(.75487766,.56984029)));
          if((uFoliageFade>0.&&pattern<uFoliageFade)||(uFoliageFade<0.&&pattern>=-uFoliageFade))discard;
        }
        if(uBackdrop>.5&&uBackdrop<1.5&&vSurface.z<-29.5){
          vec3 dir=normalize(vWorld-uEye);
          float elevation=asin(clamp(dir.y,-1.,1.));
          vec2 uv=vec2(atan(dir.z,dir.x)/6.2831853+.5,.5-elevation/3.1415927);
          vec3 fallback=mix(uFog,uFog*mix(1.6,.80,uDay),smoothstep(0.,.5,dir.y));
          if(uWet>.5)uv.y=.526-elevation*.49;
          vec3 sky=mix(fallback,texture2D(uCourseSky,uv).rgb*mix(uWet>.5?.18:1.22,1.,uDay),uCourseSkyReady);
          float haze=(1.-smoothstep(.02,.5,dir.y))*mix(.32,1.,1.-smoothstep(60.,250.,uFogEnd));
          gl_FragColor=vec4(mix(sky,uFog,haze),1.);return;
        }
        float range=distance(vWorld,mix(uEye,uCar,uFogFromCar));
        float f=smoothstep(uFogStart,uFogEnd,range);
        if(uWet>.5&&uFogEnd>250.)f=max(f,(1.-uTunnel)*.64*smoothstep(9.,172.,range));
        if(abs(vSurface.z+23.)<.5){
          vec2 local=(vSurface.xy-.5)*vec2(4.8,7.6);
          vec2 footprint=abs(local)-vec2(.78,1.88);
          float contact=1.-smoothstep(.0,.49,length(max(footprint,0.)));
          vec2 roof=abs(local-uShadowCast)-vec2(.73,1.58);
          float castShade=1.-smoothstep(.07,.58,length(max(roof,0.)));
          gl_FragColor=vec4(.011,.017,.032,max(.75*contact,.5*castShade)*(1.-f)*uAlpha);
          return;
        }
        if(abs(vSurface.z+22.)<.5){
          vec2 st=vSurface.xy;
          float across=abs(st.x-.5)*2.;
          float mist=(1.-smoothstep(.13,1.,across))*smoothstep(.0,.09,st.y)*(1.-smoothstep(.15,1.,st.y));
          vec2 flow=vec2(st.x*.43,st.y-uWeatherTime*1.8);
          float density=texture2D(uPavement,flow).g+texture2D(uPavement,flow*.33).g;
          vec3 tint=mix(vec3(.29,.37,.48),vec3(.83,.86,.92),uDay);
          tint+=vec3(.27,.015,.006)*(1.-st.y)*(1.-uDay);
          gl_FragColor=vec4(tint,mist*clamp(density*1.25,.15,.85)*uAlpha*(1.-f));return;
        }
        #ifdef ROUTE_EXTRAS
        if(vSurface.z<-31.5){
          vec2 uv=vec2(mix(vSurface.x,.135+vSurface.x*.312,uWet),vSurface.y);
          vec4 rubber=roadEffect(uWet,uv);
          gl_FragColor=vec4(rubber.rgb*mix(.55,1.,uDay),rubber.a*vColor.a*(1.-f)*uRoadEffectsReady);
          return;
        }
        if(vSurface.z<-30.5){
          vec3 view=normalize(uEye-vWorld);
          vec3 normal=normalize(vNormal),reflection=reflect(-view,normal);
          float grazing=pow(1.-clamp(abs(dot(normal,view)),0.,1.),2.);
          float glare=uHeadlights>.5?headlightBeam(vWorld,uCar,uForward,uCarSlope):0.;
          vec2 skyUV=vec2(atan(reflection.z,reflection.x)/6.2831853+.5,.5-asin(clamp(reflection.y,-1.,1.))/3.1415927);
          vec3 water=mix(vec3(.035,.052,.068),vec3(.16,.23,.27),uDay);
          water=mix(water,texture2D(uCourseSky,skyUV).rgb*mix(.16,.92,uDay),.67*grazing*uCourseSkyReady);
          water+=vec3(.29,.37,.46)*glare*grazing*(1.-uDay);
          float near=1.-smoothstep(17.,58.,distance(uEye,vWorld));
          if(near>.01){
            vec2 grid=vWorld.xz*1.4;
            float seed=hashRain(floor(grid));
            float phase=fract(uWeatherTime*(1.05+seed)+seed*11.);
            vec2 frame=fract(grid)*.94+.03;
            frame.x=(frame.x+floor(phase*4.))*.25;
            water+=roadEffect(3.,frame).a*vec3(.51,.66,.78)*near*(.45+uDay*.3+glare*.38);
          }
          float edge=smoothstep(0.,.19,vColor.a);
          gl_FragColor=vec4(water,(.48+.29*grazing)*edge*(1.-f)*uRoadEffectsReady*uAlpha);
          return;
        }
        #endif
        vec4 texel=vec4(1.);
        float tile=-1.;
        vec2 slope=vec2(0.);
        bool foliage=false;
        bool paint=abs(vSurface.z+21.)<.5;
        if(vSurface.z>=0.){
          tile=floor((uDay>.5?vSurface.z:vSurface.w)+.5);
          bool tree=tile>=29.&&tile<=32.;
          foliage=tree||(tile>=42.&&tile<=48.);
          if(uAtlasReady<.5){
            if(foliage)discard;
            texel=vec4(.6,.65,.55,1.);
          }else if(tile==0.&&uMaterials.x>.5){
            vec3 packedRoad=texture2D(uPavement,vSurface.xy).rgb;
            texel.rgb=vec3(.97,1.,1.055)*packedRoad.g;
            slope=packedRoad.rb-vec2(.5);
          }else{
            texel=surfaceColor(tile,tree);
            if(texel.a<.45)discard;
          }
        }else if(paint&&uMaterials.x>.5){
          float aggregate=texture2D(uPavement,vSurface.xy*vec2(.06,1.)).g;
          float edge=abs(vSurface.x-.5)*2.;
          float coverage=smoothstep(.06,.21,aggregate-.129*edge*edge);
          texel.rgb=vec3(mix(.35,.85+aggregate*.55,coverage));
        }
        if(uBackdrop>1.5){
          vec3 sky=texel.rgb*vColor.rgb;
          if(uBackdrop>2.5){
            float gray=dot(sky,vec3(.28,.56,.16));
            sky=mix(vec3(gray)*vec3(.89,.97,1.06),uFog,.52);
          }
          gl_FragColor=vec4(sky,uAlpha);return;
        }
        if(uBackdrop>.5){
          vec3 backdrop=texel.rgb*vColor.rgb*mix(.19,.96,uDay);
          if(uWet>.5){
            float cloud=dot(backdrop,vec3(.28,.56,.16));
            backdrop=mix(backdrop,cloud*vec3(.71,.79,.90),.77);
          }
          float mist=tile>=14.&&tile<=16.?1.-smoothstep(0.,.26,vSurface.y):0.;
          gl_FragColor=vec4(mix(backdrop,uFog,uFogEnd<250.?1.:mix(.24,.78,uWet)*(1.-mist)+mist),uAlpha);return;
        }
        if(f>=1.){if(vSurface.z<-19.5&&vSurface.z>-20.5)discard;gl_FragColor=vec4(uFog,uAlpha);return;}
        vec3 n=normalize(vNormal);float sun=max(0.,dot(n,normalize(vec3(-.35,.85,.4))));
        float daylight=uDay*(1.-uTunnel*.85),light=mix(.105+sun*.089,.48+sun*.52,daylight)*(1.-uWet*daylight*.14);
        // Both faces of crossed foliage share the same crown and root lighting.
        if(foliage)light=mix(.25,1.12,daylight)*mix(.49,1.,smoothstep(.02,.73,vSurface.y))*(1.-uWet*.12);
        vec3 moon=mix(vec3(.73,.91,1.23),vec3(1.),daylight);
        if(tile==0.)light*=1.+dot(slope,vec2(.28,-.38));
        if(uWeather.y==1.&&!foliage&&abs(n.y)>.61)light*=1.-sunOcclusion(vWorld)*.42;
        float headlights=0.;
        if(daylight<.999&&uHeadlights>.5)headlights=headlightBeam(vWorld,uCar,uForward,uCarSlope);
        if(uTerrain>.5){
          vec3 c=vColor.rgb*texel.rgb*(moon*light+headlights*(1.-daylight)*1.48);
          gl_FragColor=vec4(mix(c+scatter(vWorld),uFog,f),uAlpha);return;
        }
        float street=0.;
        if(daylight<.999){
          if(uRivalLights>.5)headlights=max(headlights,headlightBeam(vWorld,uRivalCar,uRivalForward,uRivalSlope));
          for(int i=0;i<3;i++){
            if(uNetCars[i].w>.5)headlights=max(headlights,headlightBeam(vWorld,uNetCars[i].xyz,uNetForward[i],uNetSlopes[i]));
          }
          headlights*=(1.-daylight)*(foliage?1.28:1.5);
          for(int i=0;i<3;i++){float falloff=max(0.,1.-length(vWorld.xz-uStreetLights[i].xz)/17.);street+=falloff*falloff*uStreetLights[i].w*(1.-daylight)*(1.-smoothstep(3.,10.,abs(vWorld.y-uStreetLights[i].y)));}
        }
        if(foliage){
          f=max(f,.23*smoothstep(40.,330.,distance(vWorld.xz,uEye.xz)));
          vec3 leaves=texel.rgb*vColor.rgb*(moon*light+min(1.1,headlights)+street*vec3(1.28,1.03,.71));
          gl_FragColor=vec4(mix(leaves+scatter(vWorld),uFog,f),uAlpha);return;
        }
        float grain=tile<0.&&abs(n.y)>.7?.96+hashRain(floor(vWorld.xz*13.))*.08:1.;
        float lamp=1.;if(vColor.a>.8&&vColor.r>.6&&vColor.g>.6&&vColor.b>.5)lamp=uLampState;
        float brake=1.;if(vColor.a>.8&&vColor.r>.6&&vColor.g<.2)brake=.55+uBrake*.65;
        vec3 base=vColor.rgb*texel.rgb;float kind=floor(-vSurface.z+.5);
        if(uVehicle>.5){grain=1.;if(kind==2.||kind==8.)base=uVehiclePaint;if(kind==7.)base=uWheelColor;if(kind==8.&&uCarbon>.5){float weave=mod(floor(vSurface.x*100.)+floor(vSurface.y*100.),2.);base=mix(vec3(.055,.065,.08),vec3(.075,.085,.10),weave);}}
        vec3 lit=base*(moon*light+street*vec3(1.28,1.03,.71)+headlights*vec3(.94,.98,1.04))*grain;
        if(tile==13.||paint||tile==21.)lit+=base*min(headlights,.9)*.18;
        if(uVehicle<.5&&headlights>0.){
          // Compress the highlights on pale walls without dimming the asphalt.
          vec3 peak=max(lit-.68,vec3(0.));
          lit=min(lit,vec3(.68))+peak/(1.+peak*3.);
        }
        vec3 c=mix(lit,base*1.35*brake,max(0.,vColor.a)*lamp);float opacity=uAlpha;
        // Asphalt stores canopy exposure in negative emission. Soft shadows stay fixed
        // in world space and fade away in rain, tunnels and after sunset.
        if(tile==0.&&vColor.a<0.){
          float edge=abs(vSurface.x-1.325)/1.325;
          float wheel=abs(fract(vSurface.x/1.325)-.5);
          float wear=1.-smoothstep(.018,.108,abs(wheel-.17));
          float patches=sin(vSurface.y*.62+vSurface.x*2.3);
          c*=1.-.26*smoothstep(.75,1.,edge)-(.105+.045*patches)*wear+.036*patches;
          c+=vec3(.032,.043,.065)*(1.-daylight)*(1.-uTunnel);
          if(daylight>.2&&uAtlasReady>.5){
            vec2 uv=fract(vWorld.xz*.046);
            vec2 maskCell=vec2(${TRACKSIDE_TILES.canopy%8}.,${Math.floor(TRACKSIDE_TILES.canopy/8)}.);
            float shadow=1.-texture2D(uAtlas,(maskCell*256.+8.+uv*240.)/2048.).r;
            float reach=.57+.35*sin(vSurface.y*.71+vSurface.x*1.3)+edge*.39;
            c*=1.-vec3(.44,.38,.28)*shadow*reach*(-vColor.a)*daylight*(1.-uWet*.8)*(uWeather.y==1.?.35:1.);
          }
        }
        if(vSurface.z<-19.5&&vSurface.z>-20.5){
          float across=(vSurface.x-.5)*4.;
          opacity*=exp(-across*across)*(1.-smoothstep(.88,1.,vSurface.y));
        }
        if(uWet>.5&&uTunnel<.99&&tile==0.&&abs(n.y)>.65){
          vec3 toEye=uEye-vWorld;
          float eyeDistance=length(toEye);
          vec3 view=toEye/max(.001,eyeDistance);
          vec2 road=vSurface.xy;
          float grazing=pow(1.-clamp(abs(dot(n,view)),0.,1.),2.);
          // Two scales of existing pavement luminance break up reflections
          // along the wheel paths and collect water on the shoulders.
          float pavementMask=texture2D(uPavement,road*vec2(.24,.16)).g;
          float meander=sin(road.y*1.71+road.x*3.6)+sin(road.x*10.-road.y*1.22)*.62;
          float edge=smoothstep(.78,1.,abs(road.x-1.325)/1.325);
          float pool=smoothstep(.05,.96,meander*.6+(pavementMask-.23)*1.75+edge*.57);
          float water=(.51+.49*pool)*(1.-uTunnel);
          float ripple=0.;
          float nearRoad=1.-smoothstep(12.,32.,eyeDistance);
          if(nearRoad>.01&&uWeather.x>.5){
            vec2 grid=vWorld.xz*2.6;
            vec2 cell=floor(grid);
            float seed=hashRain(cell);
            float phase=fract(uWeatherTime*(1.5+seed)+seed*13.);
            vec2 center=.32+.34*vec2(seed,hashRain(cell+8.));
            float ring=abs(length(fract(grid)-center)-phase*.30);
            ripple=(1.-smoothstep(.009,.041,ring))*max(0.,1.-phase*1.55)*nearRoad;
          }
          vec2 rough=slope*(.35-.25*pool)+ripple*.027;
          vec3 wetNormal=normalize(vec3(rough.x,0.,rough.y)+n*sign(n.y));
          vec3 ray=reflect(-view,wetNormal);
          vec2 lookup=vec2(atan(ray.z,ray.x)/6.2831853+.5,.526-asin(clamp(ray.y,-1.,1.))*.49);
          vec3 reflectedSky=mix(uFog,texture2D(uCourseSky,lookup).rgb*mix(.145,.91,uDay),uCourseSkyReady);
          if(uWeather.y==2.){
            vec2 screen=gl_FragCoord.xy*uWeather.zw;
            vec4 scenery=texture2D(uWeatherMap,screen+rough*vec2(.11,.66));
            reflectedSky=mix(reflectedSky,scenery.rgb,scenery.a*.86*(1.-smoothstep(18.,57.,eyeDistance)));
          }
          float polish=clamp(water*(.22+grazing*.68+pool*.14),0.,.87);
          c=mix(c*(1.-water*.29),reflectedSky,polish);
          c+=vec3(.74,.8,.98)*pow(max(0.,ray.y),3.)*water*.23*daylight;
          float streak=.88+.12*sin(road.y*42.+road.x*8.);
          c+=vec3(.72,.84,1.)*headlights*water*(.08+grazing*.18)*streak;
          float tail=0.;
          if(uWeather.x>.5)tail=rearReflection(uCar,uForward);
          if(uRivalLights>.5)tail=rearReflection(uRivalCar,uRivalForward);
          for(int i=0;i<3;i++)if(uNetCars[i].w>.5)tail+=rearReflection(uNetCars[i].xyz,uNetForward[i]);
          c+=vec3(.68,.072,.045)*tail*(.19+water*.81)*(.36+grazing*.64)*(1.-daylight*.47)*streak;
          for(int i=0;i<3;i++){
            vec3 toLamp=normalize(uStreetLights[i].xyz+vec3(0.,5.8,0.)-vWorld);
            float glint=pow(max(0.,dot(ray,toLamp)),46.);
            c+=vec3(1.,.78,.46)*glint*uStreetLights[i].w*water*(1.-daylight*.65);
          }
          #ifdef ROUTE_EXTRAS
          c+=vec3(.31,.40,.50)*ripple*(.22+headlights*.31+daylight*.24)*.44;
          #else
          c+=vec3(.31,.40,.50)*ripple*(.22+headlights*.31+daylight*.24)*(.30+pool*.70);
          #endif
        }
        if(uVehicle>.5){vec3 view=normalize(uEye-vWorld),h=normalize(view+normalize(vec3(-.35,.85,.4)));float fresnel=pow(1.-abs(dot(n,view)),4.),shine=pow(max(0.,dot(n,h)),kind==4.?70.:100.);float visibility=mix(.075,1.,daylight)+headlights*.22;
         if(kind==2.||kind==8.||kind==7.||kind==4.)c+=vec3(.66,.80,1.)*(fresnel*(.18+uWet*.07)+shine*(.38+uWet*.24))*visibility;
         if(kind==3.){c=base*mix(.09,.35,daylight)+mix(vec3(.16,.22,.31),vec3(.53,.67,.8),max(0.,n.y))*(.25+fresnel*.5)*visibility;opacity*=vSurface.w;}
         if(uWet>.5&&uCourseSkyReady>.5&&(kind==2.||kind==3.||kind==8.)){
           vec3 reflected=reflect(-view,n);
           vec2 skyUv=vec2(atan(reflected.z,reflected.x)/6.2831853+.5,.526-abs(reflected.y)*.52);
           vec3 skyPaint=texture2D(uCourseSky,skyUv).rgb*mix(.24,.94,daylight);
           c=mix(c,skyPaint,(kind==3.?.45:.11)+.37*fresnel);
         }
        }
        if(uDay<.5&&((tile>=5.&&tile<=10.)||tile==17.)){float window=smoothstep(.33,.84,texel.r)*smoothstep(.29,.67,texel.g);c+=texel.rgb*window*.78;}
        gl_FragColor=vec4(mix(c+scatter(vWorld),uFog,f),opacity);}`;
    const compile=(type,src)=>{const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;};
    const vs=compile(gl.VERTEX_SHADER,vertex),fs=compile(gl.FRAGMENT_SHADER,fragment);
    this.program=gl.createProgram();gl.attachShader(this.program,vs);gl.attachShader(this.program,fs);gl.linkProgram(this.program);gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));gl.useProgram(this.program);
    this.attrs={};for(const name of ['aPos','aNormal','aColor','aSurface'])this.attrs[name]=gl.getAttribLocation(this.program,name);
    this.uniforms={};for(const name of ['uCarSlope','uRivalSlope','uNetSlopes','uTerrain','uModel','uView','uProjection','uFog','uEye','uDay','uAlpha','uFogStart','uFogEnd','uFogFromCar','uCar','uForward','uHeadlights','uRivalCar','uRivalForward','uRivalLights','uLampState','uBrake','uNetCars[0]','uNetForward[0]'])this.uniforms[name]=gl.getUniformLocation(this.program,name);
    for(const name of ['uAtlas','uAtlasReady','uCourseSky','uCourseSkyReady','uTunnel','uBackdrop','uStreetLights[0]','uFoliageFade'])this.uniforms[name]=gl.getUniformLocation(this.program,name);
    for(const name of ['uVehicle','uCarbon','uVehiclePaint','uWheelColor','uWet','uWeatherTime','uRoadEffects','uRoadEffectsReady'])this.uniforms[name]=gl.getUniformLocation(this.program,name);
    this.uniforms.uMaterials=gl.getUniformLocation(this.program,'uMaterials');
    for(const name of ['uWeather','uWeatherOrigin','uShadowCast'])this.uniforms[name]=gl.getUniformLocation(this.program,name);
    gl.uniform1i(gl.getUniformLocation(this.program,'uWeatherMap'),2);
    gl.uniform1i(gl.getUniformLocation(this.program,'uPavement'),6);
    gl.uniform1i(gl.getUniformLocation(this.program,'uLandscape'),7);
    gl.uniform1i(this.uniforms.uCourseSky,4);
    if(key)gl.uniform1i(this.uniforms.uRoadEffects,5);
    this.scenePrograms.set(key,{program:this.program,attrs:this.attrs,uniforms:this.uniforms});
  }

  get atlas(){return this.materials.base;}
  selectCourseSky(profile){
    if(this.courseSkyProfile===profile)return;
    this.courseSkyProfile=profile;
    this.courseSkyLoaded=false;
    const img=new Image();
    img.onload=()=>{
      if(this.courseSkyProfile!==profile)return;
      const gl=this.gl;
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D,this.courseSkyTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
      if((img.width&(img.width-1))===0&&(img.height&(img.height-1))===0)gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
      else gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0);
      this.courseSkyLoaded=true;
    };
    const pack=profile==='nightrain'?4:3;
    const original=new URL(`../assets/touge_city_assets_part${pack}/textures/sky/sky_${profile}_equirect.jpg`,import.meta.url).href;
    if(profile==='rain'||profile==='nightrain'){
      img.onerror=()=>{img.onerror=null;img.src=original;};
      img.src=new URL('../assets/environment/storm.webp',import.meta.url).href;
    }else img.src=original;
  }
  buildBossMeshes(){
    const light=hex=>[...rgb(hex).slice(0,3),1],ring=(g,color,vertical=false,y=.1)=>{
      for(let i=0;i<48;i++){const a=i/48*Math.PI*2,b=(i+1)/48*Math.PI*2;
        const point=(t,scale)=>vertical?V(Math.cos(t)*1.5*scale,1.15+Math.sin(t)*1.35*scale,0):V(Math.cos(t)*1.48*scale,y,Math.sin(t)*2.65*scale);
        g.quad(point(a,.97),point(b,.97),point(b,1.03),point(a,1.03),light(color));
      }
    };
    const trail=new Geometry();
    for(const x of [-.65,.65])for(const [width,color] of [[.48,'#292415'],[.31,'#51472a'],[.17,'#b9a769'],[.065,'#fff9e5']]){
      trail.surface(V(x-width,.13,0),V(x+width,.13,0),V(x+width*.8,.13,-2.8),V(x-width*.8,.13,-2.8),-20,undefined,light(color),-20);
      trail.surface(V(x-width,.42,0),V(x+width,.42,0),V(x+width*.65,.30,-2.8),V(x-width*.65,.30,-2.8),-20,undefined,light(color),-20);
    }
    this.bossLightTrail=trail.upload(this.gl);
    const divine=new Geometry();ring(divine,'#fff5c7',true);ring(divine,'#ffffff',false,.2);ring(divine,'#e5c986',false,1.7);
    for(let i=0;i<18;i++){const a=i/18*Math.PI*2,x=Math.cos(a)*1.5,z=Math.sin(a)*2.5;divine.triangle(V(x-.09,.2,z),V(x+.09,.2,z),V(x,2.3+(i%3)*.17,z),light(i%3?'#fff4d5':'#ffffff'));}
    this.bossDivine=divine.upload(this.gl);
    const flow=new Geometry();ring(flow,'#ffe282',false,.1);ring(flow,'#76aaff',false,1.8);
    for(let i=0;i<24;i++){const a=i/24*Math.PI*2,b=(i+1)/24*Math.PI*2;flow.triangle(V(Math.cos(a)*1.45,.1,Math.sin(a)*2.6),V(Math.cos(b)*1.45,.1,Math.sin(b)*2.6),V(Math.cos(a)*1.25,1.6+(i%3)*.3,Math.sin(a)*2.25),light(i%3?'#639aff':'#ffe282'));}this.bossFlow=flow.upload(this.gl);
    const crimson=new Geometry();ring(crimson,'#ff657b',false,.1);ring(crimson,'#ff859b',true);
    for(let i=0;i<30;i++){const a=i/30*Math.PI*2,b=(i+1)/30*Math.PI*2,c=light(i%3?'#ff345b':'#ffd2de');crimson.triangle(V(Math.cos(a)*1.4,.05,Math.sin(a)*2.55),V(Math.cos(b)*1.4,.05,Math.sin(b)*2.55),V(Math.cos(a)*1.2,1.7+i%4*.25,Math.sin(a)*2.3),c);}
    this.bossCrimson=crimson.upload(this.gl);
    const sparks=new Geometry();for(let i=0;i<22;i++){const a=i*2.39996,x=Math.cos(a)*(1.4+(i%4)*.12),z=Math.sin(a)*(2.4+(i%3)*.12),y=.35+(i%7)*.27,s=.035+(i%3)*.015;sparks.quad(V(x-s,y,z),V(x,y+s*2,z),V(x+s,y,z),V(x,y-s*2,z),light('#ffe3e9'));}
    this.bossSparks=sparks.upload(this.gl);
  }
  drawBoss(r,q,angle){
    const boss=r.boss;if(!boss)return;const gl=this.gl,still=this.reducedMotion?.matches,clock=still?0:r.elapsed;
    gl.depthMask(false);gl.uniform1f(this.uniforms.uLampState,1);gl.uniform1f(this.uniforms.uBrake,1);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    if(boss.id==='shinji-campaign'&&boss.ray>0){
      const strength=Math.min(1,boss.ray/.25),segments=still?3:9;
      for(let i=0;i<segments;i++){
        const old=worldAt(this.track,Math.max(0,r.rivalS-1.8-i*2.4),r.rivalLateral);
        this.draw(this.bossLightTrail,transform(old.x,old.y+.035,old.z,old.heading+r.rivalYaw*.35),strength*(still ? .12 : .5)*(1-i/segments)**1.4);
      }
      if(!still){
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        for(let i=3;i>=1;i--){
          const old=worldAt(this.track,r.rivalS-i*1.1,r.rivalLateral);
          this.drawCar('rival-'+r.rival.id,transform(old.x,old.y+.04,old.z,old.heading+r.rivalYaw),{s:r.rivalS,steer:r.rivalSteer},strength*(.10-i*.022));
        }
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
      }
    }
    if(boss.id==='takumi-project'){
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      if(boss.blur>.02&&!still){
        // Local afterimages of this rival only; the road, braking markers and HUD stay sharp.
        for(let i=4;i>=1;i--){const old=worldAt(this.track,r.rivalS-i*1.6,r.rivalLateral);this.drawCar('rival-'+r.rival.id,transform(old.x,old.y+.05,old.z,old.heading+r.rivalYaw),{s:r.rivalS,steer:r.rivalSteer},boss.blur*(.13-i*.022));}
        for(const side of [-1,1])this.drawCar('rival-'+r.rival.id,transform(q.x+Math.cos(angle)*side*.09,q.y+.04,q.z-Math.sin(angle)*side*.09,angle),{s:r.rivalS,steer:r.rivalSteer},boss.blur*.08);
      }
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
      if(boss.wings>0)this.draw(this.focusAuras.drift,transform(q.x,q.y+.08,q.z,angle),still?.18:.55*Math.min(1,boss.wings/.4));
    }
    if(boss.id==='keisuke-project'&&boss.flow>0){this.draw(this.bossFlow,transform(q.x,q.y+.1,q.z,angle),.4*Math.min(1,boss.flow/.4));this.draw(this.bossSparks,transform(q.x,q.y,q.z,angle+clock*.45),.38);}
    if(boss.id==='beckenbauer'){this.draw(this.bossDivine,transform(q.x,q.y+.07,q.z,angle),.48);this.draw(this.bossDivine,transform(q.x,q.y+.07,q.z,angle,1.13),.09);this.draw(this.bossSparks,transform(q.x,q.y,q.z,angle+clock*.4),.38);}
    if(boss.id==='kanata-final'&&boss.enraged){const pulse=still?1:.92+Math.sin(clock*5)*.08;this.draw(this.bossCrimson,transform(q.x,q.y+.08,q.z,angle),pulse*(boss.boost>0?.50:.34));this.draw(this.bossSparks,transform(q.x,q.y,q.z,angle+clock*.7),pulse*.44);}
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
  }
  buildMenuScene(){
    const gl=this.gl,g=new Geometry(),hills=new Geometry(),lights=new Geometry();
    // A separate overlook leaves the race geometry and collision corridors untouched.
    const sky=(tile,tint)=>{
      const mesh=new Geometry();
      mesh.surface(V(-2200,-600,-1400),V(2200,-600,-1400),V(2200,1500,-1400),V(-2200,1500,-1400),tile,undefined,tint);
      return mesh.upload(gl);
    };
    this.menuSky=sky(TEXTURES.sky_sunset,[1,1,1,0]);
    this.menuClouds=sky(TEXTURES.sky_day,[.62,.72,.81,0]);
    for(let layer=0;layer<4;layer++){
      const z=-1000+layer*205,step=60,colors=['#9aa9ba','#718b9e','#496979','#294c55'],height=x=>70-layer*38+(70-layer*14)*Math.sin(x/500+layer*.9)+(16-layer*2)*Math.sin(x/170+layer*1.3)+5*Math.cos(x/90+layer);
      let a=V(-2800,height(-2800),z);
      for(let i=1;i<=95;i++){const x=-2800+i*step,b=V(x,height(x),z);hills.quad(V(a[0],-280,a[2]),V(b[0],-280,b[2]),b,a,colors[layer]);a=b;}
    }
    this.menuHills=hills.upload(gl);
    g.surface(V(-80,-.005,-45),V(80,-.005,-45),V(80,-.005,60),V(-80,-.005,60),TEXTURES.asphalt,[[0,0],[32,0],[32,21],[0,21]],[1.1,1.1,1.1,0]);
    g.surface(V(-80,-.01,-45),V(80,-.01,-45),V(120,-75,-110),V(-130,-75,-110),TEXTURES.rock_cliff,[[0,0],[12,0],[12,8],[0,8]],[.6,.7,.6,0]);
    // Parking marks and the low concrete edge of the viewing point.
    for(let i=-3;i<5;i++)g.box((i+.5)*3.9,.006,-.3,.07,.012,7.9,'#a3a8ac');
    g.box(0,.009,-4.25,36,.018,.09,'#a3a8ac');
    g.box(0,.20,-10,140,.40,.8,'#666e74');
    for(let x=-64;x<=68;x+=4){g.box(x,.9,-10,.11,1.45,.11,'#687785');g.box(x,1.4,-10,4.15,.16,.13,'#93a0ab');g.box(x,1.05,-10,4.15,.10,.12,'#81909b');}
    for(const x of [-16,3]){
      g.box(x,2.85,-7,.15,5.7,.15,'#39434b');g.box(x-.65,5.7,-7,1.5,.12,.16,'#39434b');
      g.box(x-1.18,5.6,-7,.64,.09,.36,[1,.72,.36,1]);
      for(let i=0;i<24;i++){const a=i/24*Math.PI*2,b=(i+1)/24*Math.PI*2;lights.triangle(V(x-1.1,.025,-6),V(x-1.1+Math.cos(a)*4.8,.025,-6+Math.sin(a)*4),V(x-1.1+Math.cos(b)*4.8,.025,-6+Math.sin(b)*4),[.91,.78,.58,1]);}
    }
    for(const [x,z,h]of [[-27,-8,10],[-34,-12,13],[24,-16,14],[30,-18,17],[-42,-22,18],[39,-24,18]]){
      g.box(x,h*.36,z,.52,h*.72,.52,'#45494a');
      for(let i=0;i<4;i++)g.cone(x,h*(.18+i*.16),z,h*(.25-i*.045),h*.45,i%2?'#253d40':'#2b4245',9);
    }
    // A few lights on the distant mountain road, below the horizon.
    for(let i=0;i<35;i++){const x=-150+i*11,z=-155+Math.sin(i*.28)*16,y=-15+Math.sin(i*.19)*6;g.box(x,y,z,.24,.20,.24,[.94,.79,.55,1]);}
    this.menuGround=g.upload(gl);this.menuLightPools=lights.upload(gl);
  }
  refreshOverlook(){
    this.overlook=chooseOverlook(this.overlook);
    const decor=new Geometry();
    buildOverlookDecor(decor,this.overlook);
    if(this.menuDecor)this.gl.deleteBuffer(this.menuDecor.buffer);
    this.menuDecor=decor.upload(this.gl);
    this.boundBuffer=null;
  }
  renderMenu(mode,w,h){
    const gl=this.gl,u=this.uniforms,mobile=w/h<.85,garage=mode==='garage',workshop=mode==='workshop',mainMenu=mode==='menu';
    const starter=mode==='starter';
    const dealership=mode==='shop'&&this.shopSection==='dealer',collection=mode==='collection',showroom=dealership||collection,indoors=garage||workshop||showroom;
    if(mainMenu&&!this.overlook)this.refreshOverlook();
    const weather=mainMenu?this.overlook.weather:null,wet=weather?.id==='rain',cloudy=weather&&weather.id!=='clear';
    let garageModels;
    if((garage||workshop)&&this.environmentDetail>0){
      this.garageModels??=new Map();
      const load=(name,scale,offset)=>{
        if(!this.garageModels.has(name)){
          const model=new StaticSceneModel(gl,sceneryModel(5,name),scale,offset);
          this.garageModels.set(name,model);
          model.load().then(()=>{this.boundBuffer=null;});
        }
        return this.garageModels.get(name);
      };
      const room=load(workshop?'garage_room_tuning':'garage_room_day',1.8);
      const shared=GARAGE_FIXTURES.map(([name,scale,offset])=>load(name,scale,offset));
      const equipment=workshop&&this.environmentDetail===2?WORKSHOP_FIXTURES.map(([name,scale,offset])=>load(name,scale,offset)):[];
      if(room.status==='ready')garageModels=[room,...shared,...equipment];
    }
    const drift=this.reducedMotion?.matches?0:Math.sin(this.time*.08)*.24;
    const zoom=collection?this.collectionZoom||1:1;
    const eye=starter?[0,3.45,12.4]:garageModels?(mobile?[3.7,2.8,8.1]:[6.4+drift,2.8,7.5-drift]):showroom?(mobile?[10.8,3.3,14]:[7.5,2.6,9.4]).map(value=>value/zoom):mobile?(workshop?[8.5,3.4,12.3]:mainMenu?[8.5,3.5,15]:[9.5,3.8,13.8]):mainMenu?[8.5+drift,2.9,11.7-drift]:[8.4+drift,2.65,10.8-drift];
    const target=starter?[0,.65,0]:garageModels?[0,1.15,0]:showroom?[0,.65,0]:mobile?(workshop?[0,.4,.3]:mainMenu?[.4,1.6,1]:[-.2,1.8,.3]):mainMenu?[-2,.85,1.35]:[workshop?2.5:garage?0:-3.1,.95,1.35];
    this.eye=eye;this.target=target;
    // Keep all three parking spaces in frame at the same horizontal angle on any screen.
    const fov=starter?2*Math.atan(Math.tan(31*Math.PI/180)*h/w):(garageModels?(mobile?64:47):(mobile?49:38))*Math.PI/180;
    const view=lookAt(eye,target),projection=perspective(fov,w/h,.15,4000);
    gl.uniformMatrix4fv(u.uView,false,view);gl.uniformMatrix4fv(u.uProjection,false,projection);
    gl.uniform1f(u.uWet,wet?1:0);gl.uniform1f(u.uWeatherTime,this.reducedMotion?.matches?0:this.time%2048);
    gl.uniform3fv(u.uFog,weather?.fog??[.39,.48,.58]);gl.uniform3fv(u.uEye,eye);gl.uniform1f(u.uDay,weather?.day??.9);gl.uniform1f(u.uTunnel,0);
    gl.uniform4fv(u['uStreetLights[0]'],cloudy?OVERLOOK_LAMPS:NO_LIGHTS);gl.uniform1f(u.uFogStart,weather?.near??240);gl.uniform1f(u.uFogEnd,weather?.far??1800);gl.uniform1f(u.uFogFromCar,0);
    gl.uniform3fv(u.uCar,mainMenu?OVERLOOK_CAR:[0,0,0]);gl.uniform2fv(u.uForward,mainMenu?[Math.sin(OVERLOOK_HEADING),Math.cos(OVERLOOK_HEADING)]:[0,1]);
    gl.uniform1f(u.uCarSlope,0);gl.uniform1f(u.uHeadlights,1);gl.uniform1f(u.uRivalLights,0);
    gl.uniform4fv(u['uNetCars[0]'],NO_LIGHTS);gl.uniform2fv(u['uNetForward[0]'],new Float32Array(6));gl.uniform1f(u.uLampState,1);gl.uniform1f(u.uBrake,0);
    if(indoors){
      if(garageModels){
        for(const model of garageModels){
          const stats=model.draw(view,projection,eye);
          this.stats.drawCalls+=stats.drawCalls;
          this.stats.vertices+=stats.vertices;
        }
        gl.useProgram(this.program);
        this.boundBuffer=null;
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.atlas);gl.activeTexture(gl.TEXTURE0);
      }else{
        const key=showroom?'dealerRoom':'garageRoom';
        this[key]??=this.buildCarRoom(showroom);
        this.draw(this[key]);
      }
      const angle=collection?this.collectionAngle||0:dealership?.23:0;
      const floor=garageModels ? .446 : 0;
      this.draw(this.shadow,transform(0,floor,0,angle),.4);
      this.drawCar(this.car.id,transform(0,floor+.035,0,angle),{headlights:false});
      return;
    }
    gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.uniform1f(u.uBackdrop,cloudy?3:2);
    this.draw(cloudy?this.menuClouds:this.menuSky);
    if(!cloudy){
      this.draw(this.moon,transform(-900,180,-1000,.73,1.65),.025);
      this.draw(this.moon,transform(-900,180,-1000,.73,1.25),.055);
      this.draw(this.moon,transform(-900,180,-1000,.73,.85));
    }
    gl.uniform1f(u.uBackdrop,0);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);
    this.draw(this.menuHills);this.draw(this.menuGround);
    if(starter){
      for(const [index,car] of STARTER_CARS.entries()){
        const x=(index-1)*3.9,angle=.37;
        this.draw(this.shadow,transform(x,0,0,angle),.42);
        this.drawCar(car.id,transform(x,.035,0,angle),{headlights:car.id===this.starterSelection});
      }
      return;
    }
    if(mainMenu)this.draw(this.menuDecor);
    const [x,y,z]=mainMenu?OVERLOOK_CAR:[0,0,0],heading=mainMenu?OVERLOOK_HEADING:0;
    this.draw(this.shadow,transform(x,y,z,heading),.4);
    this.drawCar(this.car.id,transform(x,y+.035,z,heading),{headlights:true});
    gl.depthMask(false);this.draw(this.menuLightPools,identity(),cloudy?.18:.12);gl.depthMask(true);
  }
  buildCarRoom(dealership){
    const g=new Geometry();
    g.box(0,-.12,0,50,.24,46,dealership?'#454c57':'#41464d');
    g.box(0,4,-11,50,8,.32,dealership?'#abb4c4':'#606975');
    g.box(-15,4,0,.30,8,36,'#717987');
    g.box(0,8,0,50,.3,46,'#353c47');
    for(let x=-12;x<=15;x+=5){
      g.box(x,3,-10.73,.25,6,.35,'#242a32');
      g.box(x,5.2,-10.72,.10,3.0,.10,[.76,.83,.98,1]);
      g.box(x,7.77,-1,2.3,.07,.18,[.8,.87,1,1]);
    }
    if(dealership){
      for(const side of [-1,1])g.box(side*3.85,.012,0,.045,.02,10,'#81909f');
      g.box(0,.012,-5,7.7,.018,.045,'#81909f');
      g.box(0,1.35,-10.69,36,.075,.08,'#496180');
    }else{
      g.box(-4,.96,-9.6,6.5,.20,1.15,'#bcb8ad');
      for(const x of [-7,-1])g.box(x,.47,-9.6,.22,.94,1.1,'#252c32');
      g.box(-4,2.25,-10.75,5.1,1.8,.13,'#424951');
      for(let i=0;i<13;i++){
        const x=-6.2+i*.36,y=1.83+(i%3)*.23;
        g.box(x,y,-10.64,.07,.53,.065,'#d0d1ce');
        g.box(x,y+.26,-10.61,.17,.10,.085,i%3?'#9ea7ac':'#d08348');
      }
      g.box(2,.65,-9.8,2.8,1.3,.95,'#a23e31');
      for(let y=.25;y<1.25;y+=.23)g.box(2,y,-9.29,2.55,.03,.07,'#d1c8bd');
      for(const x of [7,8.7])for(const z of [-9.1,-7.95])g.cylinderX(x,.56,z,.54,.38,'#202429',12);
      for(const x of [-4.2,4.2])g.box(x,.012,.5,.09,.02,8.4,'#b29150');
    }
    this.boundBuffer=null;
    return g.upload(this.gl);
  }
  setCar(car){this.car=car;this.prepareCar(car);}
  prepareCar(car) {this.meshLooks??={};const key=car.id,look=appearanceKey(car);if(!this.cars[key]||this.meshLooks[key]!==look){if(this.cars[key])this.gl.deleteBuffer?.(this.cars[key].buffer);this.cars[key]=meshCar(this.gl,car.color,car.id,car.build);this.meshLooks[key]=look;}}
  selectStarter(id){
    if(!id)for(const car of STARTER_CARS)this.prepareCar(car);
    this.starterSelection=id;
  }
  drawCar(key,model,pose={},alpha=1){const mesh=this.cars[key];if(!mesh)return;const assets=this.vehicleModels;if(assets&&ORIGINAL_CARS.has(mesh.vehicle.id)){const status=assets.statusFor(mesh.vehicle.id);if(status==='idle')assets.load(mesh.vehicle.id).then(()=>{this.boundBuffer=null;});if(status==='ready'){assets.draw(this,key,mesh.vehicle,model,pose,alpha);return;}}this.draw(mesh,model,alpha);}
  setNetworkPlayers(players){
    this.meshLooks??={};const keep=new Set();for(const p of players){const base=CARS.find(c=>c.id===p.car);if(!base)continue;const car=applyBuild(base,p.build),key='network-'+(p.id||car.id),look=appearanceKey(car);keep.add(key);
      if(!this.cars[key]||this.meshLooks[key]!==look){if(this.cars[key])this.gl.deleteBuffer?.(this.cars[key].buffer);this.cars[key]=meshCar(this.gl,car.color,car.id,car.build);this.meshLooks[key]=look;}
    }
    for(const key of this.networkKeys||[])if(!keep.has(key)&&!CARS.some(c=>key==='network-'+c.id)){this.gl.deleteBuffer?.(this.cars[key]?.buffer);this.vehicleModels?.forget(key);delete this.cars[key];delete this.meshLooks[key];}this.networkKeys=keep;
  }
  setRival(rival){this.rival=rival;const key='rival-'+rival.id;if(!this.cars[key])this.cars[key]=meshCar(this.gl,rival.color,rival.car);}
  async prepareScenery(){
    if(!this.track)return;
    const {track}=this;
    this.layoutRequests??=new Map();
    if(!this.layoutRequests.has(track.id)){
      const outbound=track.roundTrip?.outbound||track;
      const request=fetch(layoutUrl(track.id),{signal:AbortSignal.timeout(3500)}).then(async response=>response.ok?readTrackLayout(await response.json(),outbound.forward||outbound):null)
        .catch(()=>{this.layoutRequests.delete(track.id);return null;});
      this.layoutRequests.set(track.id,request);
    }
    const layout=await this.layoutRequests.get(track.id);
    if(layout&&this.track===track&&this.trackLayout!==layout){
      if(this.detailedScenery||layout.fills.length)this.setTrack(track,layout);
      else this.trackLayout=layout;
    }
  }
  setTrack(route,layout=this.track?.id===route.id?this.trackLayout:null) {
    this.materials?.select(this.textureLevel??this.environmentDetail);
    this.track=route;const gl=this.gl;
    // Build terrain and authored props in the editor's original coordinates.
    // Only the driving frame, signs, gates and destination change direction.
    const duel=route.roundTrip,road=duel?{...duel.outbound,roundTripScenery:true}:route;
    const track=road.forward?{...road.forward,reverseScenery:true}:road;
    this.trackLayout=layout;
    this.clearRouteModels();
    for(const mesh of this.landmarkFallbacks?.values()||[])gl.deleteBuffer(mesh.buffer);
    this.landmarkFallbacks?.clear();
    this.resetTireMarks();
    if(this.puddleMesh)gl.deleteBuffer(this.puddleMesh.buffer);
    this.puddleMesh=null;
    if(this.scene)gl.deleteBuffer(this.scene.buffer);if(this.backdrop)gl.deleteBuffer(this.backdrop.buffer);
    const arrival=planFinishArea(road,{turnaround:!!duel&&road.id!==ROUND_TRIP_TRACK});
    const segments=arrival?.index??track.renderSegments??track.points.length-1;
    const g=new Geometry(),roadIndex=createRoadIndex(track);this.sceneryBounds=[];let seed=track.seed*11231;
    const spans=[];let spanStart=6,spanKind='road',sector=0,baseY=0;
    const layer=kind=>{const end=g.data.length/14;if(end>spanStart)spans.push({first:spanStart,count:end-spanStart,kind:spanKind,sector,baseY});spanStart=end;spanKind=kind;};
    const endChunk=()=>{layer(spanKind);sector++;};
    const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    const point=(p,l,y=0)=>V(p.x+Math.cos(p.heading)*l,p.y+y+roadBankHeight(track,p.curve,l),p.z-Math.sin(p.heading)*l);
    const strip=(a,b,l1,l2,y,color)=>{
      const p=point(a,l1,y),q=point(b,l1,y),r=point(b,l2,y),s=point(a,l2,y);
      if(y>=.015&&Math.abs(l2-l1)<.4){
        g.surface(p,q,r,s,-21,[[0,a.s/3],[0,b.s/3],[1,b.s/3],[1,a.s/3]],color);
      }else g.quad(p,q,r,s,color);
    };
    const ground=createTerrainField(track,roadIndex,{fills:layout?.fills,arrival}),detailed=this.detailedScenery===true;
    const farFoliage=new Geometry(),farSpans=[];
    const createScenery=()=>createEnvironment(track,g,roadIndex,this.sceneryBounds,{layer,ground,detailed,farFoliage,layout,arrival});
    const water=['atami','tsubaki','odawara','manazuru','ashinoko'].includes(track.id);
    const minY=Math.min(...track.points.map(p=>p.y))-(water?12:35);
    const minX=Math.min(...track.points.map(p=>p.x))-1500,maxX=Math.max(...track.points.map(p=>p.x))+1500,minZ=Math.min(...track.points.map(p=>p.z))-1500,maxZ=Math.max(...track.points.map(p=>p.z))+1500;
    if(water)g.surface(V(minX,minY,minZ),V(minX,minY,maxZ),V(maxX,minY,maxZ),V(maxX,minY,minZ),TEXTURES.water,[[0,0],[0,40],[40,40],[40,0]]);else g.quad(V(minX,minY,minZ),V(minX,minY,maxZ),V(maxX,minY,maxZ),V(maxX,minY,minZ),'#22372d');
    ground.build(g,(id,y)=>{layer('terrain');sector=-id-1;baseY=y;},TEXTURES.grass);
    layer('road');sector=0;baseY=0;
    const environment=this.environment=createScenery();
    for(let i=0;i<segments;i++) {
      const a=track.points[i],b=track.points[i+1];layer('road');baseY=a.y;
      for(const side of [-1,1]){strip(a,b,side*5.3,side*6.05,-.015,'#747972');g.quad(point(a,side*6.05,-.015),point(b,side*6.05,-.015),point(b,side*6.05,-.48),point(a,side*6.05,-.48),'#5f655f');}
      if(i%Math.max(1,Math.round(48/track.step))===0){const m=COMPLEMENT_MODELS.drainage_grille,c=Math.cos(a.heading),s=Math.sin(a.heading);for(const side of [-1,1]){const p=point(a,side*5.76,-.01);for(let k=0;k<m.data.length;k+=14){const d=m.data;g.data.push(p[0]+d[k]*c+d[k+2]*s,p[1]+d[k+1],p[2]-d[k]*s+d[k+2]*c,d[k+3]*c+d[k+5]*s,d[k+4],-d[k+3]*s+d[k+5]*c,...d.slice(k+6,k+14));}}}
      // Narrow vertical embankments cannot stretch over another hairpin.
      for(const side of [-1,1])g.quad(point(a,side*5.58,-.12),point(b,side*5.58,-.12),point(b,side*5.58,-4),point(a,side*5.58,-4),track.theme==='autumn'?'#5a5142':'#35453c');
      const zone=environmentZone(track.id,a.s/track.length),inside=environment.tunnels.some(t=>i>=t.first&&i<=t.last);
      const shade=inside?0:zone==='forest'?.94:zone==='orchard'?.62:.21;
      // A few resurfaced sections per kilometre. Follow the original road
      // coordinates in both directions without touching the scenery RNG.
      const repaired=(Math.imul(Math.floor(a.s/32)+track.seed,2654435761)>>>0)%13===0;
      const tone=inside?1.38:repaired?1.04:zone==='urban'?1.13:zone==='village'?1.28:1.22;
      const warm=zone==='coast'||environment.profile.tree==='autumn';
      const tint=warm?[tone*1.07,tone,tone*.93,-shade]:[tone,tone,tone,-shade];
      g.surface(point(a,-5.3),point(b,-5.3),point(b,5.3),point(a,5.3),TEXTURES.asphalt,[[0,a.s/5],[0,b.s/5],[2.65,b.s/5],[2.65,a.s/5]],tint);
      strip(a,b,-5.55,-5.3,.015,'#737771');strip(a,b,5.3,5.55,.015,'#737771');
      strip(a,b,-4.9,-4.78,.025,'#d0d2bb');strip(a,b,4.78,4.9,.025,'#d0d2bb');
      if(Math.abs(a.curve)>.005||zone==='coast'||inside)strip(a,b,-.085,.085,.03,'#eba13d');
      else if(i%Math.round(12/track.step)===0)strip(a,b,-.075,.075,.03,'#e2dfcf');
      if(road.reverse){
        const j=segments-1-i;
        const flip=p=>({...p,s:Math.max(0,track.length-p.s),heading:p.heading+Math.PI,curve:-p.curve});
        dressRoad(road,g,environment,point,strip,flip(b),flip(a),j,zone,inside);
      }else dressRoad(track,g,environment,point,strip,a,b,i,zone,inside);
      const firstFar=farFoliage.data.length/14;
      environment.step(i,a,b);
      if(farFoliage.data.length/14>firstFar)farSpans.push({first:firstFar,count:farFoliage.data.length/14-firstFar,kind:'foliage-far',sector,baseY});
      layer('road');
      if(!duel&&i===(road.reverse?0:segments-1))for(let k=0;k<12;k++)strip(a,b,-5.2+k*.87,-5.2+(k+1)*.87,.04,k%2?'#d1d2bd':'#171f22');
      if((i+1)%Math.max(1,Math.round(96/track.step))===0)endChunk();
    }
    if(road.reverse){
      for(const light of environment.lights)light.s=road.length-light.s;
      environment.landmarks=environment.landmarks.map(p=>({...p,s:road.length-p.s}));
      environment.tunnels=environment.tunnels.map(t=>({...t,start:road.length-t.end,end:road.length-t.start,
        first:segments-1-t.last,last:segments-1-t.first}));
    }
    if(arrival){
      endChunk();baseY=arrival.origin.y;
      buildFinishArea(g,environment,layer,point);
    }
    if(duel){
      const line=route.length-duel.finish;
      layer('road');
      for(let k=0;k<12;k++)strip(sample(road,line-.55),sample(road,line+.55),-5.2+k*.87,-5.2+(k+1)*.87,.05,k%2?'#e7e7dc':'#171f22');
      for(let d=1;d<duel.turn.length-2;d+=3){
        const a={...duel.turn.at(d),curve:0},b={...duel.turn.at(d+1.5),curve:0};
        strip(a,b,-.075,.075,.048,'#f2b558');
        const edge=roadEdge(route,duel.turnStart+d+.75);
        for(const side of [-1,1])strip(a,b,side*edge,side*(edge-.06),.044,'#d5cbb8');
      }
      const {apron}=duel,cone=[apron.x+Math.sin(apron.heading)*14,apron.y,apron.z+Math.cos(apron.heading)*14];
      environment.emit('traffic_cone',cone,apron.heading,1.4);
    }
    this.spectatorSpots=detailed?this.findSpectatorSpots(road,ground,roadIndex,environment):[];
    if(duel)environment.tunnels=environment.tunnels.concat(environment.tunnels.map(t=>({
      ...t,start:route.length-t.end,end:route.length-t.start
    })));
    this.setLandmarkPreview(environment.landmarks);
    endChunk();
    const farFirst=g.data.length/14;
    for(const value of farFoliage.data)g.data.push(value);
    farFoliage.data.length=0;
    for(const span of farSpans)spans.push({...span,first:farFirst+span.first});
    const packed=new Float32Array(g.data.length),chunks=packScene(g.data,spans,packed);
    g.data=packed;
    this.scene=g.upload(gl);this.scene.chunks=chunks;
    this.scene.frontChunks=chunks.filter(chunk=>chunk.kind!=='foliage-far');
    this.scene.nearCount=chunks.find(chunk=>chunk.kind==='foliage-far')?.first??this.scene.count;
    if(this.sceneMultiDraw){
      this.scene.firsts=new Int32Array(this.scene.frontChunks.length);
      this.scene.counts=new Int32Array(this.scene.frontChunks.length);
    }
    const bg=new Geometry();
    bg.box(0,100,0,2000,2000,2000,'#ffffff',[-30,-30]);
    // Repeat the panorama in alternating directions so the silhouettes match
    // through the seam. Keep the regional Fuji landmark on the coastal routes.
    const ridges=[TEXTURES.mountains_far,TEXTURES.mountains_mid,TEXTURES.mountains_near];
    const rim=(i,y)=>V(Math.sin(i*Math.PI/12)*900,y,Math.cos(i*Math.PI/12)*900);
    for(let i=0;i<24;i++){
      const mirrored=Math.floor(i/6)%2===1,j=mirrored?5-i%6:i%6;
      const from=(j%2+(mirrored?1:0))*.498+.002,to=(j%2+(mirrored?0:1))*.498+.002;
      bg.surface(rim(i,-205),rim(i+1,-205),rim(i+1,368),rim(i,368),ridges[Math.floor(j/2)],
        [[from,0],[to,0],[to,.999],[from,.999]]);
    }
    if(['tsubaki','odawara','ashinoko','manazuru','atami'].includes(track.id)){
      const d=PART2_MODELS.bg_mountain_fuji.data;
      for(let i=0;i<d.length;i+=14)bg.data.push(650+d[i]*2,-180+d[i+1]*1.4,-1050+d[i+2]*2,...d.slice(i+3,i+14));
    }
    this.backdrop=bg.upload(gl);
    this.resetCamera=true;
  }
  setLandmarkPreview(spots){
    this.environment.landmarks=spots;
    for(const spot of spots){
      const radius=spot.radius,base=spot.base??spot.y;
      spot.min=[spot.x-radius,base-1,spot.z-radius];
      spot.max=[spot.x+radius,base+spot.height,spot.z+radius];
      if(!spot.matrix){
        spot.matrix=transform(spot.x,spot.y,spot.z,spot.angle);
        for(const [axis,scale] of spot.scale.entries())for(let row=0;row<3;row++)spot.matrix[axis*4+row]*=scale;
      }
      if(spot.rotor){
        const rotorRadius=18*Math.max(...spot.scale),m=spot.matrix;
        for(let axis=0;axis<3;axis++){
          const center=m[axis+12]+m[axis+4]*30.6+m[axis+8]*2.5;
          spot.min[axis]=Math.min(spot.min[axis],center-rotorRadius);
          spot.max[axis]=Math.max(spot.max[axis],center+rotorRadius);
        }
      }
    }
  }
  findSpectatorSpots(track,ground,roadIndex,environment){
    const spots=[];
    const sections=[28,track.length-30,track.length*.32,track.length*.67];
    for(const [section,target] of sections.entries()){
      let spot;
      const offsets=[0,-12,12,-24,24,-42,42,-64,64,-92,92,-120,120];
      if(section>=2)offsets.push(-160,160,-220,220);
      for(const offset of offsets){
        const s=clamp(target+offset,10,track.length-10);
        if(environment.tunnels.some(t=>s>t.start-12&&s<t.end+12))continue;
        const preferred=section%2?1:-1;
        search: for(const reach of section<2?[5.7,2.35]:[2.35])for(const distance of [8.7,10.5,12.3])for(const side of [preferred,-preferred]){
          const p=worldAt(track,s,side*distance),angle=p.heading-side*Math.PI/2;
          const cos=Math.cos(angle),sin=Math.sin(angle);
          if(environment.props.some(prop=>{
            if(!prop.solid||Math.abs(prop.y-p.y)>3.5)return false;
            const dx=prop.x-p.x,dz=prop.z-p.z;
            if(Math.abs(dx)>reach+2.5+prop.radius||Math.abs(dz)>reach+2.5+prop.radius)return false;
            const across=Math.max(0,Math.abs(dx*cos-dz*sin)-reach);
            const depth=Math.max(0,Math.abs(dx*sin+dz*cos+.35)-1.75);
            return across*across+depth*depth<(prop.radius+.4)**2;
          }))continue;
          const corners=[[0,0],[-reach,-2.1],[-reach,1.4],[reach,-2.1],[reach,1.4]];
          const footprint=[1,2,4,3].map(i=>{
            const [a,b]=corners[i];
            return [p.x+a*cos+b*sin,0,p.z-a*sin+b*cos];
          });
          if(!environment.mountains.polygonClear(footprint))continue;
          const heights=corners.map(([a,b])=>{
            const x=p.x+a*cos+b*sin,z=p.z-a*sin+b*cos;
            if(roadIndex.distance(x,z,15)<6.2)return NaN;
            return ground.groundAt(x,z)??ground.heightAt(x,z);
          });
          if(heights.some(y=>!Number.isFinite(y)||Math.abs(y-p.y)>3.1||y<=(ground.waterHeight??-Infinity)+.1))continue;
          const [center,backLeft,frontLeft,backRight,frontRight]=heights;
          const along=(backRight+frontRight-backLeft-frontLeft)/(4*reach);
          const across=(frontLeft+frontRight-backLeft-backRight)/7;
          if(Math.hypot(along,across)>.5||corners.some(([x,z],i)=>Math.abs(heights[i]-center-x*along-z*across)>.35))continue;
          if(spots.some(other=>Math.hypot(other.x-p.x,other.z-p.z)<14))continue;
          const y=center-.10,model=transform(p.x,y,p.z,angle);
          model[1]=along;model[9]=across;
          spot={...p,y,model,min:[p.x-reach-2,Math.min(...heights)-.3,p.z-reach-2],max:[p.x+reach+2,Math.max(...heights)+3,p.z+reach+2],section,roomForRainRow:reach>3};
          break search;
        }
        if(spot)break;
      }
      if(spot)spots.push(spot);
    }
    return spots;
  }
  spectatorMesh(name){
    this.spectatorMeshes??=new Map();
    if(!this.spectatorMeshes.has(name)){
      const entry={};
      this.spectatorMeshes.set(name,entry);
      const url=sceneryModel(4,name);
      fetch(url).then(response=>{
        if(!response.ok)throw Error('No se pudo cargar el público');
        return response.arrayBuffer();
      }).then(buffer=>{
        if(this.spectatorMeshes.get(name)!==entry)return;
        const model=parseStaticSceneModel(buffer,{assetUrl:url,worldScale:1});
        const geometry=new Geometry();
        for(const batch of model.batches){
          const material=model.materials[batch.material]?.pbrMetallicRoughness;
          const color=(material?.baseColorFactor||[1,1,1]).slice(0,3).map(v=>v**.65);
          for(let i=0;i<batch.data.length;i+=8){
            geometry.data.push(...batch.data.subarray(i,i+6),...color,0,0,0,-1,-1);
          }
        }
        entry.mesh=geometry.upload(this.gl);
        entry.mesh.readyAt=this.time;
        this.boundBuffer=null;
      }).catch(error=>{entry.error=error.message;});
    }
    return this.spectatorMeshes.get(name).mesh;
  }
  drawSpectators(view,projection,eye,far,wet){
    if(!this.spectatorSpots?.length)return;
    const planes=this.culling===false||!this.scene.chunks?viewPlanes(view,projection,this.planes):this.planes;
    for(const spot of this.spectatorSpots||[]){
      if(!chunkVisible(spot,planes,eye,Math.min(far,115)))continue;
      const name=wet&&spot.roomForRainRow?'crowd_rain_row':spot.section%2?'crowd_fans_group_a':'crowd_fans_group_b';
      const mesh=this.spectatorMesh(name);
      if(mesh){
        const alpha=(1-fadeBetween(boundsDistance(spot,eye),72,115))*fadeBetween(this.time-mesh.readyAt,0,.4);
        if(alpha>0)this.draw(mesh,spot.model,alpha);
      }
    }
  }
  warmRouteModels(race,origin){
    if(!this.environmentDetail||this.routeLoading||this.time<this.routeWarmAt)return;
    this.routeWarmAt=this.time+.22;
    const {track,environment}=this;
    const distanceSetting=SCENERY_DISTANCES[this.renderDistance]??SCENERY_DISTANCES.normal;
    const range=(this.environmentDetail===2?460:310)*distanceSetting.scale;
    const candidates=new Map(),capacity=this.editorPreview?16:8;
    const consider=(pack,file,detail,portal,proximity)=>{
      const key=placementModelKey({pack,file,portal});
      if(proximity>range||proximity>=(candidates.get(key)?.proximity??Infinity))return;
      candidates.set(key,{key,file,pack,detail,portal,proximity});
    };
    this.routeModels??=new Map();
    for(const spot of environment.landmarks){
      if(spot.detail>this.environmentDetail)continue;
      let ahead=spot.s-(race?.s??0);
      if(track.closed)ahead=((ahead+track.length/2)%track.length+track.length)%track.length-track.length/2;
      const planar=Math.hypot(spot.x-origin[0],spot.z-origin[2]);
      const proximity=placementModelKey(spot)===this.editorFocusModel?-1:Math.min(planar,Math.abs(ahead)+(ahead<0?90:0));
      consider(spot.pack,spot.file,spot.detail,spot.portal,proximity);
      if(spot.rotor)consider(1,TURBINE_ROTOR,spot.detail,false,proximity+.5);
    }
    const wanted=[...candidates.values()].sort((a,b)=>a.proximity-b.proximity).slice(0,capacity);
    const nearest=wanted.find(asset=>!this.routeModels.has(asset.key));
    if(!nearest)return;
    if(this.routeModels.size>=capacity){
      const activeFiles=new Set(wanted.map(asset=>asset.key));
      const stale=[...this.routeModels.keys()].find(file=>!activeFiles.has(file));
      if(!stale)return;
      this.routeModels.get(stale).dispose();this.routeModels.delete(stale);
    }
    const model=new StaticSceneModel(this.gl,sceneryAssetUrl(nearest.pack,nearest.file),1,undefined,
      {preserveHeight:true,omitGround:nearest.portal,background:true,textureLimit:this.environmentDetail===2?1024:512,textureRoot:sceneryModelRoot(nearest.pack)});
    model.detail=nearest.detail;
    this.routeLoading=model;
    this.routeModels.set(nearest.key,model);
    model.load().then(()=>{
      model.readyAt=this.time;
      if(this.routeLoading===model)this.routeLoading=null;
      this.boundBuffer=null;
    });
  }
  drawLandmarkFallback(spot,alpha,coverage){
    const bridge=spot.pack===1&&spot.file==='usui/usui_megane_bridge';
    if(!spot.portal&&!bridge)return;
    const key=bridge?'bridge':'portal';
    this.landmarkFallbacks??=new Map();
    if(!this.landmarkFallbacks.has(key)){
      const g=new Geometry();
      if(bridge){
        g.box(0,10.7,0,28.6,2.4,3.8,'#82554a');
        for(const x of [-14,-7,0,7,14])g.box(x,3.5,0,1.65,7,3.8,'#785044');
        for(const x of [-10.5,-3.5,3.5,10.5])for(let i=0;i<8;i++){
          const a=i/8*Math.PI,b=(i+1)/8*Math.PI,p=(r,t)=>[x+Math.cos(t)*r,6+Math.sin(t)*r,1.9];
          g.quad(p(2.75,a),p(3.55,a),p(3.55,b),p(2.75,b),'#986552');
        }
      }else for(let i=0;i<12;i++){
        const a=i/12*Math.PI,b=(i+1)/12*Math.PI,p=(r,h,t)=>[r*Math.cos(t),h*Math.sin(t),0];
        g.quad(p(7.4,6.2,a),p(8.8,7.6,a),p(8.8,7.6,b),p(7.4,6.2,b),'#798184');
      }
      this.landmarkFallbacks.set(key,g.upload(this.gl));
      this.boundBuffer=null;
    }
    const matrix=spot.matrix.slice(),base=bridge?[1,1,1]:[2.12,1,.32];
    for(let axis=0;axis<3;axis++)for(let row=0;row<3;row++)matrix[axis*4+row]/=base[axis];
    this.gl.uniform1f(this.uniforms.uFoliageFade,coverage);
    this.draw(this.landmarkFallbacks.get(key),matrix,alpha);
    this.gl.uniform1f(this.uniforms.uFoliageFade,0);
  }
  drawRouteLandmarks(view,projection,eye,weather,level,mirror){
    const spots=this.environment.landmarks;
    if(!spots.length)return;
    const gl=this.gl,planes=this.culling===false?viewPlanes(view,projection,this.planes):this.planes;
    const visible=[];
    const distanceSetting=SCENERY_DISTANCES[this.renderDistance]??SCENERY_DISTANCES.normal;
    for(const spot of spots){
      const range=mirror?80:(level===2?(spot.height>10?315:165):(spot.height>10?185:100))*distanceSetting.scale;
      if(!chunkVisible(spot,planes,weather.origin,Math.min(weather.far,range)))continue;
      const model=this.routeModels?.get(placementModelKey(spot));
      const edge=1-fadeBetween(boundsDistance(spot,weather.origin),range*.64,range);
      const coverage=spot.detail<=level&&model?.status==='ready'?edge*fadeBetween(this.time-(model.readyAt??-1),0,.42):0;
      if(edge>0&&coverage<1)this.drawLandmarkFallback(spot,edge,coverage);
      if(coverage>0)visible.push({spot,coverage});
    }
    let changedProgram=false;
    const draw=(key,matrix,coverage)=>{
      const model=this.routeModels.get(key);
      if(model?.status!=='ready')return;
      const stats=model.draw(view,projection,eye,matrix,weather,coverage);
      this.stats.drawCalls+=stats.drawCalls;
      this.stats.vertices+=stats.vertices;
      this.stats.landmarkDraws+=stats.drawCalls;
      changedProgram=true;
    };
    for(const {spot,coverage} of visible){
      draw(placementModelKey(spot),spot.matrix,coverage);
      if(spot.rotor){
        const parent=spot.matrix,rotor=parent.slice();
        const phase=this.reducedMotion?.matches?0:this.time*.54,cos=Math.cos(phase),sin=Math.sin(phase);
        for(let axis=0;axis<3;axis++){
          rotor[axis]=parent[axis]*cos+parent[axis+4]*sin;
          rotor[axis+4]=-parent[axis]*sin+parent[axis+4]*cos;
          rotor[axis+12]=parent[axis+12]+parent[axis+4]*30.6+parent[axis+8]*2.5;
        }
        draw(placementModelKey({pack:1,file:TURBINE_ROTOR}),rotor,coverage);
      }
    }
    if(changedProgram){
      gl.useProgram(this.program);
      this.boundBuffer=null;
      this.weatherPass.restoreTexture(this);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.atlas);gl.activeTexture(gl.TEXTURE0);
    }
  }
  drawPuddles(eye,far){
    if(!this.puddleAssetRequest){
      const request=Promise.all(['a','b','c'].map(async suffix=>{
        const assetUrl=sceneryModel(4,'puddle_'+suffix);
        const response=await fetch(assetUrl);
        if(!response.ok)throw Error('No se pudo cargar el charco');
        return parseStaticSceneModel(await response.arrayBuffer(),{assetUrl,worldScale:1});
      }));
      this.puddleAssetRequest=request;
      request.then(shapes=>{if(this.puddleAssetRequest===request)this.puddleShapes=shapes;})
        .catch(error=>{if(this.puddleAssetRequest===request)this.puddleAssetError=error.message;});
    }
    if(!this.puddleShapes||!this.roadEffectsLoaded)return;
    if(!this.puddleMesh)this.buildPuddleMesh();
    const {chunks}=this.puddleMesh,gl=this.gl;
    gl.depthMask(false);
    for(const chunk of chunks){
      if(chunkVisible(chunk,this.planes,eye,Math.min(far,120))){
        const alpha=1-fadeBetween(boundsDistance(chunk,eye),86,120);
        if(alpha>0)this.draw(this.puddleMesh,IDENTITY,alpha,chunk.first,chunk.count);
      }
    }
    gl.depthMask(true);
  }
  buildPuddleMesh(){
    const {environment}=this,track=this.track.roundTrip?.outbound||this.track,geometry=new Geometry(),chunks=[];
    // Widely spaced pools follow road level and collect along the low shoulder.
    for(let s=49,index=0;s<track.length-25;s+=87+(index*31)%68,index++){
      if(environment.tunnels.some(t=>s>t.start-9&&s<t.end+9))continue;
      const [here,before,after]=[s,s-4,s+4].map(at=>sample(track,at));
      if(Math.abs(here.curve)>.023||Math.abs(after.y-before.y)>1.7)continue;
      const shape=this.puddleShapes[index%3],side=Math.abs(here.curve)>.005?Math.sign(here.curve):(index%2?1:-1);
      const lateral=side*(3.65+(index%3)*.10);
      const center=visualRoadPose(track,s,lateral),first=geometry.data.length/14;
      const grade=(after.y-before.y)/8,bank=roadBankHeight(track,here.curve,lateral)/lateral;
      const dx=Math.sin(center.heading),dz=Math.cos(center.heading);
      const normal=norm([-grade*dx-bank*dz,1,-grade*dz+bank*dx]);
      const width=Math.max(-shape.sourceBounds.min[0],shape.sourceBounds.max[0]);
      for(const {data} of shape.batches)for(let i=0;i<data.length;i+=8){
        const x=data[i],z=data[i+2],edge=Math.hypot(x,z)<.001?1:0;
        const p=visualRoadPose(track,s+z*(1.12+index%3*.15),lateral+x*(1.18/width));
        geometry.data.push(p.x,p.y+.027,p.z,...normal,1,1,1,edge,0,0,-31,-31);
      }
      chunks.push({min:[center.x-5,center.y-1,center.z-5],max:[center.x+5,center.y+1,center.z+5],first,count:geometry.data.length/14-first});
    }
    this.puddleMesh=geometry.upload(this.gl);
    this.puddleMesh.chunks=chunks;
    this.boundBuffer=null;
  }
  loadRoadEffects(){
    if(this.roadEffectsImage)return;
    const gl=this.gl,img=this.roadEffectsImage=new Image();
    this.roadEffects=gl.createTexture();
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D,this.roadEffects);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    img.onload=()=>{
      if(this.roadEffectsImage!==img)return;
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D,this.roadEffects);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
      gl.activeTexture(gl.TEXTURE0);
      this.roadEffectsLoaded=true;
    };
    img.src=new URL('../assets/environment/road-effects.png',import.meta.url).href;
  }
  resetTireMarks(){
    this.skidIndex=0;
    this.skidCount=0;
    this.previousTires?.clear();
  }
  updateTireMarks(race){
    if(race.countdown>0){this.resetTireMarks();return;}
    this.previousTires??=new Map();
    this.recordTireMarks('player',race,race.wet);
    if(race.rival&&race.mode!=='time'&&race.eventKind!=='trial'&&race.eventKind!=='grid'){
      this.recordTireMarks('rival',{
        s:race.rivalS,lateral:race.rivalLateral,speed:race.rivalSpeed,
        drift:race.rivalDrift,slipAngle:race.rivalSlip,braking:race.rivalBraking,car:race.opponent?.car
      },race.wet,race.s);
    }
    for(const other of race.netOpponents||[])this.recordTireMarks(other.id,other,race.wet,race.s);
  }
  recordTireMarks(id,race,wet,near=race.s){
    const slipping=Math.abs(race.slipAngle||0)>.16||race.drift>.22;
    if(!(race.speed>=9)||Math.abs(race.s-near)>75||Math.abs(race.lateral)>4.15||!(race.braking||race.handbrakeDown)){
      this.previousTires.delete(id);
      return;
    }
    const current={s:race.s-1.2,lateral:race.lateral,resetId:race.resetId};
    const previous=this.previousTires.get(id);
    if(!previous||previous.resetId!==current.resetId||current.s<previous.s||current.s-previous.s>7||Math.abs(current.lateral-previous.lateral)>2){
      this.previousTires.set(id,current);
      return;
    }
    if(current.s-previous.s<.65)return;
    this.previousTires.set(id,current);
    const gl=this.gl,geometry=new Geometry();
    const at=(pose,lateral)=>{
      const p=visualRoadPose(this.track,pose.s,pose.lateral+lateral);
      return V(p.x,p.y+.018,p.z);
    };
    const strength=wet?.7:slipping||race.handbrakeDown?.8:.59;
    for(const side of [-1,1]){
      const wheel=side*(race.car?.width||1.75)*.42,half=wet?.18:.14;
      geometry.surface(at(previous,wheel-half),at(previous,wheel+half),at(current,wheel+half),at(current,wheel-half),
        -32,[[0,.2],[1,.2],[1,.8],[0,.8]],[0,0,0,strength]);
    }
    if(!this.skidMesh){
      this.skidMesh={buffer:gl.createBuffer(),count:0};
      gl.bindBuffer(gl.ARRAY_BUFFER,this.skidMesh.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,SKID_SEGMENTS*SKID_BYTES,gl.DYNAMIC_DRAW);
    }else gl.bindBuffer(gl.ARRAY_BUFFER,this.skidMesh.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER,this.skidIndex*SKID_BYTES,new Float32Array(geometry.data));
    this.boundBuffer=null;
    this.skidIndex=(this.skidIndex+1)%SKID_SEGMENTS;
    this.skidCount=Math.min(this.skidCount+1,SKID_SEGMENTS);
    this.skidMesh.count=this.skidCount*SKID_VERTICES;
  }
  draw(mesh,model=IDENTITY,alpha=1,first=0,count=mesh?.count) {if(!mesh)return;const gl=this.gl,u=this.uniforms;if(this.boundBuffer!==mesh.buffer){gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);const a=this.attrs;gl.enableVertexAttribArray(a.aPos);gl.vertexAttribPointer(a.aPos,3,gl.FLOAT,false,56,0);gl.enableVertexAttribArray(a.aNormal);gl.vertexAttribPointer(a.aNormal,3,gl.FLOAT,false,56,12);gl.enableVertexAttribArray(a.aColor);gl.vertexAttribPointer(a.aColor,4,gl.FLOAT,false,56,24);gl.enableVertexAttribArray(a.aSurface);gl.vertexAttribPointer(a.aSurface,4,gl.FLOAT,false,56,40);this.boundBuffer=mesh.buffer;}gl.uniformMatrix4fv(u.uModel,false,model);gl.uniform1f(u.uAlpha,alpha);gl.drawArrays(gl.TRIANGLES,first,count);if(this.stats){this.stats.drawCalls++;this.stats.vertices+=count;}}
  updateSceneryRange(dt){
    const setting=SCENERY_DISTANCES[this.renderDistance]??SCENERY_DISTANCES.normal;
    const budget=this.environmentDetail===0?.52:1;
    const lodDistance=(this.environmentDetail===2?168:this.environmentDetail===1?128:92)*setting.scale;
    const target={detail:setting.detail*budget,foliage:setting.foliage*budget,lodDistance};
    const current=this.sceneryRange??={...target};
    const step=1-Math.exp(-dt*5);
    for(const key of ['detail','foliage','lodDistance']){
      current[key]=Math.abs(current[key]-target[key])<.1?target[key]:mix(current[key],target[key],step);
    }
  }
  drawScene(view,projection,origin,far,mirror=false){
    if(!this.scene.chunks){this.draw(this.scene,IDENTITY,1,0,this.scene.nearCount??this.scene.count);return;}
    const gl=this.gl,u=this.uniforms,scene=this.scene,multi=this.sceneMultiDraw;
    const planes=viewPlanes(view,projection,this.planes);this.draw(scene,IDENTITY,1,0,6);
    let range=null,queued=0,vertices=0;
    const push=()=>{
      scene.firsts[queued]=range.first;scene.counts[queued++]=range.count;vertices+=range.count;
    };
    const flush=()=>{
      if(!range)return;
      const terrain=range.kind==='terrain';
      gl.uniform1f(u.uTerrain,terrain?1:0);
      gl.uniform1f(u.uFoliageFade,range.coverage);
      if(terrain){gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);}
      if(multi&&queued){
        push();
        gl.uniform1f(u.uAlpha,range.alpha);
        multi.multiDrawArraysWEBGL(gl.TRIANGLES,scene.firsts,0,scene.counts,0,queued);
        this.stats.drawCalls++;
        this.stats.vertices+=vertices;
      }else this.draw(scene,IDENTITY,range.alpha,range.first,range.count);
      if(terrain)gl.disable(gl.CULL_FACE);
      range=null;queued=0;vertices=0;
    };
    const queue=(geometry,kind,alpha,coverage=0)=>{
      if(range&&range.alpha===alpha&&range.kind===kind&&range.coverage===coverage){
        if(range.first+range.count===geometry.first){range.count+=geometry.count;return;}
        if(multi)push();
        else flush();
      }else flush();
      range={first:geometry.first,count:geometry.count,alpha,kind,coverage};
    };
    const rangeSetting=this.sceneryRange,lodDistance=mirror?70:rangeSetting.lodDistance;
    for(const chunk of this.scene.frontChunks){
      const decorLimit=chunk.kind==='detail'?(mirror?130:rangeSetting.detail):
        chunk.kind==='foliage'?(mirror?195:rangeSetting.foliage):Infinity;
      const limit=Math.min(far,decorLimit);
      // The reference pass disables frustum rejection only. Keep the same
      // distance, terrain material and fading as the production view.
      if(this.culling!==false&&!chunkVisible(chunk,planes,origin,limit))continue;
      const distance=boundsDistance(chunk,origin);
      if(this.culling===false&&distance>limit)continue;
      const fadeWidth=mirror?45:Math.min(180,decorLimit*.29);
      const alpha=Number.isFinite(decorLimit)?Math.round((1-fadeBetween(distance,decorLimit-fadeWidth,decorLimit))*32)/32:1;
      if(alpha<=0)continue;
      const farLod=this.foliageLod!==false&&chunk.farLod?.count<chunk.count?chunk.farLod:null;
      const blend=farLod?Math.round(fadeBetween(distance,lodDistance,lodDistance+(mirror?30:65))*32)/32:0;
      if(blend<1)queue(chunk,chunk.kind,alpha,blend);
      if(blend>0)queue(farLod,chunk.kind,alpha,blend<1?-blend:0);
      if(blend===1)this.stats.foliageLodVerticesSaved+=chunk.count-farLod.count;
      this.stats.chunks++;
    }
    flush();
    gl.uniform1f(u.uTerrain,0);
    gl.uniform1f(u.uFoliageFade,0);
    this.stats.totalChunks+=this.scene.frontChunks.length;
  }
  drawFootprint(p,angle,grade,day,wet){
    const gl=this.gl,c=Math.cos(angle),s=Math.sin(angle);
    const slopeX=Math.sin(p.heading)*grade,slopeZ=Math.cos(p.heading)*grade;
    const matrix=transform(p.x,p.y+.056,p.z,angle);
    matrix[1]=slopeX*c-slopeZ*s;
    matrix[9]=slopeX*s+slopeZ*c;
    let x=day?.54:0,z=day?-.63:0;
    if(!day){
      let strength=0;
      for(let i=0;i<12;i+=4){
        const l=this.streetLightData,dx=p.x-l[i],dz=p.z-l[i+2];
        const amount=l[i+3]*Math.max(0,1-Math.hypot(dx,dz)/15);
        if(amount>strength){strength=amount;x=dx*amount*.34;z=dz*amount*.34;}
      }
    }
    gl.uniform2f(this.uniforms.uShadowCast,x*c-z*s,x*s+z*c);
    gl.depthMask(false);this.draw(this.carShadow,matrix,wet?.81:1);gl.depthMask(true);
  }
  drawWorld(race,racing,p,angle,eye,target,aspect,fov,day,sky,hidePlayer=false,up,mirror=false){
    const gl=this.gl,u=this.uniforms,rival=racing&&race.mode!=='time'&&race.eventKind!=='trial'&&race.eventKind!=='grid'?visualRoadPose(this.track,race.rivalS,race.rivalLateral):null;
    const others=racing?(race.netOpponents||[]).slice(0,3).map(o=>({...o,world:visualRoadPose(this.track,o.s,o.lateral)})):[],netCars=new Float32Array(12),netForward=new Float32Array(6);
    const slopeAt=s=>{const lo=this.track.closed?s-6:Math.max(0,s-6),hi=this.track.closed?s+6:Math.min(this.track.length,s+6);return (sample(this.track,hi).y-sample(this.track,lo).y)/Math.max(1,hi-lo);};
    const slopes=this.headlightSlopes??=new Float32Array(3);slopes.fill(0);
    const playerSlope=slopeAt(race?.s||0);
    gl.uniform1f(u.uCarSlope,playerSlope);gl.uniform1f(u.uRivalSlope,rival?slopeAt(race.rivalS):0);
    others.forEach((o,i)=>{slopes[i]=slopeAt(o.s);const q=o.world,a=q.heading+o.yaw;netCars.set([q.x,q.y,q.z,o.headlights?1:0],i*4);netForward.set([Math.sin(a),Math.cos(a)],i*2);});
    gl.uniform3fv(u.uNetSlopes,slopes);gl.uniform4fv(u['uNetCars[0]'],netCars);gl.uniform2fv(u['uNetForward[0]'],netForward);
    const view=lookAt(eye,target,up),projection=perspective(fov*Math.PI/180,aspect,.15,2200);
    gl.uniformMatrix4fv(u.uView,false,view);gl.uniformMatrix4fv(u.uProjection,false,projection);
    gl.uniform3fv(u.uFog,sky);gl.uniform3fv(u.uEye,eye);gl.uniform3fv(u.uCar,[p.x,p.y,p.z]);gl.uniform2fv(u.uForward,[Math.sin(angle),Math.cos(angle)]);
    const visibility=raceVisibility(race,day);
    this.streetLightData??=new Float32Array(12);
    if(this.lightingEnvironment!==this.environment||this.time-(this.lightingAt??-1)>.15){this.lightingEnvironment=this.environment;this.lightingAt=this.time;this.streetLightData.fill(0);const nearest=[];for(const lamp of this.environment?.lights||[]){const distance=(lamp.x-p.x)**2+(lamp.z-p.z)**2;if(distance>22500)continue;nearest.push({lamp,distance});nearest.sort((a,b)=>a.distance-b.distance);if(nearest.length>3)nearest.pop();}nearest.forEach(({lamp},i)=>this.streetLightData.set([lamp.x,lamp.y,lamp.z,lamp.power],i*4));}
    gl.uniform4fv(u['uStreetLights[0]'],this.streetLightData);
    const lapS=this.track.closed?race?.s%this.track.length:race?.s,tunnel=this.environment?.tunnels.find(z=>lapS>=z.start&&lapS<=z.end);
    if(!mirror)this.rainExposure=tunnel?tunnelExposure([tunnel],lapS):1;
    this.weatherPass.update(this,view,projection,p,playerSlope,day,racing&&race?.wet,mirror,racing);
    gl.uniform1f(u.uTunnel,tunnel?clamp(Math.min(lapS-tunnel.start,tunnel.end-lapS)/14,0,1):0);
    gl.uniform1f(u.uWet,racing&&race?.wet?1:0);gl.uniform1f(u.uWeatherTime,this.reducedMotion?.matches?0:this.time%2048);gl.uniform1f(u.uDay,day?1:!racing?.55:0);gl.uniform1f(u.uFogStart,visibility.near);gl.uniform1f(u.uFogEnd,visibility.far);gl.uniform1f(u.uFogFromCar,visibility.fromCar?1:0);
    gl.uniform1f(u.uHeadlights,!racing||race.headlights?1:0);gl.uniform1f(u.uRivalLights,rival?1:0);
    const ra=rival?rival.heading+race.rivalYaw:0;gl.uniform3fv(u.uRivalCar,rival?[rival.x,rival.y,rival.z]:[0,0,0]);gl.uniform2fv(u.uRivalForward,[Math.sin(ra),Math.cos(ra)]);
    gl.uniform1f(u.uLampState,1);gl.uniform1f(u.uBrake,0);
    gl.depthMask(false);gl.disable(gl.DEPTH_TEST);
    this.selectCourseSky(courseSky(this.track.id,day,racing&&race?.wet));
    gl.uniform1f(u.uCourseSkyReady,this.courseSkyLoaded?1:0);
    gl.uniform1f(u.uBackdrop,1);this.draw(this.backdrop,transform(eye[0],eye[1]-100,eye[2]));gl.uniform1f(u.uBackdrop,0);
    gl.depthMask(true);gl.enable(gl.DEPTH_TEST);this.drawScene(view,projection,visibility.fromCar?[p.x,p.y,p.z]:eye,visibility.far+2,mirror);
    if(this.detailedScenery){
      const car=[p.x,p.y,p.z];
      if(!mirror)this.warmRouteModels(race,car);
      const detail=mirror?Math.min(1,this.environmentDetail):this.environmentDetail;
      this.drawRouteLandmarks(view,projection,eye,{fog:sky,origin:visibility.fromCar?car:eye,car,
        forward:[Math.sin(angle),Math.cos(angle)],slope:playerSlope,near:visibility.near,far:visibility.far,day:day?(race?.wet?.78:.95):0,lamps:race?.headlights?1:0},detail,mirror);
      if(detail>0&&!mirror)this.drawSpectators(view,projection,eye,visibility.far,racing&&race?.wet);
      if(detail>0&&!mirror&&racing&&race?.wet)this.drawPuddles(eye,visibility.far);
      if(!mirror&&racing&&this.skidCount&&this.roadEffectsLoaded){
        gl.depthMask(false);this.draw(this.skidMesh);gl.depthMask(true);
      }
    }
    if(!hidePlayer){this.drawFootprint(p,angle,playerSlope,day,race?.wet);gl.uniform1f(u.uLampState,!racing||race.headlights?1:0);gl.uniform1f(u.uBrake,race?.braking?1:0);this.drawCar(this.car.id,transform(p.x,p.y+.04,p.z,angle),{s:race?.s||0,steer:race?.steer,headlights:!racing||race.headlights});if(race?.focus?.remaining>0){gl.depthMask(false);this.draw(this.focusAuras[race.focus.type]||this.focusAuras.balance,transform(p.x,p.y+.08,p.z,angle),.19);gl.depthMask(true);}}
    gl.uniform1f(u.uLampState,1);gl.uniform1f(u.uBrake,race?.rivalBraking?1:0);
    if(rival){this.drawFootprint(rival,ra,slopeAt(race.rivalS),day,race.wet);this.drawCar('rival-'+race.rival.id,transform(rival.x,rival.y+.04,rival.z,ra),{s:race.rivalS,steer:race.rivalSteer});this.drawBoss(race,rival,ra);}
    for(const o of others){const q=o.world,a=q.heading+o.yaw;gl.uniform1f(u.uLampState,o.headlights?1:0);gl.uniform1f(u.uBrake,o.braking?1:0);this.drawFootprint(q,a,slopeAt(o.s),day,race.wet);this.drawCar(this.cars['network-'+o.id]?'network-'+o.id:'network-'+o.carId,transform(q.x,q.y+.04,q.z,a),{s:o.s,steer:o.steer,headlights:o.headlights});if(o.focus?.remaining>0){gl.depthMask(false);this.draw(this.focusAuras[o.focus.type]||this.focusAuras.balance,transform(q.x,q.y+.08,q.z,a),.19);gl.depthMask(true);}}
    gl.uniform1f(u.uLampState,1);
    gl.uniform1f(u.uBrake,0);
  }
  initMirror(){
    const gl=this.gl,w=384,h=112;
    this.mirrorWidth=w;this.mirrorHeight=h;
    this.mirrorFbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.mirrorFbo);
    this.mirrorTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.mirrorTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.mirrorTexture,0);
    this.mirrorDepth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,this.mirrorDepth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.mirrorDepth);
    this.mirrorReady=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);
    const compile=(type,source)=>{const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));return shader;};
    this.mirrorProgram=gl.createProgram();const vertex=compile(gl.VERTEX_SHADER,'attribute vec2 aPosition;uniform vec4 uRect;varying vec2 vUv;void main(){vUv=aPosition;gl_Position=vec4(uRect.xy+aPosition*uRect.zw,0.,1.);}'),fragment=compile(gl.FRAGMENT_SHADER,'precision mediump float;uniform sampler2D uImage;varying vec2 vUv;void main(){gl_FragColor=texture2D(uImage,vec2(1.-vUv.x,vUv.y));}');gl.attachShader(this.mirrorProgram,vertex);gl.attachShader(this.mirrorProgram,fragment);gl.linkProgram(this.mirrorProgram);if(!gl.getProgramParameter(this.mirrorProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.mirrorProgram));gl.deleteShader(vertex);gl.deleteShader(fragment);
    this.mirrorPosition=gl.getAttribLocation(this.mirrorProgram,'aPosition');this.mirrorRect=gl.getUniformLocation(this.mirrorProgram,'uRect');this.mirrorSampler=gl.getUniformLocation(this.mirrorProgram,'uImage');
    this.mirrorQuad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.mirrorQuad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,0,1,1,0,1,1]),gl.STATIC_DRAW);this.boundBuffer=null;
  }
  renderMirror(race,p,angle,day,sky,w,h,compose=true){
    if(!this.mirrorFbo)this.initMirror();if(!this.mirrorReady)return;
    const gl=this.gl,mw=this.mirrorWidth,mh=this.mirrorHeight;
    if(this.time-(this.mirrorTime??-1)>=1/(this.environmentDetail===0?12:this.quality<=1||this.resolutionScale<.85?16:24)){
    this.mirrorTime=this.time;const pose=rearCameraPose(this.track,race);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.mirrorFbo);gl.viewport(0,0,mw,mh);gl.clearColor(...sky,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    this.drawWorld(race,true,p,angle,pose.eye,pose.target,mw/mh,23,day,sky,true,undefined,true);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);this.stats.mirrorPasses++;
    }
    if(!compose)return;
    // Compose directly from the GPU texture. The cockpit canvas clears just this
    // opening, keeping its frame above the image without any readPixels stalls.
    const cw=this.canvas.clientWidth,ch=this.canvas.clientHeight,layout=mirrorLayout(cw,ch),s=layout.scale;
    gl.useProgram(this.mirrorProgram);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.bindBuffer(gl.ARRAY_BUFFER,this.mirrorQuad);gl.enableVertexAttribArray(this.mirrorPosition);gl.vertexAttribPointer(this.mirrorPosition,2,gl.FLOAT,false,8,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.mirrorTexture);gl.uniform1i(this.mirrorSampler,0);gl.uniform4f(this.mirrorRect,-1+2*layout.x*s/cw,1-2*(layout.y+layout.height)*s/ch,2*layout.width*s/cw,2*layout.height*s/ch);gl.drawArrays(gl.TRIANGLES,0,6);this.stats.drawCalls++;this.stats.vertices+=6;gl.bindTexture(gl.TEXTURE_2D,null);gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.useProgram(this.program);this.boundBuffer=null;
  }
  render(race,mode,dt,options={}) {
    if(!this.track||!this.car)return;
    this.time+=dt;const gl=this.gl,u=this.uniforms,canvas=this.canvas;
    this.stats={drawCalls:0,vertices:0,chunks:0,totalChunks:0,mirrorPasses:0,landmarkDraws:0,foliageLodVerticesSaved:0};
    const dpr=Math.min(window.devicePixelRatio||1,this.quality)*this.resolutionScale,w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr));
    Object.assign(this.stats,{width:w,height:h,scale:this.resolutionScale});
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);
    const replay=mode==='replay',racing=replay||mode==='race'||mode==='paused'||mode==='results',shot=options.replayCamera||options.introCamera;
    this.cabinActive=false;if(shot||!racing||this.cameraMode!==3)document.body.classList.remove('cabin-3d');
    const day=options.day?1:0,sky=raceVisibility(racing?race:null,day).color;
    gl.clearColor(...sky,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.atlas);gl.uniform1i(u.uAtlas,1);gl.uniform1f(u.uAtlasReady,this.atlasLoaded?1:0);gl.activeTexture(gl.TEXTURE0);
    this.materials.bind(u);
    if(!racing&&mode!=='title'){this.weatherPass.bind(this);this.renderMenu(mode,w,h);return;}
    this.updateSceneryRange(dt);
    if(this.detailedScenery){
      this.loadRoadEffects();
      if(mode==='race')this.updateTireMarks(race);
      gl.uniform1f(u.uRoadEffectsReady,this.roadEffectsLoaded?1:0);
    }
    const s=racing?race.s:340+(this.time*32)%Math.max(100,this.track.length-750),lat=racing?race.lateral:-1.7,p=visualRoadPose(this.track,s,lat),angle=p.heading+(racing?race.yaw:Math.sin(this.time*.5)*.025);
    let eye,target,driverPose,driverUp,cabinFov;
    if(shot){
      this.eye=shot.eye;this.target=shot.target;this.resetCamera=!!options.introCamera;
    }else if(racing) {
      const look=worldAt(this.track,s+18,lat*.5),back=8.5+race.speed*.035;
      if(this.cameraMode===3){const profile=cabinProfile(race.car.id);driverPose=this.driverCamera.update(race,mode==='race'?dt:0,{motion:options.cabinMotion,stableHorizon:options.stableHorizon,shake:options.shake,reducedMotion:this.reducedMotion?.matches,active:mode==='race',reset:this.resetCamera});
        const dx=-(profile.seat+driverPose.x),dz=-(.12+driverPose.z),ca=Math.cos(angle),sa=Math.sin(angle),aim=sample(this.track,s+20);eye=[p.x+ca*dx+sa*dz,p.y+profile.height+driverPose.y+Math.sin(this.time*67)*driverPose.kick,p.z-sa*dx+ca*dz];
        target=[eye[0]+Math.sin(angle+driverPose.yaw)*32,eye[1]+(aim.y-p.y)*1.6+driverPose.pitch*32,eye[2]+Math.cos(angle+driverPose.yaw)*32];driverUp=[-ca*Math.sin(driverPose.roll),Math.cos(driverPose.roll),sa*Math.sin(driverPose.roll)];cabinFov=clamp(Number(options.cabinFov)||65,55,80)+clamp(race.speed/65,0,1)*1.5;const aspect=w/h;if(aspect<1)cabinFov=Math.min(100,Math.atan(Math.tan(cabinFov*Math.PI/360)/Math.max(.65,aspect))*360/Math.PI);
      }
      else if(this.cameraMode===1){eye=[p.x+Math.sin(angle)*.6,p.y+1.1,p.z+Math.cos(angle)*.6];target=[look.x,look.y+1,look.z];}
      else if(this.cameraMode===2){eye=[p.x-Math.sin(p.heading)*5,p.y+3,p.z-Math.cos(p.heading)*5];target=[look.x,look.y+.4,look.z];}
      else {eye=[p.x-Math.sin(p.heading)*back,p.y+3.35+race.speed*.012,p.z-Math.cos(p.heading)*back];target=[look.x,look.y+.55,look.z];}
      const smoothing=1-Math.exp(-dt*([1,3].includes(this.cameraMode)?35:12));
      if(this.resetCamera||this.cameraMode===3){this.eye=eye;this.target=target;this.resetCamera=false;}else{this.eye=this.eye.map((v,i)=>mix(v,eye[i],smoothing));this.target=this.target.map((v,i)=>mix(v,target[i],smoothing));}
    } else {
      const look=worldAt(this.track,s+16,0),a=p.heading;
      eye=[p.x-Math.sin(a)*11+Math.cos(a)*4.5,p.y+3.0,p.z-Math.cos(a)*11-Math.sin(a)*4.5];
      target=[look.x,look.y+1.1,look.z];this.eye=eye;this.target=target;
    }
    const shake=!replay&&racing&&this.cameraMode!==3&&options.shake!==false?race.collision*.12:0;
    const actualEye=this.eye.map((v,i)=>v+(i<2?Math.sin(this.time*95+i)*shake:0));
    const demo=mode==='title'?{s,speed:32,mode:'time',headlights:true,netOpponents:[{carId:'rx7',s:s+18,lateral:1.4,yaw:0,headlights:true},{carId:'r32',s:s+38,lateral:-1.5,yaw:0,headlights:true}]}:null;
    this.drawWorld(demo||race,racing||!!demo,p,angle,actualEye,this.target,w/h,shot?.fov||(racing?(cabinFov||58+race.speed*.18):49),mode==='title'?true:day,mode==='title'?[.12,.17,.24]:sky,options.hidePlayer||!shot&&racing&&[1,3].includes(this.cameraMode),driverUp);
    if(racing&&race.wet&&this.rainExposure>0&&!this.reducedMotion?.matches){
      const spray=(q,heading,speed)=>{
        if(!Number.isFinite(speed)||speed<=8)return;
        const intensity=clamp((speed-8)/35,0,1)*this.rainExposure;
        this.draw(this.spray,transform(q.x,q.y,q.z,heading),intensity*(this.environmentDetail===0?.27:.55));
      };
      gl.depthMask(false);
      if(this.cameraMode===0||shot)spray(p,angle,race.speed);
      if(race.rival&&race.mode!=='time'&&race.eventKind!=='trial'&&race.eventKind!=='grid'&&Math.abs(race.rivalS-race.s)<65){
        const q=worldAt(this.track,race.rivalS,race.rivalLateral);
        spray(q,q.heading+race.rivalYaw,race.rivalSpeed);
      }
      for(const o of race.netOpponents||[])if(Math.abs(o.s-race.s)<65){
        const q=worldAt(this.track,o.s,o.lateral);
        spray(q,q.heading+o.yaw,o.speed);
      }
      gl.depthMask(true);
    }
    if(racing&&!race.wet&&(mode==='race'||replay)){
      const emit=(q,a,thin=false)=>{
        const chance=1-Math.exp(-dt*(thin?14:50));
        for(const side of [-1,1])if(this.particles.length<48&&Math.random()<chance)this.particles.push({
          x:q.x+Math.cos(a)*side*.8-Math.sin(a)*1.4,y:q.y+.25,z:q.z-Math.sin(a)*side*.8-Math.cos(a)*1.4,
          life:thin?.6:1,size:thin?.1+Math.random()*.08:.18+Math.random()*.16,thin
        });
      };
      if(race.speed>12&&race.drift>.3)emit(p,angle);
      const opponents=race.netOpponents||(race.mode!=='time'&&race.eventKind!=='trial'?[{s:race.rivalS,lateral:race.rivalLateral,yaw:race.rivalYaw,speed:race.rivalSpeed,drift:race.rivalDrift,slipAngle:race.rivalSlip}]:[]);
      for(const o of opponents)if(Math.abs(o.s-race.s)<60&&o.speed>15&&o.drift>.3&&Math.abs(o.slipAngle||0)>.1){
        const q=worldAt(this.track,o.s,o.lateral);emit(q,q.heading+o.yaw,true);
      }
    }
    if(this.particles.length){
      gl.depthMask(false);this.particles=this.particles.filter(v=>v.life>0&&!race?.wet);
      for(const v of this.particles){
        v.life-=dt*.85;v.y+=dt*.35;v.size+=dt*(v.thin?.32:.65);
        this.draw(this.smoke,transform(v.x,v.y,v.z,v.life,v.size),v.life*.13);
      }
      gl.depthMask(true);
    }
    if(!shot&&racing&&this.cameraMode===3){const use3D=this.cabin.status!=='error';this.renderMirror(race,p,angle,day,sky,w,h,!use3D);if(use3D)this.cabinActive=this.cabin.draw(this,race,driverPose,{day,fov:cabinFov,hands:options.cabinHands,song:options.song,reducedMotion:this.reducedMotion?.matches},this.mirrorTexture);if(use3D&&!this.cabinActive)this.renderMirror(race,p,angle,day,sky,w,h);document.body.classList.toggle('cabin-3d',this.cabinActive);}
  }
  setEnvironmentDetail(level,textureLevel=level){
    this.textureLevel=textureLevel;
    if(this.track&&this.materials?.requested!==textureLevel)this.materials?.select(textureLevel);
    if(this.environmentDetail===level)return;
    this.environmentDetail=level;
    this.routeWarmAt=-Infinity;
    if(level===0){this.clearRouteModels();return;}
    for(const [key,model] of this.routeModels||[]){
      if(model.detail<=level)continue;
      model.dispose();this.routeModels.delete(key);
      if(this.routeLoading===model)this.routeLoading=null;
    }
  }
  setDetailedScenery(enabled){
    if(this.detailedScenery===enabled)return;
    this.detailedScenery=enabled;
    this.selectSceneProgram();
    if(!enabled){
      const gl=this.gl;
      for(const entry of this.spectatorMeshes?.values()||[])if(entry.mesh)gl.deleteBuffer(entry.mesh.buffer);
      this.spectatorMeshes?.clear();
      this.puddleAssetRequest=null;
      this.puddleShapes=null;
      this.roadEffectsImage=null;
      this.roadEffectsLoaded=false;
      if(this.roadEffects)gl.deleteTexture(this.roadEffects);
      this.roadEffects=null;
      if(this.skidMesh)gl.deleteBuffer(this.skidMesh.buffer);
      this.skidMesh=null;
    }
    if(this.track)this.setTrack(this.track);
  }
  clearRouteModels(){
    for(const model of this.routeModels?.values()||[])model.dispose();
    this.routeModels?.clear();
    this.routeLoading=null;
    this.routeWarmAt=-Infinity;
  }
  invalidateSceneryModel(key){
    const model=this.routeModels?.get(key);
    if(!model)return;
    model.dispose();
    if(this.routeLoading===model)this.routeLoading=null;
    this.routeModels.delete(key);
    this.routeWarmAt=-Infinity;
  }
}
