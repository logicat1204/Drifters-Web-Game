import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {server,store,accounts} from '../server.mjs';
import {CARS,TRACKS,createRace,makeTrack,updateRace} from '../js/sim.mjs';
import {RunRecorder} from '../js/replay.mjs';
import {defaultAvatar} from '../js/avatar.mjs';
import {defaultStudioAvatar,studioOptions} from '../js/studio-avatar.mjs';
import {driverInput} from './helpers/reference-driver.mjs';
let base,id=0;
before(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${server.address().port}`;});
after(async()=>{await new Promise(resolve=>server.close(resolve));});
async function request(route,method='GET',data,session,extra={}){return fetch(base+route,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),Origin:base,...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...extra},body:data?JSON.stringify(data):undefined});}
async function register(){const response=await request('/api/register','POST',{username:'HTTPUser'+(++id),email:'http'+id+'@example.test',password:'http-password-24'});assert.equal(response.status,200);const data=await response.json();return {...data,cookie:response.headers.get('set-cookie').split(';')[0]};}
test('HTTP registration checks availability, sets an HttpOnly session and requires onboarding before online',async()=>{
  assert.equal((await request('/api/rooms')).status,401);const session=await register();assert.equal((await request('/api/rooms','GET',null,session)).status,403);const me=await (await request('/api/session','GET',null,session)).json();assert.equal(me.user.id,session.user.id);assert.equal(me.user.onboarded,false);assert.equal(me.csrf,session.csrf);
  const email='http'+id+'@example.test';
  assert.equal(me.user.hasEmail,true);assert.equal(Object.hasOwn(me.user,'email'),false);
  const availability=await (await request('/api/username?name='+session.user.username.toLowerCase())).json();assert.equal(availability.available,false);
  assert.equal((await request('/api/register','POST',{username:session.user.username.toLowerCase(),email:'other@example.test',password:'different-password'})).status,409);
  assert.equal((await request('/api/register','POST',{username:'EmailReuse24',email:email.toUpperCase(),password:'different-password'})).status,409);
  assert.equal((await request('/api/register','POST',{username:'MissingEmail24',password:'different-password'})).status,400);
  const login=await request('/api/login','POST',{email:email.toUpperCase(),password:'http-password-24'});assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Lax/);
  assert.equal((await request('/api/login','POST',{email,password:'wrong-password'})).status,401);
  assert.equal((await request('/api/login','POST',{username:session.user.username,password:'http-password-24'})).status,401);
});
test('legacy accounts can link one unique email and continue with the same license',async()=>{
  const legacy=await store.register('LegacyPilot24','legacy-password-24');
  const response=await request('/api/login','POST',{username:legacy.username,password:'legacy-password-24'});
  const session={...await response.json(),cookie:response.headers.get('set-cookie').split(';')[0]};
  assert.equal(session.user.hasEmail,false);
  const email='legacy-pilot@example.test';
  assert.equal((await request('/api/profile/email','POST',{email,password:'incorrect'},session)).status,401);
  const linked=await request('/api/profile/email','POST',{email,password:'legacy-password-24'},session);
  assert.equal(linked.status,200);assert.equal((await linked.json()).user.id,legacy.id);
  assert.equal((await request('/api/login','POST',{username:legacy.username,password:'legacy-password-24'})).status,401);
  assert.equal((await(await request('/api/login','POST',{email,password:'legacy-password-24'})).json()).user.id,legacy.id);
});
test('license background catalog validates selection and stores the identifier',async()=>{
  const {backgrounds}=await(await request('/api/license-backgrounds')).json();
  assert.deepEqual(backgrounds.slice(0,15).map(item=>item.id),Array.from({length:15},(_,index)=>String(301+index)));
  assert.equal(backgrounds[0].name,'Laguna luminosa');
  assert.deepEqual(backgrounds.slice(-3).map(item=>item.id),['001','002','003']);
  const session=await register();
  assert.equal((await request('/api/profile','PATCH',{licenseBackground:'99999999'},session)).status,400);
  const result=await request('/api/profile','PATCH',{licenseBackground:'301'},session);
  assert.equal(result.status,200);assert.equal((await result.json()).user.licenseBackground,'301');
  assert.equal((await(await request('/api/session','GET',null,session)).json()).user.licenseBackground,'301');
});
test('CSRF and origin checks protect profile writes; identity and car cannot be forged through protected routes',async()=>{
  const s=await register();assert.equal((await request('/api/profile','PATCH',{complete:true},s,{'X-CSRF-Token':'wrong'})).status,403);assert.equal((await request('/api/profile','PATCH',{complete:true},s,{Origin:'https://attacker.example'})).status,403);
  const response=await request('/api/profile','PATCH',{complete:true,displayName:'Takumi personalizado',defaultCar:'r32',userId:'another-user'},s);assert.equal(response.status,200);assert.equal((await response.json()).user.defaultCar,'r32');assert.equal(store.user(s.user.id).displayName,'Takumi personalizado');assert.equal((await request('/api/rooms','GET',null,s)).status,200);
  assert.equal((await request('/server/store.mjs')).status,403);assert.equal((await request('/data/touge.sqlite')).status,403);
});
test('portrait uploads accept bounded images, reject SVG and invalid images, and avatars still work after a photo',async()=>{
  const s=await register(),bytes=await readFile(new URL('../assets/avatars/v2/base-female.png',import.meta.url));
  assert.equal((await request('/api/profile/photo','POST',{image:'data:image/svg+xml;base64,PHN2Zy8+'},s)).status,400);
  assert.equal((await request('/api/profile/photo','POST',{image:'data:image/png;base64,'+Buffer.alloc(40).toString('base64')},s)).status,400);
  assert.equal((await request('/api/profile/photo','POST',{image:'data:image/png;base64,'+bytes.toString('base64')},s)).status,200);
  const photo=await request('/api/profile/photo','GET',null,s);assert.equal(photo.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await photo.arrayBuffer()),bytes);
  const update=await request('/api/profile','PATCH',{complete:true,portraitMode:'photo'},s);const user=(await update.json()).user;assert.equal(user.portraitMode,'photo');assert.equal((await request(user.portraitUrl)).headers.get('content-type'),'image/png');
  assert.equal((await request('/api/profile','PATCH',{portraitMode:'avatar',avatar:{...defaultAvatar('female'),hair:'long',outfit:'hoodie',accessory:'headband'}},s)).status,200);assert.equal((await request('/api/users/'+user.id+'/portrait')).headers.get('content-type'),'image/svg+xml');
});

test('HTTP avatar catalog separates bases and preview rejects invalid combinations before sending image headers',async()=>{
  const catalog=await (await request('/api/avatar/catalog')).json();assert.equal(catalog.version,2);assert.equal(catalog.options.female.hair.length,20);assert.equal(catalog.options.male.hair.length,10);
  assert.equal((await request('/api/avatar/preview?base=female&rig=portrait-v2')).status,400);
  assert.equal((await request('/api/avatar/preview?base=female')).headers.get('content-type'),'image/svg+xml');
  const invalid=await request('/api/avatar/preview?base=male&hair=hair-20');assert.equal(invalid.status,400);assert.match((await invalid.json()).error,/hair/);
  const s=await register();assert.equal((await request('/api/profile','PATCH',{avatar:{...defaultAvatar('female'),accessory:'cap'}},s)).status,400);
});
test('the shop switches clothes with the saved avatar and preserves both inventories',async()=>{
  const userFixture=await store.register('ShopWardrobeTest','http-password-24');
  const {token,csrf}=store.createSession(userFixture.id);
  const s={cookie:'touge_session='+token,csrf};
  store.db.prepare('UPDATE wallets SET balance=3000 WHERE user_id=?').run(userFixture.id);
  const shop=async()=> (await (await request('/api/shop','GET',null,s)).json()).cosmetics;
  const buy=id=>request('/api/shop/buy','POST',{kind:'cosmetic',id},s);
  const save=avatar=>request('/api/profile','PATCH',{avatar},s);
  const male=defaultStudioAvatar('male'),female=defaultStudioAvatar('female');
  const maleClothes=await shop();
  assert.equal(maleClothes.length,10);
  assert.ok(maleClothes.every(item=>item.bases[0]==='male'));
  assert.equal((await buy('studio.female.outfit.boutique-01')).status,409);
  const maleOutfit=maleClothes[0],boughtMale=await buy(maleOutfit.id);
  assert.equal(boughtMale.status,200);
  assert.equal((await boughtMale.json()).user.coins,3000-maleOutfit.price);

  assert.equal((await save(female)).status,200);
  const femaleClothes=await shop();
  assert.equal(femaleClothes.length,10);
  assert.ok(femaleClothes.every(item=>item.bases[0]==='female'));
  const item=femaleClothes[0],avatar={...female,outfit:item.key};
  assert.equal((await buy(maleClothes[1].id)).status,409);
  assert.equal((await save(avatar)).status,400);
  const boughtFemale=await buy(item.id);
  assert.equal(boughtFemale.status,200);
  const {user}=await boughtFemale.json();
  assert.ok(studioOptions('female','es',user.cosmetics).outfit.some(([key])=>key===item.key));
  assert.equal(user.coins,3000-maleOutfit.price-item.price);
  const duplicate=await (await buy(item.id)).json();
  assert.equal(duplicate.alreadyOwned,true);
  assert.equal(duplicate.user.coins,user.coins);
  const equipped=await save(avatar);
  assert.equal(equipped.status,200);
  assert.deepEqual((await equipped.json()).user.avatar,avatar);
  assert.equal((await save({...male,outfit:maleOutfit.key})).status,200);
  assert.deepEqual((await shop()).map(({id})=>id),maleClothes.map(({id})=>id));
  assert.equal((await save(avatar)).status,200);
});
test('logout invalidates the actual cookie; records stay isolated to their authenticated owner',async()=>{
  const a=await register(),b=await register();await request('/api/profile','PATCH',{complete:true},a);await request('/api/profile','PATCH',{complete:true},b);
  const personal=await (await request('/api/records/me','GET',null,b)).json();assert.equal(personal.stats.races,0);assert.equal((await request('/api/logout','POST',{},a)).status,200);assert.equal((await request('/api/records/me','GET',null,a)).status,401);assert.equal((await request('/api/records/me','GET',null,b)).status,200);
});
test('a complete individual run is verified and saved through HTTP, while forged and cross-account submissions fail',async()=>{
  const s=await register();await request('/api/profile','PATCH',{complete:true},s);let now=Date.now();accounts.runs.now=()=>now;
  try{const config={car:'ae86',track:'usui',mode:'time',difficulty:'normal'},attempt=await (await request('/api/runs/start','POST',config,s)).json(),r=createRace(CARS[0],makeTrack(TRACKS[3]),config),recorder=new RunRecorder();for(let i=0;i<120*900&&!r.finished;i++)updateRace(r,recorder.capture(r,driverInput(r)),1/120);assert.ok(r.finished);now+=300000;
    const response=await request('/api/runs/finish','POST',{id:attempt.id,frames:recorder.frames,time:.001,points:999999999},s);assert.equal(response.status,200);const saved=await response.json();assert.equal(saved.time,r.elapsed);assert.equal(saved.points,Math.floor(r.skill.points));assert.equal((await (await request('/api/runs/finish','POST',{id:attempt.id,frames:[]},s)).json()).id,saved.id);assert.equal(store.stats(s.user.id).races,1);
    const b=await register();await request('/api/profile','PATCH',{complete:true},b);assert.equal((await request('/api/runs/finish','POST',{id:attempt.id,frames:recorder.frames},b)).status,404);const mine=await (await request('/api/records/me','GET',null,s)).json();assert.equal(mine.records[0].track,'usui');
  }finally{accounts.runs.now=()=>Date.now();}
});
