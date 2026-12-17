import {defaultStudioAvatar,isStudioRig,studioAvatarForProfile,studioShopItem} from '../js/studio-avatar.mjs';
import {STUDIO_SHOP} from '../js/studio-shop.mjs';
import {UPGRADES,VEHICLE_PARTS,stockBuild,validateBuild,buildKey} from '../js/tuning.mjs';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {randomBytes,randomUUID,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CARS,STARTER_CARS,ALL_CARS,HANDLING_VERSION,ALL_TRACKS as TRACKS,recordTrack} from '../js/sim.mjs';
import {ROUND_TRIP_TRACK} from '../js/round-trip.mjs';
import {defaultAvatar,validateAvatar,migrateAvatar,cosmeticId,avatarLayers,COSMETICS,avatarInventory} from '../js/avatar.mjs';
import {CAMPAIGN_CHAPTERS,campaignStage,stageAvailable,campaignReward,campaignReplayReward,campaignStages} from '../js/campaign.mjs';
import {campaignChest,campaignEvent,campaignFocusUnlocks,canViewStory,chestAvailable,eventAvailable} from '../js/campaign-events.mjs';
import {campaignTimingVersion} from '../js/campaign-formats.mjs';
import {FOCUS_TYPES} from '../js/focus.mjs';
import {emailAddress,duplicateEmail,emailAlreadyLinked,invalidCredentials} from './account-email.mjs';
import {assertShopEra,shopCars} from './shop-cars.mjs';
import {MEDAL_REASON,medalEntries,medalReasons} from './time-attack.mjs';
import {cardChest,cardReceipt,cardSalePrice,checkCardSale,openCardChest} from './collectibles.mjs';
import {saveResult} from './cloud-save.mjs';
import {compressEvidence,seasonAt,settledBefore,seasonBounds,seasonAward,standings} from './ranked.mjs';
const scrypt=promisify(scryptCallback),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const hashToken=value=>createHash('sha256').update(value).digest('hex');
export const derivePassword=(value,salt)=>scrypt(value,salt,64,{N:16384,r:8,p:1});
export function username(value){if(typeof value!=='string'||!/^[a-zA-Z0-9]{3,24}$/.test(value))throw Error('El usuario debe tener de 3 a 24 letras y números, sin espacios.');return value;}
export function password(value){if(typeof value!=='string'||value.length<8||Buffer.byteLength(value)>256)throw Error('La contraseña debe tener al menos 8 caracteres y como máximo 256 bytes.');return value;}
export function profileUpdate(current,data){
  if(!current)throw Error('Usuario inexistente.');
  const displayName=data.displayName===undefined?current.displayName:typeof data.displayName==='string'?data.displayName.normalize('NFKC').trim():'';
  if(!displayName||displayName.length>24||/[\p{Cc}\p{Cf}<>]/u.test(displayName))throw Error('El nombre visible debe tener de 1 a 24 caracteres.');
  const car=data.defaultCar??current.defaultCar;
  if(!ALL_CARS.some(c=>c.id===car))throw Error('Coche inválido.');
  const needsStarter=!current.onboarded&&current.cars.length===0;
  const grantStarter=needsStarter&&data.complete===true&&STARTER_CARS.some(c=>c.id===car);
  const editingBeforeChoice=needsStarter&&data.complete!==true&&data.defaultCar===undefined;
  if(!current.cars.includes(car)&&!grantStarter&&!editingBeforeChoice)throw Error(needsStarter?'Elige un coche inicial para completar tu licencia.':'Compra ese coche antes de equiparlo.');
  const selectedFocus=data.focusType??current.focusType;
  if(!FOCUS_TYPES[selectedFocus]||selectedFocus!=='balance'&&!current.focusUnlocked.includes(selectedFocus))throw Error('Esa especialidad todavía está bloqueada.');
  const stage=data.arcadeStage??current.arcadeStage;
  if(!Number.isInteger(stage)||stage<0||stage>=TRACKS.length)throw Error('Etapa inválida.');
  const selected=data.avatar===undefined?current.avatar:validateAvatar(data.avatar),owned=new Set(current.cosmetics);
  if(isStudioRig(selected.rig)){
    const garment=studioShopItem(selected.base,'outfit',selected.outfit);
    if(garment&&!owned.has(garment.id))throw Error('Ese cosmético no pertenece a tu inventario.');
  }else{
    for(const slot of ['hair','eyes','mouth','outfit','accessory','makeup',...(selected.rig==='anime-v4'||selected.version===3?['bottom']:[]),...(selected.version===3?['shoes']:[])])if(!owned.has(cosmeticId(selected.base,slot,selected[slot]||'vrm-original')))throw Error('Ese cosmético no pertenece a tu inventario.');
  }
  const avatar=studioAvatarForProfile(selected);
  const mode=data.portraitMode??current.portraitMode;
  if(!['avatar','photo'].includes(mode))throw Error('Elige foto o avatar.');
  if(mode==='photo'&&!current.hasPhoto)throw Error('Sube una foto antes de continuar.');
  const licenseBackground=data.licenseBackground===undefined?current.licenseBackground??null:data.licenseBackground;
  if(licenseBackground!==null&&(typeof licenseBackground!=='string'||!/^\d{3,8}$/.test(licenseBackground)))throw Error('Fondo de licencia inválido.');
  if(data.avatarPortrait!==undefined)throw Error('Elige la imagen personalizada desde tu licencia.');
  return {displayName,car,grantStarter,selectedFocus,stage,avatar,mode,licenseBackground,onboarded:current.onboarded||data.complete===true};
}
export function checkChapterStory(cleared,chapter,phase){
  const value=typeof chapter==='string'?chapter:'',eventStory=value.startsWith('map:');
  const parts=(eventStory?value.slice(4):value).split(':'),season=parts.length===2?parts[0]:'dry',base=parts.at(-1);
  if(eventStory){
    if(!canViewStory(base,season,phase,cleared))throw Object.assign(Error('Completa los desafíos anteriores para ver esta escena.'),{status:403});
    return;
  }
  if(!CAMPAIGN_CHAPTERS.some(c=>c.id===base)||!['start','end'].includes(phase))throw Error('Escena inválida.');
  const stages=campaignStages(season).filter(s=>s.chapter===base);
  if(!stages.length)throw Error('Escena inválida.');
  if(phase==='start'?!stageAvailable(stages[0],cleared):!stages.every(s=>cleared.includes(s.id)))throw Object.assign(Error('Completa los desafíos anteriores para ver esta escena.'),{status:403});
}
export function checkRecordFilters({track,source,mode,car}){
  const validTrack=TRACKS.some(t=>t.id===track||source==='solo'&&(!mode||mode==='time'||mode==='campaign')&&recordTrack(t.id,true)===track);
  const validRoundTrip=source==='solo'&&(!mode||mode==='round-trip')&&['assisted','manual'].some(control=>
    [false,true].some(reverse=>recordTrack(ROUND_TRIP_TRACK,reverse,true,control)===track));
  const validCampaignTrack=source==='solo'&&(!mode||mode==='campaign')&&(track==='usui:laps-2'||
    TRACKS.some(t=>[false,true].some(reverse=>recordTrack(t.id,reverse,true)===track)));
  if(mode&&!['time','battle','arcade','campaign','round-trip'].includes(mode)||!validTrack&&!validRoundTrip&&!validCampaignTrack||!['solo','online'].includes(source)||car&&!ALL_CARS.some(c=>c.id===car))throw Error('Filtro de récords inválido.');
}
export function campaignPayout(stage,cleared,run,eventRules=false){
  if(stage.track!==run.track.split(':')[0]||!(eventRules?eventAvailable:stageAvailable)(stage,cleared.map(s=>s.level_id)))throw Error('Nivel de campaña bloqueado.');
  const old=cleared.find(s=>s.level_id===stage.id)||cleared.find(s=>stage.legacyId&&s.level_id===stage.legacyId);
  const points=Math.max(run.points,old?.best_points||0);
  const base=campaignReward(stage,0),replay=campaignReplayReward(stage,0);
  const entitlement=eventRules?base+drivingBonus(base,points):campaignReward(stage,points);
  const coins=Math.max(0,entitlement-(old?.reward_coins||0))+(old?(eventRules?replay+drivingBonus(replay,run.points):campaignReplayReward(stage,run.points)):0);
  return {entitlement,coins};
}
const drivingBonus=(base,points)=>Math.round(base*.06*Math.min(1,Math.max(0,points)/12000));
export function nonCampaignPayout(run,race){
  if(!run.completed||run.elapsed<25||race.track.length<1000)return 0;
  const base=run.source==='online'&&run.mode!=='campaign'?(run.won?480:190):
    run.source==='solo'&&run.mode==='time'?Math.min(230,75+Math.round(race.track.length/55)):0;
  return base+drivingBonus(base,run.points);
}
export function runDocument(id,userId,r,source,finishTime,now){
  const track=r.campaignRules&&r.track.id==='usui'&&r.laps===2?'usui:laps-2':recordTrack(r.track.id,r.track.reverse,!!r.track.roundTrip,r.turnControl);
  return {id,user_id:userId,track,car:r.car.id,source,mode:r.mode,manual:Number(r.manual),wet:Number(r.wet),night:Number(r.night),
    handling:HANDLING_VERSION,elapsed:finishTime,points:Math.floor(r.skill.points),drift:Math.floor(r.driftPoints),completed:Number(r.s>=(r.finishDistance||r.track.length)),
    won:Number(source==='online'?r.netPlace===1:r.won),created_at:now,campaign_level:(r.campaignRules?campaignEvent:campaignStage)(r.campaignStage)?.id??null,focus_type:r.focus.type,
    focus_enabled:Number(r.focus.enabled!==false),vehicle_build:JSON.stringify(validateBuild(r.car.build)),build_key:buildKey(r.car.build)};
}
export function chestReward(id,cleared,base){
  const chest=campaignChest(id);
  if(!chestAvailable(chest,cleared))throw Object.assign(Error('Cofre bloqueado.'),{status:403});
  const reward=chest.reward;
  return reward.type==='cosmetic'?{...reward,id:cosmeticId(base,reward.slot,reward.keys?.[base]||reward.key)}:reward;
}
export const sqlitePath=()=>process.env.DB_PATH||path.join(process.env.DATA_DIR||path.join(root,'data'),'touge.sqlite');
export class Store {
  constructor(filename=process.env.NODE_TEST_CONTEXT&&!process.env.DB_PATH?':memory:':sqlitePath(),{now=()=>Date.now()}={}){
    this.now=now;if(filename!==':memory:')mkdirSync(path.dirname(path.resolve(filename)),{recursive:true});this.db=new DatabaseSync(filename);this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    const version=this.db.prepare('PRAGMA user_version').get().user_version;
    if(version>11){this.db.close();throw Error('La base de datos requiere una versión más reciente del servidor.');}
    if(version===0){this.db.exec('BEGIN IMMEDIATE');try{this.db.exec(readFileSync(new URL('./migrations/001-accounts.sql',import.meta.url),'utf8'));this.db.exec('COMMIT');}catch(error){this.db.exec('ROLLBACK');this.db.close();throw error;}}

    this.db.exec('BEGIN IMMEDIATE');try{
      this.syncCosmetics();
      if(version<2){
        const update=this.db.prepare('UPDATE profiles SET avatar=?,photo_version=photo_version+1 WHERE user_id=?');
        const grant=this.db.prepare('INSERT OR IGNORE INTO inventory(user_id,item_id,acquired_at) VALUES(?,?,?)');
        for(const profile of this.db.prepare('SELECT user_id,avatar FROM profiles').all()){
          update.run(JSON.stringify(migrateAvatar(JSON.parse(profile.avatar))),profile.user_id);
          for(const item of COSMETICS)if(item.starter)grant.run(profile.user_id,item.id,this.now());
        }
        this.db.exec(readFileSync(new URL('./migrations/002-avatar-rigs.sql',import.meta.url),'utf8'));
      }
      if(version<3){
        this.db.exec(readFileSync(new URL('./migrations/003-campaign-economy.sql',import.meta.url),'utf8'));
        const grantCar=this.db.prepare('INSERT OR IGNORE INTO owned_cars VALUES(?,?,?)'),grantItem=this.db.prepare('INSERT OR IGNORE INTO inventory VALUES(?,?,?)');
        for(const user of this.db.prepare('SELECT id FROM users').all()){
          for(const car of CARS)grantCar.run(user.id,car.id,this.now());
          for(const item of COSMETICS)if(item.starter)grantItem.run(user.id,item.id,this.now());
        }
      }
      if(version<4)this.db.exec(readFileSync(new URL('./migrations/004-vehicle-garage.sql',import.meta.url),'utf8'));
      if(version<5)this.db.exec(readFileSync(new URL('./migrations/005-music.sql',import.meta.url),'utf8'));
      if(version<6)this.db.exec(readFileSync(new URL('./migrations/006-chapter-stories.sql',import.meta.url),'utf8'));
      if(version<7){
        const columns=this.db.prepare('PRAGMA table_info(campaign_progress)').all();
        if(!columns.some(column=>column.name==='handling'))this.db.exec("ALTER TABLE campaign_progress ADD COLUMN handling TEXT NOT NULL DEFAULT 'v8'");
        this.db.exec('PRAGMA user_version=7');
      }
      if(version<8){
        if(!this.db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='email'))this.db.exec('ALTER TABLE users ADD COLUMN email TEXT');
        if(!this.db.prepare('PRAGMA table_info(profiles)').all().some(column=>column.name==='license_background'))this.db.exec('ALTER TABLE profiles ADD COLUMN license_background TEXT');
        this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email); PRAGMA user_version=8');
      }
      if(version<9)this.db.exec(readFileSync(new URL('./migrations/009-collectibles.sql',import.meta.url),'utf8'));
      if(version<10)this.db.exec(readFileSync(new URL('./migrations/010-ranked.sql',import.meta.url),'utf8'));
      if(version<11){const columns=this.db.prepare('PRAGMA table_info(profiles)').all().map(c=>c.name);if(!columns.includes('avatar_portrait'))this.db.exec('ALTER TABLE profiles ADD COLUMN avatar_portrait BLOB');if(!columns.includes('avatar_portrait_key'))this.db.exec('ALTER TABLE profiles ADD COLUMN avatar_portrait_key TEXT');this.db.exec('PRAGMA user_version=11');}
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');this.db.close();throw error;}
    this.dummySalt=randomBytes(16).toString('hex');this.dummyHash=null;
  }
  available(name){return !this.db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(username(name));}
  cloudSave(id){
    this.db.exec('CREATE TABLE IF NOT EXISTS cloud_saves(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,revision INTEGER NOT NULL,digest TEXT NOT NULL,data TEXT NOT NULL)');
    return this.db.prepare('SELECT revision,digest,data FROM cloud_saves WHERE user_id=?').get(id)??null;
  }
  putCloudSave(id,{revision,digest,data}){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const current=this.cloudSave(id);
      const result=current?.digest===digest||(current?.revision??0)!==revision?saveResult(current,digest):{revision:revision+1,digest};
      if(result.revision!==current?.revision)this.db.prepare('INSERT INTO cloud_saves VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,digest=excluded.digest,data=excluded.data').run(id,result.revision,digest,data);
      this.db.exec('COMMIT');
      return result;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  syncCosmetics(){const insert=this.db.prepare('INSERT OR IGNORE INTO cosmetics(id,slot,rig) VALUES(?,?,?)');for(const item of [...COSMETICS,...STUDIO_SHOP])insert.run(item.id,item.slot,item.rig);}
  markChapterStory(id,chapter,phase){
    checkChapterStory(this.progression(id).campaign.map(s=>s.id),chapter,phase);
    this.db.prepare('INSERT OR IGNORE INTO chapter_story_seen VALUES(?,?,?,?)').run(id,chapter,phase,this.now());return this.user(id);
  }
  claimCampaignChest(id,chest){
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const user=this.user(id),reward=chestReward(chest,user.campaign.map(stage=>stage.id),user.avatar.base);
      const claim=this.db.prepare('INSERT OR IGNORE INTO economy_ledger VALUES(?,?,?,?,?,?)').run('chest:'+id+':'+chest,id,0,'chest:'+chest,null,this.now());
      if(claim.changes&&reward.type==='cosmetic')this.db.prepare('INSERT OR IGNORE INTO inventory VALUES(?,?,?)').run(id,reward.id,this.now());
      if(claim.changes&&reward.type==='music')this.db.prepare('INSERT OR IGNORE INTO owned_music VALUES(?,?,?)').run(id,reward.id,this.now());
      this.db.exec('COMMIT');return {user:this.user(id),reward,alreadyClaimed:!claim.changes};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  async register(name,pass,email=null){
    if(email!==null)email=emailAddress(email);
    name=username(name);password(pass);if(!this.available(name))throw Object.assign(Error('Ese nombre de usuario ya está ocupado.'),{status:409});
    const salt=randomBytes(16).toString('hex'),hash=await derivePassword(pass,salt),id=randomUUID();
    this.db.exec('BEGIN IMMEDIATE');try{
      this.db.prepare('INSERT INTO users(id,username,password_hash,salt,created_at,email) VALUES(?,?,?,?,?,?)').run(id,name,hash.toString('hex'),salt,this.now(),email);
      this.db.prepare('INSERT INTO profiles(user_id,display_name,avatar) VALUES(?,?,?)').run(id,name,JSON.stringify(defaultStudioAvatar('male')));
      this.db.prepare('INSERT INTO wallets(user_id) VALUES(?)').run(id);
      const grant=this.db.prepare('INSERT INTO inventory VALUES(?,?,?)');for(const item of COSMETICS)if(item.starter)grant.run(id,item.id,this.now());this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');if(/users\.email/.test(error.message))throw duplicateEmail();if(/UNIQUE/.test(error.message))throw Object.assign(Error('Ese nombre de usuario ya está ocupado.'),{status:409});throw error;}return this.user(id);
  }
  async login(name,pass){
    // Unknown and known users both perform a password derivation.
    const email=typeof name==='string'&&name.includes('@');
    const row=email?this.db.prepare('SELECT * FROM users WHERE email=?').get(emailAddress(name)):typeof name==='string'&&name.length<=24?this.db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE AND email IS NULL').get(name):null;
    const text=typeof pass==='string'&&Buffer.byteLength(pass)<=256?pass:'';
    const candidate=await derivePassword(text,row?.salt||this.dummySalt);
    if(!row||!timingSafeEqual(candidate,Buffer.from(row.password_hash,'hex')))throw invalidCredentials();return this.user(row.id);
  }
  linkEmail(id,value){
    const email=emailAddress(value);
    try{
      if(!this.db.prepare('UPDATE users SET email=? WHERE id=? AND email IS NULL').run(email,id).changes)throw emailAlreadyLinked();
    }catch(error){if(/users\.email/.test(error.message))throw duplicateEmail();throw error;}
    return this.user(id);
  }
  user(id){const p=this.db.prepare('SELECT u.id,u.username,u.email,u.created_at,p.license_background,p.display_name,p.avatar,p.photo_version,p.portrait_mode,p.photo IS NOT NULL AS has_photo,p.default_car,p.arcade_stage,p.onboarded,p.focus_type FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=?').get(id);if(!p)return null;return {id:p.id,username:p.username,hasEmail:!!p.email,licenseBackground:p.license_background,displayName:p.display_name,focusType:p.focus_type,...this.progression(id),avatar:studioAvatarForProfile(JSON.parse(p.avatar)),portraitMode:p.portrait_mode,portraitUrl:`/api/users/${p.id}/portrait?v=${p.photo_version}`,photoVersion:p.photo_version,hasPhoto:!!p.has_photo,defaultCar:p.default_car,arcadeStage:p.arcade_stage,onboarded:!!p.onboarded,createdAt:p.created_at};}
  createSession(id){const token=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex');this.db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(this.now());this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hashToken(token),id,csrf,this.now()+30*24*60*60*1000);return {token,csrf};}
  session(token){if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;const row=this.db.prepare('SELECT user_id,csrf,expires_at FROM sessions WHERE token_hash=? AND expires_at>?').get(hashToken(token),this.now());return row?{user:this.user(row.user_id),csrf:row.csrf,token}:null;}
  logout(token){if(token)this.db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));}
  updateProfile(id,data){
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const {displayName,car,grantStarter,selectedFocus,stage,avatar,mode,onboarded,licenseBackground}=profileUpdate(this.user(id),data);
      if(grantStarter)this.db.prepare('INSERT INTO owned_cars VALUES(?,?,?)').run(id,car,this.now());
      this.db.prepare('UPDATE profiles SET display_name=?,avatar=?,portrait_mode=?,default_car=?,arcade_stage=?,onboarded=?,focus_type=?,license_background=?,photo_version=photo_version+1 WHERE user_id=?').run(displayName,JSON.stringify(avatar),mode,car,stage,Number(onboarded),selectedFocus,licenseBackground,id);
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    return this.user(id);
  }
  setPhoto(id,bytes,mime){this.db.prepare('UPDATE profiles SET photo=?,photo_mime=?,photo_version=photo_version+1 WHERE user_id=?').run(bytes,mime,id);return this.user(id);}
  photo(id){const p=this.db.prepare('SELECT photo,photo_mime FROM profiles WHERE user_id=?').get(id);return p?.photo?{bytes:Buffer.from(p.photo),mime:p.photo_mime}:null;}
  portrait(id,transparent=false){const p=this.db.prepare('SELECT portrait_mode,photo,photo_mime,avatar FROM profiles WHERE user_id=?').get(id);if(!p)return null;if(p.portrait_mode==='photo'&&p.photo)return {bytes:Buffer.from(p.photo),mime:p.photo_mime};return {bytes:Buffer.from(avatarSvg(studioAvatarForProfile(JSON.parse(p.avatar)),transparent)),mime:'image/svg+xml'};}
  progression(id){
    const cleared=this.db.prepare('SELECT level_id AS id,best_time AS bestTime,best_points AS bestPoints,reward_coins AS rewardCoins,handling FROM campaign_progress WHERE user_id=?').all(id)
      .map(({handling,...row})=>({...row,bestTime:handling===campaignTimingVersion(campaignEvent(row.id),HANDLING_VERSION)?row.bestTime:null}));
    const campaignChests=this.db.prepare("SELECT reason FROM economy_ledger WHERE user_id=? AND reason LIKE 'chest:%'").all(id).map(row=>row.reason.slice(6));
    return {chapterStories:this.db.prepare('SELECT chapter_id,phase FROM chapter_story_seen WHERE user_id=?').all(id).map(s=>s.chapter_id+':'+s.phase),music:this.db.prepare('SELECT song_id FROM owned_music WHERE user_id=?').all(id).map(s=>s.song_id),garage:this.garage(id),coins:this.db.prepare('SELECT balance FROM wallets WHERE user_id=?').get(id)?.balance||0,campaign:cleared,campaignChests,focusUnlocked:campaignFocusUnlocks(cleared.map(s=>s.id),campaignChests),cars:this.db.prepare('SELECT car_id FROM owned_cars WHERE user_id=?').all(id).map(c=>c.car_id),cosmetics:avatarInventory(this.db.prepare('SELECT item_id FROM inventory WHERE user_id=?').all(id).map(c=>c.item_id))};
  }
  garage(id){
    const parts=this.db.prepare('SELECT car_id,part_id FROM owned_vehicle_parts WHERE user_id=? ORDER BY part_id').all(id),result={};
    for(const row of this.db.prepare('SELECT * FROM vehicle_builds WHERE user_id=?').all(id))result[row.car_id]={build:validateBuild(row),parts:parts.filter(p=>p.car_id===row.car_id).map(p=>p.part_id)};
    return result;
  }
  vehicleBuild(id,car){return validateBuild(this.db.prepare('SELECT * FROM vehicle_builds WHERE user_id=? AND car_id=?').get(id,car)||stockBuild());}
  requireCar(id,car){if(!ALL_CARS.some(c=>c.id===car)||!this.db.prepare('SELECT 1 FROM owned_cars WHERE user_id=? AND car_id=?').get(id,car))throw Error('Ese coche no pertenece a tu garaje.');}
  ensureBuild(id,car){this.db.prepare('INSERT OR IGNORE INTO vehicle_builds(user_id,car_id) VALUES(?,?)').run(id,car);}
  spend(id,price){if(!this.db.prepare('UPDATE wallets SET balance=balance-? WHERE user_id=? AND balance>=?').run(price,id,price).changes)throw Object.assign(Error('No tienes suficientes monedas.'),{status:409});}
  upgradeVehicle(id,car,system,tier){
    this.requireCar(id,car);const upgrade=Object.hasOwn(UPGRADES,system)?UPGRADES[system]:null;
    if(!upgrade||!Number.isInteger(tier)||tier<1||tier>3)throw Error('Nivel de mejora inválido.');
    this.db.exec('BEGIN IMMEDIATE');try{
      const current=this.vehicleBuild(id,car),alreadyOwned=current[system]>=tier;
      if(!alreadyOwned){
        if(tier!==current[system]+1)throw Error('Compra los niveles anteriores primero.');
        const price=upgrade.prices[tier-1];this.spend(id,price);this.ensureBuild(id,car);
        this.db.prepare(`UPDATE vehicle_builds SET ${system}=? WHERE user_id=? AND car_id=?`).run(tier,id,car);
        this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run(`upgrade:${id}:${car}:${system}:${tier}`,id,-price,`upgrade:${car}:${system}:${tier}`,null,this.now());
      }
      this.db.exec('COMMIT');return {user:this.user(id),alreadyOwned};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  buyVehiclePart(id,car,key){
    this.requireCar(id,car);const part=VEHICLE_PARTS.find(p=>p.id===key);if(!part)throw Error('Pieza visual inválida.');
    this.db.exec('BEGIN IMMEDIATE');try{
      const owns=this.db.prepare('SELECT 1 FROM owned_vehicle_parts WHERE user_id=? AND car_id=? AND part_id=?').get(id,car,key);
      if(!owns){
        this.spend(id,part.price);this.ensureBuild(id,car);this.db.prepare('INSERT INTO owned_vehicle_parts VALUES(?,?,?,?)').run(id,car,key,this.now());
        if(part.slot!=='paint')this.db.prepare(`UPDATE vehicle_builds SET ${part.slot}=? WHERE user_id=? AND car_id=?`).run(part.value,id,car);
        this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run(`vehicle-part:${id}:${car}:${key}`,id,-part.price,`vehicle-part:${car}:${key}`,null,this.now());
      }
      this.db.exec('COMMIT');return {user:this.user(id),alreadyOwned:!!owns};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  customizeVehicle(id,car,patch){
    this.requireCar(id,car);if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['color','vinyl','hood','spoiler','wheels'].includes(k)))throw Error('Personalización inválida.');
    const current=this.vehicleBuild(id,car),next=validateBuild({...current,...patch}),owns=new Set(this.db.prepare('SELECT part_id FROM owned_vehicle_parts WHERE user_id=? AND car_id=?').all(id,car).map(p=>p.part_id));
    if(next.color!==null&&!owns.has('paint'))throw Error('Desbloquea la pintura libre primero.');
    for(const slot of ['vinyl','hood','spoiler','wheels'])if(next[slot]!==stockBuild()[slot]&&!owns.has(VEHICLE_PARTS.find(p=>p.slot===slot&&p.value===next[slot])?.id))throw Error('Compra esa pieza antes de equiparla.');
    this.ensureBuild(id,car);this.db.prepare('UPDATE vehicle_builds SET color=?,vinyl=?,hood=?,spoiler=?,wheels=? WHERE user_id=? AND car_id=?').run(next.color,next.vinyl,next.hood,next.spoiler,next.wheels,id,car);
    return {user:this.user(id)};
  }
  loadout(id){const user=this.user(id);return {focusType:user.focusType,focusEnabled:user.focusUnlocked.includes(user.focusType)};}
  cardInventory(id){
    const owned=this.db.prepare('SELECT card_id AS id,quantity FROM owned_cards WHERE user_id=? ORDER BY card_id').all(id);
    return {owned,favorite:this.db.prepare('SELECT card_id FROM favorite_cards WHERE user_id=?').get(id)?.card_id??null};
  }
  saveVerifiedOnline(match){
    this.db.exec('BEGIN IMMEDIATE');try{
      const created=this.db.prepare('INSERT OR IGNORE INTO verified_online_matches VALUES(?,?,?,?,?)')
        .run(match.id,match.season,match.finishedAt,JSON.stringify(match.results),compressEvidence(match.evidence));
      if(created.changes)for(const result of match.results){
        const run=result.run;
        const fields=Object.keys(run);
        this.db.prepare(`INSERT INTO runs(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`).run(...Object.values(run));
        if(result.coins)this.creditOnline(result.userId,result.coins,match.season===null?'online-direct':'ranked',run.id);
      }
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  creditOnline(id,coins,reason,runId){
    this.db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(coins,id);
    this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run(reason+':'+runId,id,coins,reason,runId,this.now());
  }
  rankedRows(season){
    return standings(this.db.prepare('SELECT finished_at,results FROM verified_online_matches WHERE season=?').all(season)
      .map(row=>({finishedAt:row.finished_at,results:JSON.parse(row.results)})));
  }
  rankedStatus(id){
    const season=seasonAt(this.now());
    this.db.exec('BEGIN IMMEDIATE');try{
      let rewards=[];
      const expired=this.db.prepare('SELECT DISTINCT season FROM verified_online_matches WHERE season<? ORDER BY season').all(settledBefore(this.now()));
      for(const entry of expired){
        const rows=this.rankedRows(entry.season),row=rows.find(row=>row.userId===id);
        if(!row||!this.db.prepare('INSERT OR IGNORE INTO ranked_claims VALUES(?,?)').run(entry.season,id).changes)continue;
        const reward=seasonAward(row.rank,rows.length);
        if(reward.keys)this.db.prepare('INSERT INTO ranked_wallets VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET golden_keys=golden_keys+excluded.golden_keys').run(id,reward.keys);
        this.creditOnline(id,reward.coins,'ranked-season',entry.season+':'+id);
        rewards.push({season:entry.season,...reward});
      }
      const rows=this.rankedRows(season),goldenKeys=this.goldenKeys(id);
      this.db.exec('COMMIT');
      return {season:seasonBounds(season),leaders:rows.slice(0,50),personal:rows.find(row=>row.userId===id)||null,goldenKeys,rewards,coins:this.user(id).coins};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  goldenKeys(id){return this.db.prepare('SELECT golden_keys FROM ranked_wallets WHERE user_id=?').get(id)?.golden_keys||0;}
  onlineProgress(id){
    const runs=this.db.prepare("SELECT * FROM runs WHERE user_id=? AND source='online' ORDER BY created_at,id").all(id);
    const awards=this.db.prepare("SELECT id,delta,reason,run_id FROM economy_ledger WHERE user_id=? AND reason IN ('online','online-direct','ranked','ranked-season') ORDER BY created_at,id").all(id).map(award=>{
      if(award.reason!=='ranked-season')return award;
      const rows=this.rankedRows(Number(award.run_id.split(':')[0])),pilot=rows.find(row=>row.userId===id);
      return {...award,keys:pilot?seasonAward(pilot.rank,rows.length).keys:0};
    });
    return {runs,awards};
  }
  setFavoriteCard(id,card){
    if(card===null)this.db.prepare('DELETE FROM favorite_cards WHERE user_id=?').run(id);
    else{
      const result=this.db.prepare('INSERT INTO favorite_cards SELECT user_id,card_id FROM owned_cards WHERE user_id=? AND card_id=? ON CONFLICT(user_id) DO UPDATE SET card_id=excluded.card_id').run(id,card);
      if(!result.changes)throw Error('Esta carta todavía no está en tu colección.');
    }
    return this.cardInventory(id);
  }
  sellCard(id,card,key,catalog){
    const receipt='card-sale:'+id+':'+cardReceipt(key),reason='card-sale:'+card;
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const prior=this.db.prepare('SELECT reason,delta FROM economy_ledger WHERE id=?').get(receipt);
      const coins=prior?checkCardSale(prior,reason):cardSalePrice(catalog,card);
      if(!prior){
        const owned=this.db.prepare('SELECT quantity FROM owned_cards WHERE user_id=? AND card_id=?').get(id,card);
        if(!owned)throw Object.assign(Error('Ya no tienes unidades de esta carta.'),{status:409});
        if(owned.quantity>1){
          this.db.prepare('UPDATE owned_cards SET quantity=quantity-1 WHERE user_id=? AND card_id=?').run(id,card);
        }else{
          this.db.prepare('DELETE FROM owned_cards WHERE user_id=? AND card_id=?').run(id,card);
          this.db.prepare('DELETE FROM favorite_cards WHERE user_id=? AND card_id=?').run(id,card);
        }
        this.db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(coins,id);
        this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run(receipt,id,coins,reason,null,this.now());
      }
      const result={user:this.user(id),...this.cardInventory(id),coins};
      this.db.exec('COMMIT');
      return result;
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  buyCardChest(id,key,catalog){
    const receipt=cardReceipt(key);
    this.db.exec('BEGIN IMMEDIATE');try{
      const prior=this.db.prepare('SELECT cards FROM card_chests WHERE user_id=? AND receipt=?').get(id,receipt);
      const cards=prior?JSON.parse(prior.cards):openCardChest(catalog);
      if(!prior){
        this.spend(id,cardChest.price);
        const grant=this.db.prepare('INSERT INTO owned_cards VALUES(?,?,1) ON CONFLICT(user_id,card_id) DO UPDATE SET quantity=quantity+1');
        for(const card of cards)grant.run(id,card);
        this.db.prepare('INSERT INTO card_chests VALUES(?,?,?)').run(id,receipt,JSON.stringify(cards));
        this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run('card-chest:'+id+':'+receipt,id,-cardChest.price,'card-chest',null,this.now());
      }
      this.db.exec('COMMIT');return {user:this.user(id),cards};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  buy(id,kind,key){
    if(kind==='car'&&!this.db.prepare('SELECT onboarded FROM profiles WHERE user_id=?').get(id)?.onboarded)throw Error('Completa tu licencia y elige tu coche inicial.');
    const item=kind==='car'?shopCars.find(c=>c.id===key):kind==='cosmetic'?STUDIO_SHOP.find(c=>c.id===key)||COSMETICS.find(c=>c.id===key):null;
    if(!item||item.availableForSale===false||!Number.isInteger(item.price)||item.price<=0)throw Error('Artículo de tienda inválido.');
    this.db.exec('BEGIN IMMEDIATE');try{
      const owns=kind==='car'?this.db.prepare('SELECT 1 FROM owned_cars WHERE user_id=? AND car_id=?').get(id,key):this.db.prepare('SELECT 1 FROM inventory WHERE user_id=? AND item_id=?').get(id,key);
      if(!owns){
        if(item.studio){
          const {avatar}=this.db.prepare('SELECT avatar FROM profiles WHERE user_id=?').get(id);
          if(!item.bases.includes(studioAvatarForProfile(JSON.parse(avatar)).base))throw Object.assign(Error('Esta prenda no está disponible para tu avatar.'),{status:409});
        }
        if(kind==='car')assertShopEra(item,this.db.prepare('SELECT level_id FROM campaign_progress WHERE user_id=?').all(id).map(row=>row.level_id));
        const golden=item.currency==='golden-keys';
        if(golden){
          if(!this.db.prepare('UPDATE ranked_wallets SET golden_keys=golden_keys-? WHERE user_id=? AND golden_keys>=?').run(item.price,id,item.price).changes)
            throw Object.assign(Error('No tienes suficientes llaves doradas.'),{status:409});
        }else this.spend(id,item.price);
        this.db.prepare(kind==='car'?'INSERT INTO owned_cars VALUES(?,?,?)':'INSERT INTO inventory VALUES(?,?,?)').run(id,key,this.now());
        this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run('buy:'+id+':'+kind+':'+key,id,golden?0:-item.price,(golden?'golden-keys:':'')+kind+':'+key,null,this.now());
      }
      this.db.exec('COMMIT');return {user:this.user(id),alreadyOwned:!!owns,goldenKeys:this.goldenKeys(id)};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  buyMusic(id,song){
    if(!song||!/^song-[a-f0-9]{24}$/.test(song.id)||!Number.isSafeInteger(song.price)||song.price<1||song.price>1000000)throw Error('Canción de tienda inválida.');
    this.db.exec('BEGIN IMMEDIATE');try{
      const owns=this.db.prepare('SELECT 1 FROM owned_music WHERE user_id=? AND song_id=?').get(id,song.id);
      if(!owns){this.spend(id,song.price);this.db.prepare('INSERT INTO owned_music VALUES(?,?,?)').run(id,song.id,this.now());this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run('buy:'+id+':music:'+song.id,id,-song.price,'music:'+song.id,null,this.now());}
      this.db.exec('COMMIT');return {user:this.user(id),alreadyOwned:!!owns};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  addRun(id,userId,r,source='solo',finishTime=r.elapsed){
    const run=runDocument(id,userId,r,source,finishTime,this.now()),stage=(r.campaignRules?campaignEvent:campaignStage)(run.campaign_level);
    this.db.exec('BEGIN IMMEDIATE');try{
      const fields=Object.keys(run);
      const inserted=this.db.prepare(`INSERT OR IGNORE INTO runs(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`).run(...Object.values(run));
      if(inserted.changes&&stage&&source==='solo'&&r.mode==='campaign'&&run.completed&&run.won){
        const cleared=this.db.prepare('SELECT * FROM campaign_progress WHERE user_id=?').all(userId);
        const {entitlement,coins}=campaignPayout(stage,cleared,run,r.campaignRules);
        const timingVersion=campaignTimingVersion(r.campaignRules?stage:null,HANDLING_VERSION);
        this.db.prepare('INSERT INTO campaign_progress(user_id,level_id,best_time,best_points,reward_coins,cleared_at,handling) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,level_id) DO UPDATE SET best_time=CASE WHEN campaign_progress.handling=excluded.handling THEN MIN(best_time,excluded.best_time) ELSE excluded.best_time END,best_points=MAX(best_points,excluded.best_points),reward_coins=MAX(reward_coins,excluded.reward_coins),handling=excluded.handling').run(userId,stage.id,finishTime,run.points,entitlement,this.now(),timingVersion);
        if(coins){this.db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(coins,userId);this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run('reward:'+id,userId,coins,'campaign:'+stage.id,id,this.now());}
      }else if(inserted.changes){
        let medals=0;
        const award=this.db.prepare('INSERT OR IGNORE INTO economy_ledger VALUES(?,?,?,?,?,?)');
        for(const medal of medalEntries(run,r.medalTargets)){
          if(award.run(medal.id,userId,medal.coins,medal.reason,id,this.now()).changes)medals+=medal.coins;
        }
        const coins=nonCampaignPayout(run,r);
        if(medals)this.db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(medals,userId);
        if(coins){
          this.db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(coins,userId);
          this.db.prepare('INSERT INTO economy_ledger VALUES(?,?,?,?,?,?)').run('reward:'+id,userId,coins,source==='online'?'online':'time-attack',id,this.now());
        }
      }
      this.db.exec('COMMIT');return this.runResult(id,userId);
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  claimedMedals(userId,track){
    const reasons=medalReasons(track);
    return this.db.prepare('SELECT reason FROM economy_ledger WHERE user_id=? AND reason IN ('+reasons.map(()=>'?').join(',')+')').all(userId,...reasons).map(row=>row.reason);
  }
  runResult(id,userId){
    const run=this.db.prepare('SELECT * FROM runs WHERE id=? AND user_id=?').get(id,userId);if(!run)return null;
    const best=this.db.prepare('SELECT MIN(elapsed) AS time FROM runs WHERE user_id=? AND track=? AND car=? AND source=? AND mode=? AND campaign_level IS ? AND manual=? AND wet=? AND night=? AND handling=? AND build_key=? AND completed=1')
      .get(userId,run.track,run.car,run.source,run.mode,run.campaign_level,run.manual,run.wet,run.night,run.handling,run.build_key);
    const entries=this.db.prepare('SELECT reason,delta FROM economy_ledger WHERE user_id=? AND run_id=?').all(userId,id);
    const medals=entries.filter(row=>row.reason.startsWith(MEDAL_REASON)).map(row=>row.reason.split(':').at(-1));
    return {id,build:JSON.parse(run.vehicle_build),buildKey:run.build_key,time:run.elapsed,points:run.points,drift:run.drift,completed:!!run.completed,won:!!run.won,personalBest:best.time,stats:this.stats(userId),reward:{coins:entries.reduce((sum,row)=>sum+row.delta,0),stage:run.campaign_level,medals},user:this.user(userId)};
  }
  stats(id){return this.db.prepare('SELECT COUNT(*) AS races,COALESCE(SUM(won),0) AS wins,COALESCE(SUM(points),0) AS points,COALESCE(MAX(points),0) AS bestPoints,COALESCE(MAX(drift),0) AS bestDrift FROM runs WHERE user_id=?').get(id);}
  records({userId=null,track='akina',source='solo',wet=false,night=true,manual=false,car=null,mode=null}={}){
    checkRecordFilters({track,source,mode,car});
    const filters=[HANDLING_VERSION,track,source,Number(wet),Number(night),Number(manual)],extra=(userId?' AND r.user_id=?':'')+(car?' AND r.car=?':'')+(mode?' AND r.mode=?':'');if(userId)filters.push(userId);if(car)filters.push(car);if(mode)filters.push(mode);
    return this.db.prepare(`WITH ranked AS (SELECT r.*,u.username,p.display_name,p.photo_version,ROW_NUMBER() OVER(PARTITION BY r.user_id ORDER BY r.elapsed,r.created_at) AS n FROM runs r JOIN users u ON u.id=r.user_id JOIN profiles p ON p.user_id=u.id WHERE r.handling=? AND r.track=? AND r.source=? AND r.wet=? AND r.night=? AND r.manual=? AND r.completed=1${extra}) SELECT user_id AS userId,username,display_name AS displayName,car,elapsed AS time,points,created_at AS createdAt,photo_version AS portraitVersion,build_key AS buildKey,vehicle_build AS vehicleBuild FROM ranked WHERE n=1 ORDER BY elapsed,created_at LIMIT 50`).all(...filters).map(row=>({...row,build:JSON.parse(row.vehicleBuild),portraitUrl:`/api/users/${row.userId}/portrait?v=${row.portraitVersion}`}));
  }
  personal(id){return {stats:this.stats(id),records:this.db.prepare('SELECT track,car,source,manual,wet,night,build_key AS buildKey,MIN(elapsed) AS time,MAX(points) AS points FROM runs WHERE user_id=? AND handling=? AND completed=1 GROUP BY track,car,source,manual,wet,night,build_key ORDER BY track,time').all(id,HANDLING_VERSION)};}
  close(){this.db.close();}
  backup(filename){return backup(this.db,filename);}
}
const layerCache=new Map();
export function avatarSvg(value,transparent=false){
  const layers=avatarLayers(value),defs=[],images=[];
  const imageSize=isStudioRig(value.rig)?'x="16" width="480" height="640"':'width="512" height="640"';
  if(value.rig==='anime-v4')defs.push('<clipPath id="head"><path d="M0 0h512v232H315l20 72H177l20-72H0z"/></clipPath><clipPath id="head-ponytail"><path d="M0 65h512v167H315l20 72H177l20-72H0z"/></clipPath><clipPath id="cuffs"><path d="M0 604h512v36H0z"/></clipPath><clipPath id="arms"><path d="M0 235h151l17 120-45 285H0zM361 235h151v405H389l-45-285z"/></clipPath><clipPath id="tank-female"><path d="M170 243Q256 270 342 243L358 410 339 532Q256 537 173 532L154 410z"/></clipPath><clipPath id="tank-male"><path d="M106 282 188 270Q201 302 256 302Q311 302 324 270L406 282 376 485 369 538H143L136 485z"/></clipPath><clipPath id="shirt-body"><path d="M0 220h512v302H0zM0 522h145v118H0zM367 522h145v118H367z"/></clipPath>');
  if(value.rig==='anime-v4'){const female=value.base==='female',x=female?216:204,y=female?239:259,r=female?40:52;defs.push(`<clipPath id="neck-opening"><path clip-rule="evenodd" d="M0 0h512v640H0zM${x} ${y-22}h${r*2}v36h-${r*2}z"/></clipPath>`);}
  for(const [i,layer] of layers.entries()){
    const key=layer.id+':'+(layer.revision||''),file=layer.url?path.resolve(root,'.'+decodeURIComponent(layer.url)):path.join(root,'assets/avatars/v2/layers',layer.id+'.png');
    if(!file.startsWith(path.join(root,'assets')+path.sep))throw Error('Capa inválida.');
    if(!layerCache.has(key)){if(layerCache.size>512)layerCache.clear();try{layerCache.set(key,readFileSync(file).toString('base64'));}catch(error){if(layer.url&&!isStudioRig(value.rig))return avatarSvg(defaultAvatar(value.base==='female'?'female':'male'),transparent);throw error;}}
    if(layer.tint)defs.push(`<filter id="t${i}" color-interpolation-filters="sRGB"><feFlood flood-color="${layer.tint}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`);
    const original=layer.material==='fabric'?'#344750':layer.id.endsWith('/body')||layer.id.endsWith('/head')?'#dcb28c':layer.id.includes('/hair-')?'#242730':'#344750';
    const tone=layer.tone&&layer.tone!==original;
    if(tone){
      const rgb=layer.tone.slice(1).match(/../g).map(n=>parseInt(n,16)/255);
      const skin=original==='#dcb28c';
      const matrix=skin?rgb.flatMap((v,j)=>[...rgb.map((_,k)=>k===j?v/[220/255,178/255,140/255][j]:0),0,0]):rgb.flatMap(v=>[.2126*.8,.7152*.8,.0722*.8,0,v*.62-.045]);
      defs.push(`<filter id="c${i}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${[...matrix,0,0,0,1,0].join(' ')}"/></filter>`);
    }
    if(layer.colorMatrix)defs.push(`<filter id="c${i}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${layer.colorMatrix.join(' ')}"/></filter>`);
    const filter=layer.tint?` filter="url(#t${i})"`:tone||layer.colorMatrix?` filter="url(#c${i})"`:'';
    images.push(`<image ${imageSize} href="data:image/png;base64,${layerCache.get(key)}"${filter}${(layer.clip||value.rig==='anime-v4'&&/\/outfit-(jacket|hoodie|racer|rally)$/.test(layer.id))?` clip-path="url(#${layer.clip||'neck-opening'})"`:''}${layer.transform?` transform="${layer.transform}"`:''}/>`);
  }
  const background=transparent?'':'<path fill="#273c43" d="M0 0h512v640H0z"/><path fill="#3c5358" d="M0 500 512 80v560H0z"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 640"><defs>${defs.join('')}</defs>${background}${images.join('')}</svg>`;
}
