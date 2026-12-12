import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {_electron} from 'playwright';

const env={...process.env,TOUGE_USER_DATA_DIR:await mkdtemp(join(tmpdir(),'touge-offline-qa-'))};
delete env.ELECTRON_RUN_AS_NODE;
const executablePath=env.TOUGE_TEST_EXE;
const launch=()=>_electron.launch({
  ...(executablePath?{executablePath}:{}),
  args:executablePath?[]:['.','--offline'],env
});
const errors=[];
let app=await launch();
try{
  let page=await app.firstWindow();
  page.setDefaultTimeout(60000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.locator('#language-picker button[value=en]').click();
  await page.locator('#auth-submit:not([disabled])').waitFor({state:'attached'});
  await page.locator('#title-enter').click();
  await page.locator('#local-profiles').waitFor();
  assert.equal(await page.locator('#local-profiles-title').innerText(),'Driver profiles');
  async function createProfile(name,car){
    await page.locator('#local-profile-new').click();
    await page.locator('#local-profile-name').fill(name);
    await page.locator('#local-profile-form button').click();
    await page.locator('#profile-save').click();
    await page.locator('[data-starter-car='+car+']').click();
    await page.locator('#starter-confirm').click();
    await page.locator('#welcome-dialog button').first().click();
  }
  await createProfile('OfflineOne','rx7');
  await page.locator('#main-menu-actions [data-action=play]').click();
  assert.equal((await page.locator('[data-play-mode=online] small').innerText()).trim(),'Coming soon…');
  await page.locator('[data-play-mode=online]').click();
  assert.equal(await page.locator('#mode-description-dialog').innerText(),'Coming soon…');
  assert.equal(await page.locator('#mode-enter').isVisible(),false);
  await page.keyboard.press('Escape');
  await page.locator('#header .brand').click();
  await page.locator('#desktop-link-open').click();
  await page.locator('#local-profile-list button').first().waitFor();
  assert.match(await page.locator('#local-profile-list button').first().innerText(),/OfflineOne/);
  await createProfile('OfflineTwo','ae86');
  await page.locator('#desktop-link-open').click();
  await page.locator('#local-profile-list button').filter({hasText:'OfflineOne'}).click();
  await page.waitForFunction(()=>window.touge?.state.menuCar==='rx7');
  const selected=await page.evaluate(async()=>await (await fetch('/api/session')).json());
  assert.equal(selected.user.username,'OfflineOne');
  assert.equal(selected.user.defaultCar,'rx7');
  const shop=await page.evaluate(async()=>await (await fetch('/api/collectibles',{headers:{'X-Touge-Language':'en'}})).json());
  assert.equal(shop.catalog.find(card=>card.id==='001').title,'Nights on Akina');
  await page.locator('#main-menu-actions [data-action=settings]').click();
  assert.equal(await page.locator('#settings-title').innerText(),'Settings');
  await page.locator('#change-language').click();
  await page.locator('#language-picker button[value=es]').click();
  await page.waitForURL('**/?lang=es');
  await page.locator('#auth-submit:not([disabled])').waitFor({state:'attached'});
  await page.locator('#title-enter').click();
  assert.match(await page.locator('#main-menu-actions [data-action=play]').innerText(),/Jugar/);
  await app.close();
  app=await launch();
  page=await app.firstWindow();
  page.setDefaultTimeout(60000);
  await page.locator('#auth-submit:not([disabled])').waitFor({state:'attached'});
  assert.equal(await page.locator('#language-picker').isVisible(),false);
  assert.equal(await page.locator('html').getAttribute('lang'),'es');
  await page.locator('#title-enter').click();
  await page.locator('#local-profile-list button').first().waitFor();
  assert.equal(await page.locator('#local-profile-list button').count(),2);
  assert.deepEqual(errors,[]);
  console.log('Electron offline: idiomas persistentes, dos perfiles, cartas traducidas y Online bloqueado.');
}catch(error){
  console.error(errors);
  throw error;
}finally{await app.close().catch(()=>{});}
