import {gzip,gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {MAX_SAVE_BODY} from '../server/cloud-save.mjs';

const compress=promisify(gzip),decompress=promisify(gunzip);
const tables=['profiles','wallets','inventory','owned_cars','campaign_progress','economy_ledger',
  'runs','vehicle_builds','owned_vehicle_parts','owned_music','chapter_story_seen','owned_cards','card_chests','favorite_cards'];
const bufferFields=new Set(['photo','avatar_portrait']);

export async function exportSave(db,userId){
  const lists=Object.fromEntries(tables.map(table=>[
    table,db.prepare(`SELECT * FROM ${table} WHERE user_id=? ORDER BY rowid`).all(userId)
  ]));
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
    for(const table of [...tables].reverse())db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(userId);
    for(const table of tables){
      const columns=db.prepare(`PRAGMA table_info(${table})`).all().map(column=>column.name);
      for(const row of lists[table]){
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
