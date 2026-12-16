import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {_electron} from 'playwright';

// Set TOUGE_TEST_EXE for the packaged offline edition. Never reuse a player's saves.
const env={...process.env,TOUGE_TEST_EPHEMERAL_PORT:'1',TOUGE_USER_DATA_DIR:await mkdtemp(join(tmpdir(),'rdream-keyboard-'))};
delete env.ELECTRON_RUN_AS_NODE;
const executablePath=env.TOUGE_TEST_EXE;
const app=await _electron.launch({env,...(executablePath?{executablePath,args:[]}:{args:['.','--offline']})});
const errors=[];
try{
 const page=await app.firstWindow();
 page.on('pageerror',error=>errors.push(error.message));
 page.on('response',response=>{
  if(response.status()>=400&&/\.(js|mjs)(\?|$)/.test(response.url()))errors.push(response.status()+' '+response.url());
 });
 await page.bringToFront();
 await page.evaluate(()=>{
  window.pointerAttempts=[];
  const original=Element.prototype.requestPointerLock;
  Element.prototype.requestPointerLock=function(...options){
    const attempt={active:navigator.userActivation.isActive,focused:document.hasFocus()};
    window.pointerAttempts.push(attempt);
    const pending=original.apply(this,options);
    pending?.then(()=>attempt.success=true,error=>attempt.error=error.message);
    return pending;
  };
 });
 page.setDefaultTimeout(25000);
 const press=key=>page.keyboard.press(key);
 const screen=name=>page.waitForFunction(name=>document.body.dataset.screen===name,name);
 const active=selector=>page.evaluate(selector=>document.activeElement.matches(selector),selector);
 const where=()=>page.evaluate(()=>document.activeElement.outerHTML.slice(0,160));
 async function expectFocus(selector){
  assert.ok(await active(selector),selector+' expected, focused '+await where());
 }
 async function tabTo(selector,reverse=false){
  for(let i=0;i<100;i++){
   if(await active(selector))return;
   await press(reverse?'Shift+Tab':'Tab');
  }
  assert.fail('Unreachable '+selector+' from '+await where());
 }
 const fullscreen=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isFullScreen());
 async function checkWindow(expected){
  for(let i=0;i<40&&await fullscreen()!==expected;i++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(await fullscreen(),expected);
  assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false);
 }
 await page.locator('#language-picker[open]').waitFor();
 await expectFocus('#language-picker [value=es]');
 await press('ArrowRight');await expectFocus('#language-picker [value=en]');
 await press('ArrowLeft');await press('Enter');
 await page.waitForFunction(()=>Boolean(window.touge));
 await page.locator('#auth-submit:not([disabled])').waitFor({state:'attached'});
 await screen('title');
 await press('F11');await checkWindow(true);await screen('title');
 await press('Alt+Enter');await checkWindow(false);await screen('title');
 await press('Enter');
 await page.locator('#local-profiles[open]').waitFor();
 await tabTo('#local-profile-new');await press('Enter');
 await expectFocus('#local-profile-name');
 await page.keyboard.type('KeyboardPilot');await press('Enter');
 await page.locator('#account-panel').waitFor();
 await tabTo('[data-base=female]');await press('Enter');
 await tabTo('#avatar-tab-hair');await press('ArrowRight');await expectFocus('#avatar-tab-outfit');
 await tabTo('#avatar-piece-grid button');await press('ArrowRight');await press('Enter');
 await expectFocus('#avatar-piece-grid [aria-pressed=true]');
 await tabTo('#profile-save',true);await press('Enter');
 await page.locator('#starter-dialog[open]').waitFor();
 await tabTo('[data-starter-car]');await press('ArrowRight');await press('ArrowLeft');await press('Enter');
 await tabTo('#starter-confirm');await press('Enter');
 await page.locator('#welcome-dialog[open]').waitFor();
 await press('Enter');await screen('menu');
 await tabTo('#main-menu-actions [data-action=play]');
 console.log('Language, profiles, starter and fullscreen shortcuts OK');
 await press('ArrowDown');await press('Enter');await screen('garage');
 await expectFocus('.car-card');
 await press('Enter');await expectFocus('.car-card');
 await tabTo('#garage [data-action=workshop]');await press('Enter');await screen('workshop');
 await tabTo('[data-workshop-tab=appearance]');await press('Enter');
 await tabTo('.paint-swatches button');await press('ArrowRight');await expectFocus('.paint-swatches button');
 await press('Escape');await screen('garage');await press('Escape');await screen('menu');
 await expectFocus('#main-menu-actions [data-action=garage]');
 await press('ArrowDown');await press('Enter');await screen('shop');
 await expectFocus('[data-shop-section=dealer]');await press('Enter');
 await page.locator('#dealer-items button').first().waitFor();
 await expectFocus('#dealer-items button:first-child');
 await press('ArrowRight');await expectFocus('#dealer-items button:nth-child(2)');
 await press('Escape');await expectFocus('[data-shop-section=dealer]');
 await press('ArrowRight');await expectFocus('[data-shop-section=goods]');
 await press('Enter');await page.locator('#shop-buy-chest').waitFor();
 await page.locator('#shop-items button').first().waitFor();await tabTo('#shop-items button');
 await press('Enter');await expectFocus('#shop-items button');
 await press('Escape');await press('Escape');await screen('menu');
 await tabTo('#main-menu-actions [data-action=collection]');await press('Enter');await screen('collection');
 await tabTo('[data-collection-tab=cards]');await press('Enter');await press('Escape');await screen('menu');
 console.log('Garage, workshop, shop and collection OK');
 await tabTo('#main-menu-actions [data-action=settings]');await press('Enter');await screen('settings');
 await tabTo('#auto-fullscreen');await press('Space');assert.equal(await page.locator('#auto-fullscreen').isChecked(),true);
 await tabTo('#settings-panel [data-action=fullscreen]');await press('Enter');await checkWindow(true);
 await tabTo('[data-settings-tab=controls]');await press('Enter');
 await press('e');assert.equal(await page.locator('[data-settings-tab][aria-pressed=true]').getAttribute('data-settings-tab'),'visual');
 await press('q');await expectFocus('[data-settings-tab=controls]');
 await tabTo('#key-bindings [data-binding=throttle]');await press('Enter');await press('ArrowUp');
 await expectFocus('#key-bindings [data-binding=throttle]');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('touge-settings')).keyBindings.throttle),'ArrowUp');
 await press('Enter');await press('Escape');await screen('settings');
 await tabTo('[data-settings-tab=sound]');await press('Enter');
 await tabTo('#options-music-volume');await press('ArrowLeft');await expectFocus('#options-music-volume');
 assert.ok(Number(await page.locator('#options-music-volume').inputValue())<40);
 await press('Escape');await screen('menu');await checkWindow(true);
 await press('Home');await press('Enter');await screen('play');
 await press('Enter');await press('Enter');await screen('campaign');
 await page.locator('[data-world=initial-d]').waitFor();
 await press('Enter');await page.locator('#campaign-map-destinations .selected').waitFor();
 await press('e');await expectFocus('[data-chapter=momiji]');
 await press('q');await expectFocus('[data-chapter=akina]');
 await press('Enter');await page.locator('#comic-overlay').waitFor();await press('Escape');
 await tabTo('#campaign-stages button.selected');
 const region=await page.locator('#campaign-title').textContent();
 await press('e');await press('q');
 assert.equal(await page.locator('#campaign-title').textContent(),region);
 await press('ArrowRight');await expectFocus('#campaign-stages button.selected.locked');
 await press('Enter');assert.equal(await page.locator('#race-brief').isVisible(),false);
 await press('ArrowLeft');await expectFocus('#campaign-stages button.selected:not(.locked)');
 await press('Enter');await expectFocus('#brief-go');
 assert.equal(await page.locator('#brief-rows strong').count(),1);
 const song=page.locator('#brief-rows strong').last(),original=await song.textContent();
 await press('e');assert.notEqual(await song.textContent(),original);
 await press('q');assert.equal(await song.textContent(),original);
 if(env.BRIEF_SHOTS)await page.screenshot({path:'data/brief-campaign.png'});
 await press('Escape');await expectFocus('#campaign-stages button.selected');
 await press('Escape');await press('Escape');await press('Escape');await screen('play');
 await tabTo('[data-play-mode=campaign]');
 await press('ArrowRight');await expectFocus('[data-play-mode=time]');
 await press('Enter');await expectFocus('#mode-enter');
 await press('Tab');await expectFocus('#mode-panel .close-button');await press('Shift+Tab');await expectFocus('#mode-enter');
 await press('Enter');await screen('home');
 await page.locator('#time-weather').focus();await press('ArrowUp');
 assert.equal(await page.locator('#time-weather').inputValue(),'dry');
 assert.equal(await active('#time-weather'),false);
 await page.locator('#time-weather').focus();
 await page.evaluate(()=>{
  document.querySelector('#time-weather').showPicker=()=>{window.weatherPickerInvoked=true;};
 });
 await press('Enter');assert.equal(await page.evaluate(()=>window.weatherPickerInvoked),true);
 await tabTo('.track-card');await press('ArrowRight');await expectFocus('.track-card');
 await press('Enter');await screen('home');await expectFocus('#brief-go');
 assert.equal(await page.locator('#brief-rows strong').first().textContent(),'Bajada');
 const arrow=page.locator('#brief-map .route-arrow'),initialDirection=await arrow.getAttribute('transform');
 await press('ArrowRight');
 assert.equal(await page.locator('#brief-rows strong').first().textContent(),'Subida');
 assert.notEqual(await arrow.getAttribute('transform'),initialDirection);
 await press('ArrowDown');await press('ArrowRight');await press('ArrowDown');await press('ArrowRight');await press('e');
 if(env.BRIEF_SHOTS)await page.screenshot({path:'data/brief-uphill.png'});
 await press('Escape');await expectFocus('.track-card.active');
 assert.equal(await page.locator('#daytime').inputValue(),'night');
 assert.equal(await page.locator('#time-direction').inputValue(),'forward');
 await press('Enter');await press('ArrowRight');await press('ArrowDown');await press('ArrowRight');await press('ArrowDown');await press('ArrowRight');await press('e');
 await press('Enter');await screen('race');
 assert.equal(await page.locator('#time-direction').inputValue(),'reverse');
 assert.match(await page.locator('#track-hud-name').textContent(),/Subida/);
 assert.equal(await page.locator('#daytime').inputValue(),'day');
 assert.equal(await page.locator('#time-weather').inputValue(),'wet');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('touge-settings')).song),'none');
 await page.waitForFunction(()=>window.touge.audio.playerBank&&window.touge.audio.level>.2);
 const audio=await page.evaluate(()=>window.touge.audio);
 if(env.BRIEF_SHOTS)await page.screenshot({path:'data/uphill-start.png'});
 assert.equal(audio.format,'v3');assert.deepEqual(audio.bankErrors,{});
 assert.equal(audio.playerBank,audio.playerFamily==='rotary'?2:3);
 try{await page.waitForFunction(()=>document.pointerLockElement?.id==='world',null,{timeout:5000});}
 catch(error){throw Error(JSON.stringify(await page.evaluate(()=>window.pointerAttempts)),{cause:error});}
 assert.equal(await page.locator('#camera').inputValue(),'3');
 for(const option of ['0','2','3']){
  await press('c');
  assert.equal(await page.locator('#camera').inputValue(),option);
 }
 console.log('Race engine OK',audio.playerFamily,audio.playerBank,audio.loops);
 await page.keyboard.down('Escape');await screen('paused');await page.keyboard.down('Escape');await page.keyboard.up('Escape');
 await page.waitForFunction(()=>!document.pointerLockElement);
 assert.equal(await page.evaluate(()=>window.touge.audio.loops),0);
 await checkWindow(true);await expectFocus('#pause-panel [data-action=resume]');
 await press('ArrowDown');await expectFocus('#pause-panel [data-action=reposition]');
 const pausedAt=await page.locator('#elapsed').textContent();
 await press('Escape');await screen('race');await checkWindow(true);
 assert.match(await page.locator('#resume-countdown').textContent(),/^[23]$/);
 assert.equal(await page.locator('#resume-countdown').isVisible(),true);
 assert.equal(await page.locator('#elapsed').textContent(),pausedAt);
 await page.locator('#resume-countdown').waitFor({state:'hidden'});
 await press('Alt+Enter');await checkWindow(false);await screen('race');
 await press('F11');await checkWindow(true);await screen('race');
 await press('Escape');await screen('paused');await press('End');await expectFocus('#pause-panel [data-action=quit]');
 await press('Enter');await screen('menu');await checkWindow(true);
 await page.locator('#main-menu-actions [data-action=play]').click();
 await page.locator('[data-play-mode=round-trip]').click();
 await page.locator('#mode-enter').click();
 await page.locator('#race-brief[open]').waitFor();
 assert.match(await page.locator('#brief-entry').textContent(),/REN/);
 await press('Enter');await screen('race');
 assert.match(await page.locator('#race-mode-label').textContent(),/Duelo ida y vuelta/);
 assert.match(await page.locator('#track-hud-name').textContent(),/AKINA · Bajada → Subida/);
 await press('Escape');await screen('paused');
 await page.locator('#pause-panel [data-action=quit]').click();await screen('menu');
 await page.locator('#main-menu [data-action=fullscreen]').click();await checkWindow(false);
 await page.locator('#main-menu-actions [data-action=exit]').click();
 await press('Enter');await screen('title');await press('Enter');await screen('menu');await checkWindow(true);
 await press('F11');await checkWindow(false);
 await page.locator('#main-menu-actions [data-action=exit]').click();
 assert.equal(await page.locator('#exit-panel button').count(),3);
 await press('ArrowDown');await expectFocus('#quit-game');
 const closed=app.waitForEvent('close',{timeout:15000});
 // The native window can disappear between Enter down and up.
 await page.keyboard.down('Enter').catch(error=>{if(!page.isClosed())throw error;});
 await closed;
 assert.deepEqual(errors,[]);
 console.log('Time Attack, pause/resume, Alt+Enter, F11 and mouse OK');
}catch(error){
 console.error(errors,await app.windows()[0]?.evaluate(()=>[document.body.dataset.screen,document.activeElement.outerHTML.slice(0,270),document.querySelector('dialog[open]')?.id]).catch(()=>null));
 throw error;
}finally{await app.close().catch(()=>{});}
