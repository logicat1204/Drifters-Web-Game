import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';
import {EnvironmentMaterials} from '../js/environment-materials.mjs';
import {Renderer} from '../js/renderer.js';

function setup(t){
 const pending=new Map(),deleted=[];
 const original=globalThis.Image;
 t.after(()=>{if(original)globalThis.Image=original;else delete globalThis.Image;});
 globalThis.Image=class {
  set src(url){pending.set(url.split('/').pop(),this);}
 };
 let next=0;
 const gl={
  createTexture:()=>++next,deleteTexture:tex=>deleted.push(tex),
  getExtension:()=>null,getParameter:()=>2048,
  activeTexture(){},bindTexture(){},pixelStorei(){},texImage2D(){},texParameteri(){},generateMipmap(){}
 };
 return {materials:new EnvironmentMaterials(gl,true),pending,deleted};
}

test('automatic detail changes use one image tier, manual changes release GPU sheets and ignore late loads',async t=>{
 const {materials,pending,deleted}=setup(t);
 const renderer=Object.assign(Object.create(Renderer.prototype),{track:{},materials});
 pending.get('scenery.webp').onload();
 assert.equal(await materials.atlasReady,true);
 renderer.setEnvironmentDetail(1,1);
 const medium=materials.ready;
 renderer.setEnvironmentDetail(2,1);
 assert.equal(materials.ready,medium);
 assert.equal(pending.size,3);
 renderer.setEnvironmentDetail(2);
 pending.get('landscape-2048.webp').onload();
 pending.get('pavement-2048.webp').onload();
 assert.equal(await materials.ready,true);
 const old=[materials.land,materials.road];
 pending.get('landscape-1024.webp').onload();
 pending.get('pavement-1024.webp').onload();
 assert.equal(await medium,false);
 assert.equal(materials.level,2);
 renderer.setEnvironmentDetail(0);
 pending.get('pavement-512.webp').onload();
 assert.equal(await materials.ready,true);
 assert.ok(!materials.land&&materials.road);
 assert.ok(old.every(tex=>deleted.includes(tex)));
});

test('missing images leave the original atlas available without HD samplers',async t=>{
 const {materials,pending}=setup(t);
 pending.get('scenery.webp').onerror();
 await Promise.resolve();
 pending.get('atlas.png').onload();
 assert.equal(await materials.atlasReady,true);
 const request=materials.select(1);
 pending.get('landscape-1024.webp').onerror();
 pending.get('pavement-1024.webp').onerror();
 assert.equal(await request,false);
 assert.ok(materials.base&&!materials.land&&!materials.road);
});

test('shipped WebGL textures have power-of-two dimensions and cutout alpha',async()=>{
 const images={'scenery.webp':2048,'pavement-512.webp':512};
 for(const size of [1024,2048]){
  images['landscape-'+size+'.webp']=size;
  images['pavement-'+size+'.webp']=size;
 }
 for(const [name,size] of Object.entries(images)){
  const {width,height,hasAlpha}=await sharp(fileURLToPath(new URL('../assets/environment/'+name,import.meta.url))).metadata();
  assert.equal(width,size,name);
  assert.equal(height,size,name);
  if(!name.startsWith('pavement'))assert.equal(hasAlpha,true,name);
 }
});
