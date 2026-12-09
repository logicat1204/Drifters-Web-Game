import {createHash} from 'node:crypto';

export const MAX_SAVE_BODY=15*1024*1024;
export const saveDigest=data=>createHash('sha256').update(data).digest('hex');

export function checkCloudSave({revision,data}={}){
  if(!Number.isSafeInteger(revision)||revision<0||typeof data!=='string'||
      data.length<4||data.length%4||data.length>MAX_SAVE_BODY-1024){
    throw Error('Partida de campaña inválida.');
  }
  const bytes=Buffer.from(data,'base64');
  if(bytes[0]!==0x1f||bytes[1]!==0x8b||bytes.toString('base64')!==data)throw Error('Partida de campaña inválida.');
  return {revision,data,digest:saveDigest(data)};
}

export function saveResult(current,digest){
  if(current?.digest===digest)return {revision:current.revision,digest};
  throw Object.assign(Error('Hay otro guardado en la nube. Tu partida local se conservó.'),{status:409});
}
