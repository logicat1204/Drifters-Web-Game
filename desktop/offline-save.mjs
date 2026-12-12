import {gzip,gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {MAX_SAVE_BODY,saveDigest} from '../server/cloud-save.mjs';

const compress=promisify(gzip),decompress=promisify(gunzip);
const tables=['profiles','wallets','inventory','owned_cars','campaign_progress','economy_ledger',
  'runs','vehicle_builds','owned_vehicle_parts','owned_music','chapter_story_seen','owned_cards','card_chests','favorite_cards'];
const snapshotTables=[...tables,'ranked_wallets'];
const bufferFields=new Set(['photo','avatar_portrait']);

export async function exportSave(db,userId){
  const lists=Object.fromEntries(tables.map(table=>[
    table,db.prepare(`SELECT * FROM ${table} WHERE user_id=? ORDER BY rowid`).all(userId)
  ]));
  const keys=db.prepare('SELECT * FROM ranked_wallets WHERE user_id=? AND golden_keys>0').get(userId);
  if(keys)lists.ranked_wallets=[keys];
  const json=JSON.stringify({version:1,userId,lists},(key,value)=>bufferFields.has(key)&&value instanceof Uint8Array?Buffer.from(value).toString('base64'):value);
  const data=(await compress(json)).toString('base64');
  if(data.length>MAX_SAVE_BODY-1024)throw Error('Esta partida supera el espacio disponible en la nube. Está guardada en este equipo.');
  return data;
}

export async function restoreSave(db,userId,data){
  const {version,userId:sourceId,lists}=JSON.parse(await decompress(Buffer.from(data,'base64'),{maxOutputLength:64*1024*1024}));
  if(version!==1||!/^[-a-f0-9]{36}$/.test(sourceId)||!tables.every(table=>Array.isArray(lists?.[table]))||
      lists.profiles.length!==1||lists.wallets.length!==1)throw Error('La partida guardada pertenece a una versión incompatible.');
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const table of [...snapshotTables].reverse())db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(userId);
    for(const table of snapshotTables){
      const columns=db.prepare(`PRAGMA table_info(${table})`).all().map(column=>column.name);
      for(const row of lists[table]||[]){
        if(!row||row.user_id!==sourceId||Object.keys(row).some(key=>!columns.includes(key)))throw Error('La partida guardada contiene datos incompatibles.');
        const fields=columns.filter(column=>Object.hasOwn(row,column));
        const values=fields.map(field=>{
          const value=row[field];
          if(field==='user_id')return userId;
          if(bufferFields.has(field)&&typeof value==='string')return Buffer.from(value,'base64');
          if(['id','run_id'].includes(field)&&typeof value==='string')return value.replaceAll(':'+sourceId,':'+userId);
          return value;
        });
        db.prepare(`INSERT INTO ${table} (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`).run(...values);
      }
    }
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}

export function importOnlineProgress(db,userId,{runs,awards}){
  const runId=id=>'remote-run:'+saveDigest(id)+':'+userId;
  const columns=db.prepare('PRAGMA table_info(runs)').all().map(column=>column.name);
  const credit=db.prepare('INSERT OR IGNORE INTO economy_ledger VALUES(?,?,?,?,?,?)');
  let changed=false;
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const run of runs){
      if(run.source!=='online'||typeof run.id!=='string')continue;
      const fields=columns.filter(key=>Object.hasOwn(run,key));
      const values=fields.map(key=>key==='id'?runId(run.id):key==='user_id'?userId:run[key]);
      changed=!!db.prepare(`INSERT OR IGNORE INTO runs (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`).run(...values).changes||changed;
    }
    for(const award of awards){
      if(typeof award.id!=='string'||!Number.isSafeInteger(award.delta)||award.delta<0)continue;
      const receipt='remote-award:'+saveDigest(award.id)+':'+userId;
      const linkedRun=award.reason==='ranked-season'||typeof award.run_id!=='string'?null:runId(award.run_id);
      if(!credit.run(receipt,userId,award.delta,'online-verified',linkedRun,Date.now()).changes)continue;
      db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(award.delta,userId);
      if(Number.isSafeInteger(award.keys)&&award.keys>0){
        db.prepare('INSERT INTO ranked_wallets VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET golden_keys=golden_keys+excluded.golden_keys').run(userId,award.keys);
      }
      changed=true;
    }
    db.exec('COMMIT');
    return changed;
  }catch(error){db.exec('ROLLBACK');throw error;}
}
