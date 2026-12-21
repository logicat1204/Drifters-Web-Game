// Repack the original 8x8 sheet without changing any material IDs or GLB data.
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';
import {TEXTURES as T} from '../js/scenery-assets.mjs';
import {TRACKSIDE_TILES as P} from '../js/trackside-assets.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const src=name=>sharp(path('materials/'+name+'.png'));
const out=name=>path('../assets/environment/'+name);
const original=name=>sharp(path('../assets/touge_city_assets/textures/'+name+'.png'));
const clamp=x=>Math.max(0,Math.min(255,Math.round(x)));
const pixels=(data,width,height,channels=4)=>sharp(data,{raw:{width,height,channels}});
const base=await sharp(out('atlas.png')).ensureAlpha().raw().toBuffer();
const detail=Buffer.alloc(2048*2048*4);
const canvasSize=2048;

async function blit(target,input,x,y,w,h){
 const pad=w/32;
 const data=await sharp(input).resize(w-pad*2,h-pad*2,{fit:'fill'}).ensureAlpha()
  .extend({left:pad,right:pad,top:pad,bottom:pad,extendWith:'copy'}).raw().toBuffer();
 for(let i=0;i<h;i++)data.copy(target,((i+y)*canvasSize+x)*4,i*w*4,(i+1)*w*4);
}
const replace=(tile,input)=>blit(base,input,tile%8*256,Math.floor(tile/8)*256,256,256);

// Key the residual pale matte out of the understory sheet before generating mipmaps.
async function plant(sheet,index,cols,rows){
 const width=1536/cols,height=1024/rows;
 const data=await src(sheet).extract({left:index%cols*width,top:Math.floor(index/cols)*height,width,height}).ensureAlpha().raw().toBuffer();
 for(let p=0;p<data.length;p+=4){
  const r=data[p],g=data[p+1],b=data[p+2],a=data[p+3];
  const edge=Math.min(p/4%width,width-1-p/4%width);
  const alpha=sheet==='understory'?Math.min((a-115)*3,(232-Math.min(r,g,b))*4):a*1.15-15;
  data[p+3]=clamp(Math.min(alpha,edge*65));
  // Tame yellow sunlight on evergreen foliage so headlights can tint the canopy.
  if(g>r&&g>b){
   data[p]=clamp(r*.78);data[p+1]=clamp(g*.94);data[p+2]=clamp(b*.84+g*.23);
  }
 }
 return pixels(data,width,height).png().toBuffer();
}
const species=[T.sprite_tree_cedar,T.sprite_tree_pine,T.sprite_tree_green,T.sprite_tree_autumn];
for(const [i,tile] of species.entries()){
 const tree=await plant('canopy',i,4,1);
 await replace(tile,tree);
 await blit(detail,tree,i*512,0,512,1024);
 for(let v=0;v<2;v++){
  const variant=await plant('grove',i*2+v,4,2);
  await blit(detail,variant,1024+i*256,1024+v*512,256,512);
  if(i===3&&v===0)await replace(P.sprite_maple_red,variant);
 }
}
for(const [i,id] of [P.sprite_bamboo,P.sprite_fern,P.sprite_ginkgo,P.sprite_hydrangea,P.sprite_sakura,P.sprite_susuki].entries()){
 await replace(id,await plant(i===2||i===4?'understory':'verge',i,3,2));
}
const facades=[T.facade_apartment,T.facade_office,T.facade_shop,T.facade_apartment_night,T.facade_office_night,T.facade_shop_night];
for(const [i,id] of facades.entries()){
 await replace(id,await src('facades').extract({left:i%3*512+3,top:Math.floor(i/3)*512+3,width:506,height:506}).png().toBuffer());
}
// Keep the same three mountain slots. Stitch them around the skyline in the renderer.
const ridge=await src('ridge').ensureAlpha().raw().toBuffer();
for(let x=0;x<2172;x++){
 for(let y=0;y<724;y++){
  const p=(y*2172+x)*4;
  if(Math.min(ridge[p],ridge[p+1],ridge[p+2])<205)break;
  ridge[p+3]=0;
 }
}
for(const [i,id] of [T.mountains_far,T.mountains_mid,T.mountains_near].entries()){
 await replace(id,await pixels(ridge,2172,724).extract({left:i*724,top:0,width:724,height:724}).png().toBuffer());
}

// Offset the source by half a period and feather across the join in the interior.
function periodic(data,n,channels){
 const margin=Math.floor(n*.08),size=n-margin;
 const result=Buffer.alloc(size*size*channels);
 const weight=i=>i<margin?.5+.5*Math.cos(Math.PI*i/margin):0;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const sx=(x+Math.floor(size/2))%size,sy=(y+Math.floor(size/2))%size;
  const u=weight(sx),v=weight(sy);
  const p=(sy*n+sx)*channels;
  for(let c=0;c<channels;c++){
   const row=j=>data[j+c]*(1-u)+(u?data[j+c+size*channels]*u:0);
   result[(y*size+x)*channels+c]=clamp(row(p)*(1-v)+(v?row(p+size*n*channels)*v:0));
  }
 }
 return pixels(result,size,size,channels);
}
for(const [i,id] of [T.rock_cliff,P.wall_mossy,T.grass,T.concrete_wall].entries()){
 const crop=await src('stone').extract({left:i%2*627+9,top:Math.floor(i/2)*627+9,width:609,height:609}).raw().toBuffer();
 const tile=await periodic(crop,609,3).linear(i===2?[1.06,1.28,1.26]:[1,1,1],i===2?[0,4,12]:[0,0,0]).png().toBuffer();
 await replace(id,tile);
 await blit(detail,tile,i%2*512,1024+Math.floor(i/2)*512,512,512);
}

// Profile the original rail with pressed steel ribs, paired fasteners and oxidized seams.
const steel=await original('guardrail_metal').resize(480,120,{fit:'fill'}).removeAlpha().raw().toBuffer();
let seed=399;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
for(let x=0;x<480;x++){
 const stain=random()**8*36;
 for(let y=0;y<120;y++){
  const offset=(y*480+x)*3,dx=x%240-120,dy=y%60-30;
  const bolt=Math.hypot(dx*2.55,dy);
  const light=30*Math.sin(y*Math.PI/30)-13*Math.cos(y*Math.PI/15)+random()*18-7;
  const rust=stain*(y/119)**2+Math.max(0,1-Math.abs(dx)/5)*34;
  for(let c=0;c<3;c++){
   const value=steel[offset+c]*.55+88+light-rust*(.52+c*.46);
   steel[offset+c]=clamp(bolt<5?158-dy*19:bolt<7?65:value);
  }
 }
}
await replace(T.guardrail_metal,await pixels(steel,480,120,3).png().toBuffer());

// G carries diffuse aggregate, R/B carry tangent slopes. Preserve the old broad
// tonal variation. The same sample feeds wet specular and dry day/night shading.
const scan=await periodic(await src('pavement').greyscale().raw().toBuffer(),1254,1).png().toBuffer();
for(const size of [512,1024,2048]){
 const gray=await sharp(scan).resize(size,size).greyscale().raw().toBuffer();
 const old=await original('asphalt').resize(size,size).greyscale().raw().toBuffer();
 const packed=Buffer.alloc(size*size*3);
 // Sparse branching fissures in the aggregate, with a hairline of brighter debris.
 let state=453;
 const jitter=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)-.5;
 const crack=(x,y,angle,length)=>{
  for(let i=0;i<length;i++){
   angle+=jitter()*.48;
   const a=angle+jitter()*1.35,dx=Math.cos(a)/480,dy=Math.sin(a)/480;
   for(let j=0;j<=6;j++){
    const px=Math.floor((x+dx*j/6)*size),py=Math.floor((y+dy*j/6)*size);
    const p=py*size+px;
    if(px<2||py<2||px>=size-2||py>=size-2)return;
    gray[p]=Math.min(gray[p],26+Math.abs(i/length-.5)*60);
    if(size===2048)gray[p+1]=Math.min(gray[p+1],52);
   }
   x+=dx;y+=dy;
   if(length>55&&i%39===18)crack(x,y,a+1.1,23);
  }
 };
 crack(.17,.74,-.67,124);
 crack(.78,.1,1.45,81);
 for(let p=0;p<gray.length;p++){
  const x=p%size;
  const dx=gray[p+(x===0?size-1:-1)]-gray[p+(x===size-1?1-size:1)];
  const dy=gray[(p-size+gray.length)%gray.length]-gray[(p+size)%gray.length];
  const grain=size===2048?(random()-.5)*14:0;
  packed[p*3]=clamp(128+dx*1.4);
  packed[p*3+1]=clamp(61+(gray[p]-71)*1.16+(old[p]-60)*.45+grain);
  packed[p*3+2]=clamp(128+dy*1.4);
 }
 await pixels(packed,size,size,3).webp({quality:88}).toFile(out('pavement-'+size+'.webp'));
}
for(const size of [1024,2048]){
 await pixels(detail,2048,2048).resize(size,size).webp({quality:86,alphaQuality:85}).toFile(out('landscape-'+size+'.webp'));
}
await pixels(base,2048,2048).webp({quality:91,alphaQuality:90}).toFile(out('scenery.webp'));
await src('storm').resize(2048,1024).webp({quality:90}).toFile(out('storm.webp'));
