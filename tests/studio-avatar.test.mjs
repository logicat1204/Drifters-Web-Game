import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import {avatarLayers,classicAvatar,defaultAvatar,validateAvatar} from '../js/avatar.mjs';
import {defaultStudioAvatar,studioOptions,STUDIO_AVATAR_DIR,studioPieceUrl,studioAvatarWithItem} from '../js/studio-avatar.mjs';
import {STUDIO_SHOP} from '../js/studio-shop.mjs';
import {avatarSvg,profileUpdate} from '../server/store.mjs';

const origin=new URL('../',import.meta.url);
const asset=url=>readFile(new URL('.'+url,origin));

test('the 70 interchangeable studio pieces and the body share a transparent portrait canvas',async()=>{
  const options=studioOptions();
  assert.deepEqual(Object.fromEntries(Object.entries(options).map(([slot,pieces])=>[
    slot,pieces.filter(([id])=>id!=='none').length
  ])),{outfit:20,expression:20,hair:20,accessory:10,skin:3});
  const paths=[
    STUDIO_AVATAR_DIR+'/female/body.png',
    ...Object.entries(options).flatMap(([slot,pieces])=>pieces.map(([id])=>studioPieceUrl('female',slot,id)).filter(Boolean))
  ];
  assert.equal(new Set(paths).size,71);
  const body=await sharp(await asset(paths[0])).raw().toBuffer();
  for(const url of paths){
    const input=sharp(await asset(url));
    const {width,height,format,hasAlpha}=await input.metadata();
    assert.deepEqual({width,height,format,hasAlpha},{width:480,height:640,format:'png',hasAlpha:true},url);
    const alpha=(await input.stats()).channels[3];
    assert.equal(alpha.min,0,url);
    assert.ok(alpha.max>=200,url);
    assert.ok(alpha.mean>0.1&&alpha.mean<220,url);
    if(url.includes('/outfit/')){
      const cloth=await input.raw().toBuffer();
      for(let offset=470*480*4+3;offset<body.length;offset+=4){
        if(body[offset]>180)assert.ok(cloth[offset]>=45,`${url} leaves uncovered torso below the neckline`);
      }
    }
    if(url.includes('/hair/')){
      const hair=await input.raw().toBuffer();
      for(const [start,end] of [[176,198],[280,304]]){
        let coverage=0;
        for(let y=210;y<225;y++)for(let x=start;x<end;x++)coverage+=hair[(y*480+x)*4+3]/255;
        assert.ok(coverage<0.1*(end-start)*15,`${url} obstructs the center of an eye`);
      }
    }
  }
});

test('male studio pieces use the same 480 by 640 canvas and boutique clothes are available to owners',async()=>{
  const basic=studioOptions('male');
  const counts=Object.fromEntries(Object.entries(basic).map(([slot,items])=>[
    slot,items.filter(([id])=>id!=='none').length
  ]));
  assert.deepEqual(counts,{outfit:15,expression:7,accessory:7,hair:10,skin:3});
  const shop=STUDIO_SHOP.filter(item=>item.bases.includes('male'));
  assert.equal(shop.length,10);
  const options=studioOptions('male','en',shop.map(item=>item.id));
  assert.equal(options.outfit.length,25);
  const files=[STUDIO_AVATAR_DIR+'/male/body.png',...Object.entries(options).flatMap(([slot,pieces])=>
    pieces.map(([id])=>studioPieceUrl('male',slot,id)).filter(Boolean)
  )];
  assert.equal(new Set(files).size,50);
  for(const url of files){
    const {width,height,hasAlpha,format}=await sharp(await asset(url)).metadata();
    assert.deepEqual({width,height,format,hasAlpha},{width:480,height:640,format:'png',hasAlpha:true},url);
  }
  const male=defaultStudioAvatar('male'),item=shop[0],avatar=studioAvatarWithItem(male,item);
  const profile={displayName:'Piloto',defaultCar:'ae86',cars:['ae86'],focusType:'balance',arcadeStage:0,cosmetics:[],avatar:male,portraitMode:'avatar'};
  assert.throws(()=>profileUpdate(profile,{avatar}),/inventario/);
  assert.deepEqual(profileUpdate({...profile,cosmetics:[item.id]},{avatar}).avatar,avatar);
  assert.match(avatarSvg(avatar,true),/<image x="16" width="480" height="640"/);
});

test('female boutique clothing keeps its own inventory IDs and exposes arms on sleeveless outfits',async()=>{
  const shop=STUDIO_SHOP.filter(item=>item.bases.includes('female'));
  assert.equal(shop.length,10);
  const items=shop.map(item=>item.id);
  assert.equal(studioOptions('female','es',items).outfit.length,30);
  assert.equal(studioOptions('male','es',items).outfit.length,15);
  const female=defaultStudioAvatar('female');
  for(const item of shop){
    const avatar=studioAvatarWithItem(female,item);
    const [body,outfit]=avatarLayers(avatar);
    assert.equal(body.url,STUDIO_AVATAR_DIR+'/female/'+(item.fullArms?'body-full':'body')+'.png');
    for(const layer of [body,outfit]){
      const {width,height,hasAlpha}=await sharp(await asset(layer.url)).metadata();
      assert.deepEqual({width,height,hasAlpha},{width:480,height:640,hasAlpha:true},layer.url);
    }
  }
  const avatar=studioAvatarWithItem(female,shop[0]);
  assert.throws(()=>validateAvatar({...avatar,outfit:[avatar.outfit]}),/outfit/);
  const profile={displayName:'Piloto',defaultCar:'ae86',cars:['ae86'],focusType:'balance',arcadeStage:0,cosmetics:['studio.male.outfit.boutique-01'],avatar:female,portraitMode:'avatar'};
  assert.throws(()=>profileUpdate(profile,{avatar}),/inventario/);
  assert.deepEqual(profileUpdate({...profile,cosmetics:[shop[0].id]},{avatar}).avatar,avatar);
});

test('the studio recipe is validated, persists in profile updates and renders in layer order',async()=>{
  const studio={...defaultStudioAvatar(),outfit:'clothes-20',expression:'expression-20',hair:'hair-20',accessory:'accessory-10',skin:'light-tan'};
  const profile={displayName:'Piloto',defaultCar:'ae86',cars:['ae86'],focusType:'balance',arcadeStage:0,cosmetics:[],avatar:defaultAvatar(),portraitMode:'avatar'};
  assert.deepEqual(profileUpdate(profile,{avatar:studio}).avatar,studio);
  assert.deepEqual(classicAvatar(studio),studio);
  assert.throws(()=>validateAvatar({...studio,base:'male'}),/Base/);
  assert.throws(()=>validateAvatar({...studio,hair:'../../body.png'}),/hair/);
  assert.throws(()=>validateAvatar({...studio,skin:['pale']}),/tono de piel/);
  assert.throws(()=>profileUpdate(profile,{avatar:defaultAvatar()}),/inventario/);
  const layers=avatarLayers(studio);
  assert.deepEqual(layers.map(({id})=>id.split('/')[2]),['body','outfit','expression','accessory','hair']);
  assert.equal(avatarLayers(defaultStudioAvatar()).length,4);
  const svg=avatarSvg(studio,true);
  const rasters=[...svg.matchAll(/<image x="16" width="480" height="640" href="data:image\/png;base64,([^"]+)"/g)];
  assert.equal(rasters.length,5);
  for(const [index,layer] of layers.entries())assert.deepEqual(Buffer.from(rasters[index][1],'base64'),await asset(layer.url));
});

test('skin options recolor only the same body without moving or covering any other layer',async()=>{
  const {skin,...older}=defaultStudioAvatar();
  assert.equal(validateAvatar(older).skin,'original');
  const avatar={...defaultStudioAvatar(),expression:'expression-20'};
  const originalLayers=avatarLayers(avatar);
  const render=async value=>sharp(Buffer.from(avatarSvg(value,true))).ensureAlpha().raw().toBuffer();
  const original=await render(avatar);
  const forehead=4*(160*512+256);
  const chest=4*(544*512+256);
  const brightness=image=>image[forehead]+image[forehead+1]+image[forehead+2];
  for(const [tone,lighter] of [['pale',true],['light-tan',false]]){
    const value={...avatar,skin:tone},layers=avatarLayers(value);
    assert.equal(layers[0].url,originalLayers[0].url);
    assert.deepEqual(layers.slice(1),originalLayers.slice(1));
    const output=await render(value);
    assert.equal(output.length,original.length);
    assert.equal(brightness(output)>brightness(original),lighter);
    assert.ok(Math.abs(brightness(output)-brightness(original))>20);
    assert.deepEqual(output.subarray(chest,chest+4),original.subarray(chest,chest+4));
    for(let offset=3;offset<original.length;offset+=4)assert.equal(output[offset],original[offset]);
  }
});
