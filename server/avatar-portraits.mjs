import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {inflateSync,crc32} from 'node:zlib';
import {avatar3DSelectionKey} from '../js/avatar-3d.mjs';
export const avatarPortraitKey=avatar=>createHash('sha256').update(avatar3DSelectionKey(avatar)).digest('hex');
export function decodeAvatarPortrait(value){
 if(typeof value!=='string'||value.length>683000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('El retrato 3D debe ser una imagen PNG de hasta 500 KB.');
 const bytes=Buffer.from(value.slice(value.indexOf(',')+1),'base64');
 if(bytes.length>512000||bytes.length<45||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==512||bytes.readUInt32BE(20)!==640||bytes[24]!==8||![2,6].includes(bytes[25])||bytes[26]||bytes[27]||bytes[28])throw Error('El retrato 3D debe medir 512 × 640 y ocupar como máximo 500 KB.');
 const chunks=[];let offset=8,ended=false;
 while(offset+12<=bytes.length){const length=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8);if(length>bytes.length-offset-12)throw Error('Retrato PNG incompleto.');if(crc32(bytes.subarray(offset+4,offset+8+length))!==bytes.readUInt32BE(offset+8+length))throw Error('El retrato PNG está dañado.');if(type==='IDAT')chunks.push(bytes.subarray(offset+8,offset+8+length));offset+=length+12;if(type==='IEND'){ended=length===0;break;}}
 const row=512*(bytes[25]===6?4:3)+1;
 try{const data=inflateSync(Buffer.concat(chunks),{maxOutputLength:row*640});if(!ended||offset!==bytes.length||data.length!==row*640)throw Error();for(let y=0;y<640;y++)if(data[y*row]>4)throw Error();}catch{throw Error('El retrato PNG está dañado.');}
 return bytes;
}
export function avatarPortraitUpdate(current,avatar,image){
 if(avatar.version!==3){if(image!==undefined)throw Error('La imagen 3D requiere un avatar 3D.');return null;}
 const key=avatarPortraitKey(avatar);
 if(image!==undefined)return {bytes:decodeAvatarPortrait(image),key};
 if(current.avatarPortraitKey===key)return null;
 if(avatar3DSelectionKey(avatar)===avatar3DSelectionKeyForDefault(avatar.base))return {bytes:defaultAvatarPortrait(avatar.base),key};
 throw Error('Espera a que termine de dibujarse el avatar 3D antes de guardar.');
}
import {defaultAvatar3D} from '../js/avatar-3d.mjs';
const avatar3DSelectionKeyForDefault=base=>avatar3DSelectionKey(defaultAvatar3D(base));
const defaults=new Map();
export function defaultAvatarPortrait(base){if(!defaults.has(base))defaults.set(base,readFileSync(new URL('../assets/avatars/3d/default-'+base+'.png',import.meta.url)));return defaults.get(base);}
