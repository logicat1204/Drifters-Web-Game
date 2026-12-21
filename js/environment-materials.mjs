// WebGL 1 guarantees eight fragment texture units. 0-5 are used by vehicles,
// the original sheet, cockpit, mirror, sky and optional road effects.
const url=file=>new URL('../assets/environment/'+file,import.meta.url).href;
function decode(file){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(new Error('Missing scenery image: '+file));
  img.src=url(file);
 });
}

export class EnvironmentMaterials {
 constructor(gl,gradients){
  this.gl=gl;
  this.gradients=gradients;
  this.aniso=gl.getExtension('EXT_texture_filter_anisotropic');
  this.limit=this.aniso?Math.min(4,gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1;
  this.maxSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  this.level=-1;
  this.requested=-1;
  this.base=this.upload(1,null,false);
  this.atlasReady=this.loadBase();
 }
 upload(unit,image,repeat){
  const gl=this.gl,tex=gl.createTexture(),target=gl.TEXTURE_2D;
  gl.activeTexture(gl.TEXTURE0+unit);
  gl.bindTexture(target,tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  if(image)gl.texImage2D(target,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  else gl.texImage2D(target,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  const mipmap=image&&(repeat||this.gradients);
  if(mipmap)gl.generateMipmap(target);
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,mipmap?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(target,wrap,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
  // Signs and the road are seen at grazing angles. The large landscape sheet
  // has upright crossed cards and uses ordinary trilinear filtering.
  if(this.aniso&&mipmap&&unit!==7)gl.texParameterf(target,this.aniso.TEXTURE_MAX_ANISOTROPY_EXT,this.limit);
  gl.activeTexture(gl.TEXTURE0);
  return tex;
 }
 async loadBase(){
  try{
   const image=await decode('scenery.webp').catch(()=>decode('atlas.png'));
   this.gl.deleteTexture(this.base);
   this.base=this.upload(1,image,false);
   return true;
  }catch{return false;}
 }
 select(level){
  const target=Math.min(level,this.maxSize>=2048?2:1);
  if(this.requested===target)return this.ready;
  if(this.level===target&&this.road&&(!target||this.land)){
   this.requested=target;
   this.token=null;
   return this.ready=Promise.resolve(true);
  }
  this.requested=target;
  const size=512<<target,token=this.token={};
  const pavement=decode('pavement-'+size+'.webp').catch(()=>null);
  const landscape=target?decode('landscape-'+size+'.webp').catch(()=>null):null;
  // Keep rendering the previous set during decode. Never install stale responses.
  this.ready=Promise.all([pavement,landscape]).then(([road,land])=>{
   if(this.token!==token)return false;
   if(this.road)this.gl.deleteTexture(this.road);
   if(this.land)this.gl.deleteTexture(this.land);
   this.road=road&&this.upload(6,road,true);
   this.land=land&&this.upload(7,land,false);
   this.level=target;
   return !!road&&(!target||!!land);
  });
  return this.ready;
 }
 bind(u){
  const gl=this.gl;
  gl.activeTexture(gl.TEXTURE6);
  gl.bindTexture(gl.TEXTURE_2D,this.road||this.base);
  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D,this.land||this.base);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform2f(u.uMaterials,this.road?1:0,this.land?1:0);
 }
}

// Landscape sheet: four tall trees, four terrain swatches and eight alternative
// crowns. Integer U selects a silhouette. The base atlas repeats the same UVs.
export function surfaceGLSL(gradients){
 const atlasSample=(sampler)=>gradients?
  'texture2DGradEXT('+sampler+',uv,dx,dy)':'texture2D('+sampler+',uv)';
 return `
 uniform sampler2D uPavement,uLandscape;
 uniform vec2 uMaterials;
 vec4 surfaceColor(float tile, bool tree){
   vec2 st=vSurface.xy;
   bool rock=tile==20.||tile==40.||tile==11.||tile==2.;
   bool hd=uMaterials.y>.5&&(tree||rock);
   vec2 origin=vec2(mod(tile,8.),floor(tile/8.))*.125;
   vec2 size=vec2(.125);
   if(hd){
     if(tree){
       float species=mod(tile-30.,4.);
       float variant=floor(st.x);
       origin=vec2(species*.25,0.);
       size=vec2(.25,.5);
       if(variant>.5){
         origin=vec2(.5+species*.125,.5+(variant-1.)*.25);
         size=vec2(.125,.25);
       }
     }else{
       origin=vec2((tile==40.||tile==2.)?.25:0.,(tile==11.||tile==2.)?.75:.5);
       size=vec2(.25);
     }
   }
   vec2 pad=vec2(size.x/32.);
   vec2 span=size-pad*2.;
   vec2 uv=origin+pad+vec2(fract(st.x),1.-fract(st.y))*span;
   ${gradients?`
   vec2 dx=dFdx(st)*vec2(span.x,-span.y),dy=dFdy(st)*vec2(span.x,-span.y);
   float limit=pad.x*2.;
   dx*=min(1.,limit/max(length(dx),.000001));
   dy*=min(1.,limit/max(length(dy),.000001));`:''}
   if(hd)return ${atlasSample('uLandscape')};
   return ${atlasSample('uAtlas')};
 }
 `;
}
