import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

process.env.DB_PATH=':memory:';
process.env.DB_BACKEND='sqlite';
process.env.PUBLIC_URL='';
const {server,store,accounts}=await import('../server.mjs');
const game=await readFile(new URL('../js/game.js',import.meta.url),'utf8');
const driver=(await readFile(new URL('./helpers/reference-driver.mjs',import.meta.url),'utf8')).replaceAll('../../js/','/js/');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
  const context=await browser.newContext({viewport:{width:1120,height:700}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/js/round-trip-reference.mjs',route=>route.fulfill({contentType:'text/javascript',body:driver}));
  await page.route('**/js/game.js',route=>route.fulfill({contentType:'text/javascript',body:game+`
import {driverInput as referenceDriver} from './round-trip-reference.mjs';
window.advanceRoundTrip=milestone=>{
  const {turnStart,returnStart}=race.track.roundTrip;
  const target=milestone==='timing'?turnStart-30:milestone==='split'?turnStart+.02:milestone==='turn'?turnStart+12:milestone==='return'?returnStart+8:Infinity;
  for(let i=0;i<108000&&!race.finished&&race.s<target;i++){
    racePresentation.beforeStep(race);
    updateRace(race,race.recorder.capture(race,referenceDriver(race,{avoidRival:false})),PHYSICS_STEP);
    race.watchReplay.capture(race,PHYSICS_STEP);
  }
  hud();renderer.resetCamera=true;
  return {s:race.s,time:race.elapsed,opponent:race.rivalS,finished:race.finished};
};
`}));
  const session=await (await context.request.post(base+'/api/register',{data:{username:'RoundTripQa',email:'roundtrip@example.test',password:'Roundtrip2026'}})).json();
  const profile=await context.request.patch(base+'/api/profile',{headers:{'X-CSRF-Token':session.csrf},data:{displayName:'Round Trip QA',defaultCar:'r32',complete:true}});
  assert.equal(profile.status(),200,await profile.text());
  await page.goto(base);
  await page.waitForFunction(()=>window.touge?.state.screen==='title');
  await page.locator('#auth-gate').waitFor({state:'hidden'});
  await page.keyboard.press('Enter');
  await page.locator('#main-menu-actions [data-action=play]').click();
  await page.locator('[data-play-mode=round-trip]').click();
  await page.locator('#mode-enter').click();
  await page.locator('#race-brief[open]').waitFor();
  assert.match(await page.locator('#brief-entry').textContent(),/REN/);
  await page.keyboard.press('ArrowRight');
  assert.match(await page.locator('#brief-rows strong').first().textContent(),/Subida → Bajada/);
  assert.equal(await page.locator('#brief-rows').getByText('Manual',{exact:true}).count(),0);
  const response=page.waitForResponse(r=>r.url().endsWith('/api/runs/start'));
  await page.keyboard.press('Enter');
  const attempt=await (await response).json();
  assert.equal(attempt.options.mode,'round-trip');assert.equal(attempt.options.reverse,true);
  assert.equal(attempt.options.turnControl,'assisted');
  await page.waitForFunction(()=>window.touge.state.screen==='race');
  accounts.runs.now=()=>Date.now()+1000000;
  const portraitWidths=()=>page.locator('#focus-gauge,.driver-card.rival .driver-avatar').evaluateAll(cards=>cards.map(card=>card.getBoundingClientRect().width));
  assert.deepEqual(await portraitWidths(),[88.5,88.5]);
  await page.setViewportSize({width:390,height:844});
  assert.deepEqual(await portraitWidths(),[64.5,64.5]);
  await page.setViewportSize({width:1120,height:700});
  assert.equal(await page.locator('.gauge-face').evaluate(face=>getComputedStyle(face).fill),'rgba(16, 16, 34, 0.933)');
  const split=page.locator('#round-trip-split'),distance=page.locator('#advantage');
  await page.evaluate(()=>window.advanceRoundTrip('timing'));
  const prompt=page.locator('#round-trip-phase');
  await prompt.waitFor({state:'visible'});
  const keys=prompt.locator('b');
  assert.deepEqual(await keys.allTextContents(),['→','←','→']);
  const first=await keys.first().elementHandle();
  for(const [i,direction] of ['ArrowRight','ArrowLeft','ArrowRight'].entries()){
    assert.equal(await keys.nth(i).getAttribute('data-state'),'next');
    await page.keyboard.press(direction);
    await prompt.locator('[data-state=hit]').nth(i).waitFor();
  }
  assert.equal(await first.evaluate(key=>key.isConnected&&key.dataset.state==='hit'),true);
  await page.evaluate(()=>window.advanceRoundTrip('split'));
  await page.locator('#round-trip-grade[data-grade=perfect]').waitFor();
  assert.match(await page.locator('#round-trip-grade').textContent(),/¡Excelente giro!/);
  await split.waitFor({state:'visible'});
  assert.equal(await page.locator('#round-trip-split-label').textContent(),'Parcial de subida');
  assert.match(await page.locator('#round-trip-split-time').textContent(),/\d/);
  const gapAtSplit=await distance.textContent();
  assert.match(gapAtSplit,/^[+−][\d.]+ m$/);
  const turn=await page.evaluate(()=>window.advanceRoundTrip('turn'));
  await page.locator('#round-trip-phase').waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.body.classList.contains('cabin-3d'));
  if(process.env.QA_ROUND_TRIP_IMAGE){
    await mkdir('data',{recursive:true});
    await page.screenshot({path:process.env.QA_ROUND_TRIP_IMAGE});
  }
  const after=await page.evaluate(()=>window.advanceRoundTrip('return'));
  assert.ok(after.time>turn.time&&after.opponent>turn.opponent);
  assert.equal(await page.locator('#checkpoint').textContent(),'Regreso');
  await split.waitFor({state:'hidden'});
  assert.match(await distance.textContent(),/^[+−][\d.]+ m$/);
  assert.notEqual(await distance.textContent(),gapAtSplit);
  const saved=page.waitForResponse(r=>r.url().endsWith('/api/runs/finish'));
  assert.ok((await page.evaluate(()=>window.advanceRoundTrip('finish'))).finished);
  const result=await saved;
  assert.equal(result.status(),200,await result.text());
  await page.locator('#results-panel [data-action=replay]:not([disabled])').click();
  assert.match(await page.locator('#replay-course').textContent(),/Subida → Bajada/);
  assert.deepEqual(errors,[]);
  console.log('Round-trip UI OK: setup, independent turnaround, return, verified result and replay.');
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));store.close();
}
