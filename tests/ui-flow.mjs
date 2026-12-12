import {openPlayMode} from './helpers/play-mode.mjs';
// Optional end-to-end browser checks. Uses disposable in-memory accounts only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
process.env.DB_PATH=':memory:';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {server,store,online}=await import('../server.mjs');
const {CARS,TRACKS,createRace,makeTrack}=await import('../js/sim.mjs');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
await mkdir(path.join(root,'screenshots'),{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),args:process.env.RENDER_BACKEND==='native'?[]:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}),errors=[],contexts=[];
const waitHidden=locator=>locator.waitFor({state:'hidden',timeout:15000});
async function pageFor(){const ctx=await browser.newContext({viewport:{width:1280,height:800}});contexts.push(ctx);const page=await ctx.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(base);await page.waitForFunction(()=>window.touge?.state.screen==='title');await page.keyboard.press('Enter');await page.locator('#auth-submit').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('auth-submit').disabled);return page;}
async function register(page,username,displayName=username){await page.locator('[data-auth-mode=register]').click();await page.locator('#auth-username').fill(username);await page.locator('#auth-email').fill(username.toLowerCase()+'@example.test');await page.locator('#auth-password').fill('DisposablePassword24');await page.locator('#auth-confirm').fill('DisposablePassword24');const registered=page.waitForResponse(r=>r.url().endsWith('/api/register')&&r.request().method()==='POST');await page.locator('#auth-submit').click();const response=await registered;assert.equal(response.status(),200,await response.text());await page.locator('#account-panel').waitFor({state:'visible'});await page.locator('#profile-display-name').fill(displayName);}
async function chooseCosmetic(page,slot,id){
  await page.locator('#avatar-tab-'+slot).click();
  await page.locator('[data-choice="'+slot+':'+id+'"]').click();
}
async function openLicense(page){if(await page.locator('#main-menu').isVisible())await page.locator('#main-menu-actions [data-action=profile]').click();else{await page.locator('#header [data-action=home]').click();await page.locator('#main-menu-actions [data-action=profile]').click();}}
async function save(page,car){
  await page.locator('#profile-save').click();await waitHidden(page.locator('#account-panel'));
  if(car){
    await page.locator('[data-starter-car='+car+']').click();
    await page.locator('#starter-confirm').click();
    await page.locator('#welcome-dialog button[value=menu]').click();
  }
}
try{
  const host=await pageFor();await register(host,'ConceptPilot24','Akina Runner');
  assert.equal(await host.getByRole('combobox',{name:'Estilo de avatar'}).count(),0);
  await chooseCosmetic(host,'hair','hair-09');await chooseCosmetic(host,'accessory','accessory-07');
  await host.getByRole('button',{name:'MUJER',exact:true}).click();
  await host.locator('#avatar-tab-hair').click();assert.equal(await host.locator('#avatar-piece-grid button').count(),20);
  await host.locator('[data-choice="skin:light-tan"]').click();await chooseCosmetic(host,'hair','hair-17');await chooseCosmetic(host,'expression','expression-20');await chooseCosmetic(host,'outfit','clothes-19');await chooseCosmetic(host,'accessory','accessory-02');
  await host.getByRole('button',{name:'HOMBRE',exact:true}).click();
  assert.equal(await host.locator('[data-choice="accessory:accessory-07"]').getAttribute('aria-pressed'),'true');
  await host.locator('#avatar-tab-hair').click();assert.equal(await host.locator('#avatar-piece-grid button').count(),10);
  assert.equal(await host.locator('[data-choice="hair:hair-09"]').getAttribute('aria-pressed'),'true');
  await host.locator('#profile-preview').evaluate(img=>img.decode());await host.screenshot({path:path.join(root,'screenshots/licencia-avatar-hombre.png')});
  await host.getByRole('button',{name:'MUJER',exact:true}).click();
  assert.equal(await host.locator('[data-choice="hair:hair-17"]').getAttribute('aria-pressed'),'true');
  assert.equal(await host.locator('[data-choice="skin:light-tan"]').getAttribute('aria-pressed'),'true');
  await host.locator('#background-selection').click();
  await host.getByRole('button',{name:'Laguna luminosa',exact:true}).click();
  await host.locator('#profile-preview').evaluate(img=>img.decode());await host.screenshot({path:path.join(root,'screenshots/licencia-avatar-editor.png')});await save(host,'r32');
  const me=await (await host.request.get(base+'/api/session')).json();assert.equal(me.user.defaultCar,'r32');assert.equal(me.user.avatar.base,'female');assert.equal(me.user.displayName,'Akina Runner');assert.equal(me.user.licenseBackground,'301');
  store.db.prepare('UPDATE wallets SET balance=850 WHERE user_id=?').run(me.user.id);store.buy(me.user.id,'car','mr2');
  await host.reload();await host.locator('#title-enter').click();
  await host.locator('#main-menu-actions [data-action=garage]').click();const carSaved=host.waitForResponse(r=>r.url().endsWith('/api/profile')&&r.request().method()==='PATCH');await host.locator('#car-picker .car-card').nth(1).click();assert.equal((await (await carSaved).json()).user.defaultCar,'mr2');
  await openLicense(host);await host.locator('#avatar-tab-hair').click();assert.equal(await host.locator('[data-choice="hair:hair-17"]').getAttribute('aria-pressed'),'true');await host.locator('#avatar-tab-expression').click();assert.equal(await host.locator('[data-choice="expression:expression-20"]').getAttribute('aria-pressed'),'true');await host.locator('#portrait-mode').selectOption({label:'Usar imagen personalizada'});await host.locator('#profile-photo').setInputFiles(path.join(root,'assets/avatars/studio/female/body.png'));await host.locator('#profile-status').filter({hasText:'Foto cargada'}).waitFor();await save(host);assert.equal((await (await host.request.get(base+'/api/session')).json()).user.portraitMode,'photo');
  await openLicense(host);await host.locator('#account-logout').click();await host.locator('#auth-gate').waitFor({state:'visible'});await host.locator('#auth-email').fill('conceptpilot24@example.test');await host.locator('#auth-password').fill('DisposablePassword24');await host.locator('#auth-submit').click();await waitHidden(host.locator('#auth-gate'));await waitHidden(host.locator('#account-panel'));
  const restored=await (await host.request.get(base+'/api/session')).json();assert.equal(restored.user.defaultCar,'mr2');assert.equal(restored.user.portraitMode,'photo');
  const r=createRace(CARS[3],makeTrack(TRACKS[0]),{mode:'time'});Object.assign(r,{s:r.track.length,elapsed:132.456,finished:true,won:true});r.skill.points=1200;store.addRun('ui-record',me.user.id,r);
  await openLicense(host);await host.locator('[data-license-tab=records]').click();await host.locator('#records-board li').waitFor();assert.match(await host.locator('#course-record').innerText(),/Akina Runner/);assert.match(await host.locator('#personal-records').innerText(),/2′12″456/);await host.screenshot({path:path.join(root,'screenshots/licencia-records.png')});await host.locator('#account-close').click();
  await openPlayMode(host,'online');await host.locator('[data-online-mode=public]').click();await host.locator('[data-online-tab=create]').click();await host.locator('#online-public').check();await host.locator('#online-create').click();await host.locator('#online-room').waitFor({state:'visible'});const code=await host.locator('#online-code-label').innerText();assert.equal((await (await host.request.get(base+'/api/rooms')).json()).rooms.length,1);
  const guests=[];for(const [i,car] of ['ae86','rx7','r32'].entries()){const page=await pageFor();await register(page,'NewDriver'+i,'Driver '+(i+2));await save(page,car);await openPlayMode(page,'online');await page.locator('[data-online-mode=public]').click();if(i===0){await page.locator('#online-refresh').click();await page.locator('.public-room button').waitFor();await page.screenshot({path:path.join(root,'screenshots/online-salas-publicas.png')});await page.locator('.public-room button').click();}else{await page.locator('#online-private-open').click();await page.locator('#online-code').fill(base+'/?room='+code);await page.locator('#online-join').click();}await page.locator('#online-room').waitFor({state:'visible'});guests.push(page);}
  assert.equal((await (await host.request.get(base+'/api/rooms')).json()).rooms.length,0,'full public rooms disappear');assert.deepEqual([...online.rooms.rooms.values()][0].players.values().map(p=>p.car).toArray(),['mr2','ae86','rx7','r32']);
  await host.screenshot({path:path.join(root,'screenshots/online-usuarios-salas.png')});for(const page of [host,...guests])await page.locator('#online-ready').click();await host.locator('#online-start').click();await host.locator('#race').waitFor({state:'visible'});await guests[0].locator('#race').waitFor({state:'visible'});
  for(const page of [host,...guests]){await page.locator('[data-action=pause]').click();await page.locator('#pause-panel [data-action=quit]').click();await page.locator('#online-entry').waitFor({state:'visible'});}
  await host.locator('[data-online-tab=create]').click();await host.locator('#online-public').uncheck();await host.locator('#online-create').click();await host.locator('#online-room').waitFor({state:'visible'});assert.equal((await (await host.request.get(base+'/api/rooms')).json()).rooms.length,0,'private rooms never appear');await host.locator('#online-leave').click();
  await openLicense(host);await host.locator('#portrait-mode').selectOption('avatar');await host.setViewportSize({width:390,height:844});await host.locator('#profile-preview').evaluate(img=>img.decode());await host.screenshot({path:path.join(root,'screenshots/licencia-movil.png')});await save(host);await host.setViewportSize({width:1280,height:800});
  await host.locator('[data-action=home]').first().click();await openPlayMode(host,'offline');await host.locator('#start').click();await host.locator('#race').waitFor({state:'visible'});await host.keyboard.down('ArrowUp');await host.waitForTimeout(3900);await host.keyboard.up('ArrowUp');assert.equal((await host.request.get(base+'/api/session')).status(),200);await host.locator('[data-action=pause]').click();await host.locator('#pause-panel [data-action=quit]').click();
  assert.deepEqual(errors,[]);console.log('UI OK: alta, avatar, foto, login, coche guardado, récords, salas públicas/privadas, cuatro pilotos y salida individual.');
}catch(error){console.error('Browser errors:',errors);for(const ctx of contexts){const page=ctx.pages()[0];if(page&&!page.isClosed()){console.error('UI status:',await page.locator('#auth-status').textContent(),await page.locator('#profile-status').textContent());await page.screenshot({path:path.join(root,'screenshots/ui-failure.png')});break;}}throw error;
}finally{for(const ctx of contexts)await ctx.close();await browser.close();for(const ws of online.wss.clients)ws.terminate();await new Promise(resolve=>server.close(resolve));store.close();}
