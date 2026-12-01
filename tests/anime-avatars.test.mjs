import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,copyFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import sharp from 'sharp';
import {ANIME_RIG,animeAvatar,avatarOptions,avatarLayers,validateAvatar,defaultAvatar,installCosmetics,avatarWithItem} from '../js/avatar.mjs';
import {avatarSvg,Store} from '../server/store.mjs';
import {CosmeticPacks} from '../server/cosmetic-packs.mjs';

test('anime layers register every native piece, preserve alpha and isolate rigs',async()=>{
 for(const base of ['male','female']){
  const avatar=animeAvatar({base}),options=avatarOptions(base,ANIME_RIG);
  for(const slot of ['hair','eyes','mouth','outfit','bottom','accessory','makeup'])for(const [key]of options[slot]){
   const value={...avatar,[slot]:key};assert.equal(validateAvatar(value)[slot],key);
   const svg=avatarSvg(value,true),metadata=await sharp(Buffer.from(svg)).metadata();assert.equal(metadata.width,512);assert.equal(metadata.height,640);
   assert.match(svg,/data:image\/png/);assert.doesNotMatch(svg,/<script|href="https?:/);
   const {channels}=await sharp(Buffer.from(svg)).metadata();assert.equal(channels,4);
  }
  const full=avatarLayers({...avatar,outfit:'racer'});assert.ok(!full.some(l=>l.id.includes('/bottom-')));
  assert.ok(avatarLayers({...avatar,pose:'confident'}).filter(l=>l.transform).length>=4);
  assert.throws(()=>validateAvatar({...avatar,pose:'rotate(90)'}));
  assert.throws(()=>validateAvatar({...avatar,bottomColor:'red" onload="alert(1)'}));
  assert.notEqual(avatarSvg({...avatar,outfit:'shirt',outfitColor:'#b14d3c'}),avatarSvg({...avatar,outfit:'shirt',outfitColor:'#344750'}),'the basic top has an independent color layer');
 }
});
test('anime selections persist and old licenses gain free lower clothes without losing inventory',async()=>{
 const db=new Store(':memory:');
 try{
  const pilot=await db.register('AnimePilot24','anime-password-24');
  db.db.prepare("DELETE FROM inventory WHERE user_id=? AND item_id LIKE '%.bottom.%'").run(pilot.id);
  for(const base of ['female','male']){
   const avatar={...animeAvatar({base}),bottom:'cargo',pose:'confident',hairColor:'#d6b76c'};
   const profile=db.updateProfile(pilot.id,{avatar});assert.deepEqual(profile.avatar,avatar);assert.match(db.portrait(pilot.id,true).bytes.toString(),/rotate\(-3/);
  }
  assert.throws(()=>db.updateProfile(pilot.id,{avatar:{...animeAvatar({base:'female'}),outfit:'dress'}}),/inventario/);
  assert.ok(db.user(pilot.id).cosmetics.includes('female.outfit.jacket'));
 }finally{db.close();}
});
test('v4 packs support lower garments, enforce pose registration and reject mixed rigs',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'touge-anime-')),folder=path.join(root,'assets/shop/packs/v4-test');await mkdir(folder,{recursive:true});
 try{
  await copyFile('assets/avatars/v4/layers/female/bottom-jeans.png',path.join(folder,'image.png'));
  const item={id:'female.bottom.night-jeans',base:'female',slot:'bottom',rig:'portrait-v4-female',poseFamily:'relaxed-front',name:'Jeans nocturnos',price:300,rarity:'rare',layers:{image:'image.png'}};
  await writeFile(path.join(folder,'pack.json'),JSON.stringify({schemaVersion:1,items:['item.json']}));await writeFile(path.join(folder,'item.json'),JSON.stringify(item));
  const packs=new CosmeticPacks(root);installCosmetics(await packs.reload());assert.deepEqual(packs.warnings,[]);
  const avatar=avatarWithItem(animeAvatar({base:'female'}),packs.items[0]);assert.equal(avatar.bottom,'night-jeans');assert.ok(avatarLayers(avatar).some(l=>l.url.includes('/v4-test/')));
  assert.throws(()=>validateAvatar({...defaultAvatar('female'),bottom:'night-jeans'}));
  await writeFile(path.join(folder,'item.json'),JSON.stringify({...item,poseFamily:'crossed-arms'}));assert.deepEqual(await packs.reload(),[]);assert.equal(packs.warnings.length,1);
 }finally{installCosmetics([]);await rm(root,{recursive:true,force:true});}
});
