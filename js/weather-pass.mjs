import {boundsDistance} from './scene-batches.mjs';
import {viewPlanes,chunkVisible} from './render-performance.mjs';

// Transform the frustum planes by the same reflection used in the vertex shader.
// This keeps the original chunk bounds and works on uphill and downhill roads.
export function reflectionPlanes(view,projection,origin,gx,gz,out){
 const planes=viewPlanes(view,projection,out);
 const offset=origin[1]-gx*origin[0]-gz*origin[2];
 for(let i=0;i<24;i+=4){
  const y=planes[i+1];
  planes[i]+=2*gx*y;
  planes[i+1]=-y;
  planes[i+2]+=2*gz*y;
  planes[i+3]+=2*offset*y;
 }
 return planes;
}

// A single auxiliary RGBA8 target. Clear days store sun-space height.
// In rain, the same texture unit instead carries a low resolution reflection.
export function weatherBudget(level,day,wet,mirror=false){
 if(!level||mirror)return 0;
 if(wet)return level===2?384:0;
 if(day)return level===2?1024:512;
 return 0;
}
export function tunnelExposure(tunnels,s){
 for(const t of tunnels){
  if(s<t.start||s>t.end)continue;
  const x=Math.min(1,(s-t.start)/9,(t.end-s)/9);
  return 1-x*x*(3-2*x);
 }
 return 1;
}

const sunProjection=`
 vec3 sunSpace(vec3 delta){
   return vec3((delta.xz-vec2(-.412,.471)*delta.y)/48.,-delta.y/48.);
 }`;
const vs=`
 attribute vec3 aPos;
 attribute vec4 aSurface,aColor;
 uniform vec3 uOrigin;
 uniform float uRain,uDay;
 uniform vec2 uGrade;
 uniform mat4 uView,uProjection;
 varying vec4 vColor,vUv;
 varying float vHeight;
 ${sunProjection}
 void main(){
  vec3 d=aPos-uOrigin;
  vHeight=d.y-dot(d.xz,uGrade);
  vColor=aColor;
  vUv=vec4(aSurface.xy,uDay>.5?aSurface.z:aSurface.w,aPos.y-uOrigin.y);
  if(uRain>.5){
    vec3 p=aPos;
    p.y-=2.*vHeight;
    gl_Position=uProjection*uView*vec4(p,1.);
  }else gl_Position=vec4(sunSpace(d),1.);
 }`;
const fs=`
 #ifdef GL_FRAGMENT_PRECISION_HIGH
 precision highp float;
 #else
 precision mediump float;
 #endif
 uniform float uRain,uDay;
 uniform sampler2D uAtlas;
 varying vec4 vColor,vUv;
 varying float vHeight;
 void main(){
  float tile=floor(vUv.z+.5);
  if(uRain>.5&&(vHeight<.15||tile==0.||tile==11.||tile==-21.))discard;
  bool foliage=(tile>=29.&&tile<=32.)||(tile>=42.&&tile<=48.);
  vec4 t=vec4(1.);
  if(foliage||(uRain>.5&&tile>=0.)){
   vec2 cell=vec2(mod(tile,8.),floor(tile/8.));
   t=texture2D(uAtlas,(cell*256.+8.+240.*vec2(fract(vUv.x),1.-fract(vUv.y)))/2048.);
   if(t.a<.48)discard;
  }
  if(uRain<.5){
   gl_FragColor=vec4(vec3(.5+vUv.w/96.),1.);
  }else{
   vec3 c=t.rgb*vColor.rgb;
   float windows=tile>=5.&&tile<=10.?smoothstep(.4,.85,c.r):0.;
   gl_FragColor=vec4(c*mix(.12+windows,.69,uDay)+c*max(vColor.a,0.),1.);
  }
 }`;

function program(gl){
 const result=gl.createProgram();
 for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,src);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
  gl.attachShader(result,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(result);
 if(!gl.getProgramParameter(result,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(result));
 const attrs=['aPos','aColor','aSurface'].map(name=>gl.getAttribLocation(result,name));
 const uniforms={};
 for(const name of ['uView','uProjection','uOrigin','uGrade','uDay','uRain','uAtlas'])uniforms[name]=gl.getUniformLocation(result,name);
 return {result,attrs,uniforms};
}

export class WeatherPass {
 constructor(gl){this.gl=gl;this.size=0;this.origin=[0,0,0];}
 resize(size){
  const gl=this.gl;
  if(this.target){
   gl.deleteFramebuffer(this.target);gl.deleteRenderbuffer(this.depth);gl.deleteTexture(this.texture);
   this.target=this.depth=this.texture=null;
  }
  this.size=size;this.scene=null;
  if(!size)return;
  this.pipeline??=program(gl);
  this.target=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);
  this.texture=gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D,this.texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,wrap,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.texture,0);
  this.depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,this.depth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depth);
  const valid=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if(!valid)throw Error('Weather framebuffer incomplete');
 }
 update(renderer,view,projection,p,grade,day,wet,mirror,enabled){
  const level=mirror||!enabled?0:renderer.environmentDetail;
  const size=weatherBudget(level,day,wet);
  if(!mirror&&!this.failed&&this.size!==size){
   try{this.resize(size);}catch(error){
    this.failed=error;this.resize(0);
    console.warn('Weather fallback',error);
   }
  }
  let mode=0;
  if(size&&this.texture&&renderer.atlasLoaded&&(!wet||renderer.rainExposure>0)){
   const x=p.x+(wet?0:Math.sin(p.heading)*14),z=p.z+(wet?0:Math.cos(p.heading)*14);
   // Quantize sunlight to whole texels to avoid swimming shadows on camera movement.
   if(wet||this.scene!==renderer.scene||Math.hypot(x-this.origin[0],p.y-this.origin[1],z-this.origin[2])>10){
    const snap=v=>Math.round(v*size/96)*96/size;
    this.origin=wet?[x,p.y,z]:[snap(x),Math.round(p.y),snap(z)];
    this.draw(renderer,view,projection,p,grade,day,wet);
    this.scene=renderer.scene;
   }
   mode=wet?2:1;
  }
  this.bind(renderer,level,mode);
 }
 bind(renderer,level=0,mode=0){
  const gl=this.gl,u=renderer.uniforms;
  this.mode=mode;
  this.restoreTexture(renderer);
  gl.uniform3fv(u.uWeatherOrigin,this.origin);
  gl.uniform4f(u.uWeather,level,mode,1/gl.drawingBufferWidth,1/gl.drawingBufferHeight);
 }
 restoreTexture(renderer){
  const gl=this.gl;
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D,this.mode?this.texture:renderer.atlas);
  gl.activeTexture(gl.TEXTURE0);
 }
 draw(renderer,view,projection,p,grade,day,wet){
  const gl=this.gl,{result,attrs,uniforms:u}=this.pipeline,scene=renderer.scene;
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);gl.viewport(0,0,this.size,this.size);
  gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.useProgram(result);
  gl.uniformMatrix4fv(u.uView,false,view);gl.uniformMatrix4fv(u.uProjection,false,projection);
  const gx=Math.sin(p.heading)*grade,gz=Math.cos(p.heading)*grade;
  gl.uniform3fv(u.uOrigin,this.origin);gl.uniform2f(u.uGrade,gx,gz);
  if(wet)this.planes=reflectionPlanes(view,projection,this.origin,gx,gz,this.planes);
  gl.uniform1f(u.uRain,wet?1:0);gl.uniform1f(u.uDay,day?1:0);gl.uniform1i(u.uAtlas,1);
  gl.bindBuffer(gl.ARRAY_BUFFER,scene.buffer);
  for(let i=0;i<3;i++){
   gl.enableVertexAttribArray(attrs[i]);
   gl.vertexAttribPointer(attrs[i],i?4:3,gl.FLOAT,false,56,[0,24,40][i]);
  }
  let count=0,vertices=0;
  for(const chunk of scene.frontChunks){
   if(chunk.kind==='terrain')continue;
   if(wet?!chunkVisible(chunk,this.planes,this.origin,62):boundsDistance(chunk,this.origin)>76)continue;
   if(renderer.sceneMultiDraw){
    scene.firsts[count]=chunk.first;scene.counts[count]=chunk.count;
   }else gl.drawArrays(gl.TRIANGLES,chunk.first,chunk.count);
   count++;vertices+=chunk.count;
  }
  if(renderer.sceneMultiDraw&&count)renderer.sceneMultiDraw.multiDrawArraysWEBGL(gl.TRIANGLES,scene.firsts,0,scene.counts,0,count);
  renderer.stats.drawCalls+=renderer.sceneMultiDraw?Number(count>0):count;
  renderer.stats.vertices+=vertices;
  renderer.stats.weatherVertices=vertices;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  gl.enable(gl.BLEND);gl.useProgram(renderer.program);renderer.boundBuffer=null;
 }
}

export const WEATHER_GLSL=`
 uniform vec3 uWeatherOrigin;
 uniform vec4 uWeather;
 uniform sampler2D uWeatherMap;
 ${sunProjection}
 float sunOcclusion(vec3 p){
   vec3 delta=p-uWeatherOrigin;
   vec2 uv=sunSpace(delta).xy*.5+.5;
   float edge=max(abs(uv.x-.5),abs(uv.y-.5));
   if(edge>=.5)return 0.;
   float stored=texture2D(uWeatherMap,uv).r;
   return smoothstep(.003,.009,stored-.5-delta.y/96.)*(1.-smoothstep(.36,.5,edge));
 }
 // Integrate an ellipsoidal light volume only along the visible ray segment.
 // The fragment depth clips the light at the first opaque surface.
 float lightVolume(vec3 path,vec3 offset,vec3 scale){
   vec3 d=path*scale,o=offset*scale;
   float len=max(length(d),.0001);
   vec3 ray=d/len;
   float center=dot(o,ray),r2=max(0.,1.-dot(o-ray*center,o-ray*center));
   float extent=sqrt(r2);
   float span=max(0.,min(len,center+extent)-max(0.,center-extent));
   return span*r2*.5;
 }
 vec3 scatter(vec3 world){
   if(uWeather.x<.5)return vec3(0.);
   vec3 path=world-uEye;
   float wet=uWet*(1.-uTunnel);
   vec3 radiance=vec3(0.);
   if(uDay<.5||uTunnel>.1||wet>.0){
     float lamps=0.;
     for(int i=0;i<3;i++){
       if(uStreetLights[i].w>0.){
         vec3 o=uStreetLights[i].xyz+vec3(0.,5.8,0.)-uEye;
         lamps+=uStreetLights[i].w*(lightVolume(path,o-vec3(0.,1.6,0.),vec3(.37,.26,.37))
           +2.35*lightVolume(path,o,vec3(1.22)));
       }
     }
     radiance+=vec3(1.,.81,.55)*lamps*(.083+wet*.13)*(1.-uDay*.48);
     if(uHeadlights>.5){
       vec3 forward=vec3(uForward.x,uCarSlope,uForward.y);
       vec3 side=vec3(uForward.y,0.,-uForward.x);
       mat3 basis=mat3(side,vec3(0.,1.,0.),forward);
       vec3 localRay=path*basis,localCenter=(uCar-uEye)*basis+vec3(0.,.95,15.);
       localRay.y-=localRay.z*uCarSlope;
       localCenter.y-=(localCenter.z-15.)*uCarSlope;
       float haze=lightVolume(localRay,localCenter,vec3(.215,.42,.072));
       radiance+=vec3(.72,.85,1.)*haze*(.045+.153*wet)*(1.-uDay*.6);
     }
   }
   if(uWeather.y==1.&&uWeather.x>1.5&&uWet<.5&&uTunnel<.1){
     float dist=length(path);
     vec3 segment=path*min(1.,36./max(.01,dist));
     float shafts=3.-sunOcclusion(uEye+segment*.25)-sunOcclusion(uEye+segment*.55)-sunOcclusion(uEye+segment*.86);
     radiance+=vec3(1.,.90,.67)*shafts*.014*smoothstep(6.,40.,dist);
   }
   return radiance;
 }
`;
