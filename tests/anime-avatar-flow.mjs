import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
process.env.DB_PATH=':memory:';process.env.DB_BACKEND='sqlite';
const {server,store}=await import('../server.mjs');
await mkdir('screenshots/avatars-v4',{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 // This checks the 2D editor. Keep the software-rendered 3D backdrop inexpensive.
 await page.route('**/*.glb',route=>route.abort());
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=callback=>raf(()=>setTimeout(()=>callback(performance.now()),80));});
 await page.goto(origin);await page.waitForFunction(()=>window.touge?.state.screen==='title');await page.keyboard.press('Enter');
 await page.locator('[data-auth-mode="register"]').click({noWaitAfter:true});await page.locator('#auth-username').fill('AnimeUIPilot');await page.locator('#auth-email').fill('anime-ui@example.test');await page.locator('#auth-password').fill('Anime-Password-24');await page.locator('#auth-confirm').fill('Anime-Password-24');await page.locator('#auth-submit').click({noWaitAfter:true});
 await page.locator('.avatar-studio').waitFor({state:'visible'});await page.locator('#profile-car').selectOption('ae86');await page.locator('#profile-display-name').fill('Akina Runner');
 await page.getByRole('button',{name:'MUJER',exact:true}).click({noWaitAfter:true});
 await page.locator('#profile-preview').evaluate(async img=>{await img.decode();});
 await page.locator('.avatar-piece img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
 await page.screenshot({path:'screenshots/avatars-v4/licencia-mujer.png'});
 await page.locator('#avatar-tab-bottom').click({noWaitAfter:true});await page.locator('[data-choice="bottom:cargo"]').click({noWaitAfter:true});
 await page.locator('#avatar-tab-eyes').click({noWaitAfter:true});await page.locator('[data-choice="eyes:defined"]').click({noWaitAfter:true});
 await page.locator('[data-choice="pose:confident"]').click({noWaitAfter:true});
 const saved=page.waitForResponse(r=>r.url().endsWith('/api/profile')&&r.request().method()==='PATCH');await page.locator('#profile-save').click({noWaitAfter:true});const response=await saved;assert.equal(response.status(),200,await response.text());let data=await response.json();assert.equal(data.user.avatar.rig,'anime-v4');assert.equal(data.user.avatar.bottom,'cargo');assert.equal(data.user.avatar.pose,'confident');assert.equal(data.user.avatar.eyes,'defined');
 await page.locator('#welcome-dialog button[value="menu"]').click({noWaitAfter:true});
 await page.locator('#main-menu-actions [data-action="profile"]').click({noWaitAfter:true});await page.locator('#profile-preview').evaluate(async img=>{await img.decode();});
 assert.equal(await page.locator('[data-choice="pose:confident"]').getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'HOMBRE',exact:true}).click({noWaitAfter:true});await page.locator('#avatar-tab-hair').click({noWaitAfter:true});await page.locator('[data-choice="hair:swept"]').click({noWaitAfter:true});await page.locator('#profile-preview').evaluate(async img=>{await img.decode();});await page.locator('.avatar-studio img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));await page.screenshot({path:'screenshots/avatars-v4/licencia-hombre.png'});
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'MUJER',exact:true}).click({noWaitAfter:true});await page.locator('#profile-preview').evaluate(async img=>{await img.decode();});await page.locator('#account-panel').evaluate(el=>el.scrollTop=0);await page.screenshot({path:'screenshots/avatars-v4/licencia-movil.png'});
 await page.locator('#avatar-tab-bottom').scrollIntoViewIfNeeded();await page.locator('#avatar-tab-bottom').click({noWaitAfter:true});await page.locator('[data-choice="bottom:skirt"]').click({noWaitAfter:true});await page.locator('#avatar-tab-outfit').click({noWaitAfter:true});await page.locator('[data-choice="outfit:hoodie"]').click({noWaitAfter:true});
 const mobileSaved=page.waitForResponse(r=>r.url().endsWith('/api/profile')&&r.request().method()==='PATCH');await page.locator('#profile-save').click({noWaitAfter:true});assert.equal((await mobileSaved).status(),200);
 const session=await(await context.request.get(origin+'/api/session')).json();assert.equal(session.user.avatar.bottom,'skirt');assert.equal(session.user.avatar.outfit,'hoodie');
 assert.deepEqual(errors,[]);console.log('Anime UI: desktop, mobile, independent garments, poses and profile persistence passed.');
}catch(error){console.error('Browser errors',errors);await page.screenshot({path:'screenshots/avatars-v4/flow-error.png'}).catch(()=>{});throw error;}finally{await browser.close();await new Promise(resolve=>server.close(resolve));store.close();}
