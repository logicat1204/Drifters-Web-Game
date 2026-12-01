import {readFile} from 'node:fs/promises';
import {AVATAR_3D_BASES} from '../js/avatar-3d.mjs';
// Resources have already passed CosmeticPacks' realpath and containment checks.
export async function readAvatar3DPart(data,resource){
 const base=AVATAR_3D_BASES[data.base];
 if(data.rig!==base?.rig||!['hair','outfit','bottom','shoes','accessory'].includes(data.slot))throw Error('Pieza 3D o base incompatible');
 const part=data.part;
 if(!part||!['skinned','head'].includes(part.binding)||part.binding==='head'&&!['hair','accessory'].includes(data.slot)||part.binding==='skinned'&&!['hair','outfit','bottom','shoes'].includes(data.slot))throw Error('Anclaje 3D incompatible');
 if(data.slot==='outfit'&&base.fullOutfit&&data.occupiesBottom!==true)throw Error('Esta base requiere un conjunto completo');
 const model=await resource(part.model,/\.glb$/i),bytes=await readFile(model.absolute);
 if(bytes.length>8000000||bytes.length<28||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)throw Error('GLB 3D inválido o mayor de 8 MB');
 const length=bytes.readUInt32LE(12);if(length>bytes.length-28)throw Error('GLB incompleto');
 const json=JSON.parse(bytes.toString('utf8',20,20+length));
 if(json.asset?.version!=='2.0'||json.buffers?.length!==1||json.buffers[0].uri||(json.images||[]).some(i=>i.uri||i.bufferView===undefined)||(json.extensionsRequired||[]).some(e=>!['KHR_materials_unlit','KHR_texture_transform'].includes(e)))throw Error('Exporta GLB autocontenido sin compresión ni recursos externos');
 let triangles=0;for(const mesh of json.meshes||[])for(const p of mesh.primitives||[]){if((p.mode??4)!==4)throw Error('La pieza debe usar triángulos');const count=json.accessors?.[p.indices??p.attributes?.POSITION]?.count;if(!Number.isInteger(count))throw Error('Geometría inválida');triangles+=count/3;}
 if(!triangles||triangles>60000)throw Error('La pieza excede el límite de 60.000 triángulos');
 if(part.binding==='skinned'&&!(json.skins?.length))throw Error('La ropa necesita un esqueleto compatible');
 if(part.binding==='head'&&json.skins?.length)throw Error('El accesorio rígido no debe incluir un esqueleto');
 const vector=(value,fallback)=>{const v=value??fallback;if(!Array.isArray(v)||v.length!==3||v.some(n=>!Number.isFinite(n)||Math.abs(n)>3))throw Error('Transformación 3D inválida');return v;};
 const position=vector(part.position,[0,0,0]),rotation=vector(part.rotation,[0,0,0]),scale=part.scale??1;
 if(!Number.isFinite(scale)||scale<.1||scale>3||part.binding==='skinned'&&(position.some(Boolean)||rotation.some(Boolean)||scale!==1))throw Error('La ropa debe conservar su transformación de exportación');
 let bodyMask;
 if(data.bodyMask!==undefined){const mask=data.bodyMask;if(!mask||mask.modelRevision!==base.revision||!mask.primitives||Array.isArray(mask.primitives)||Object.keys(mask.primitives).length>16||Object.entries(mask.primitives).some(([key,value])=>!/^\d{1,2}$/.test(key)||typeof value!=='string'||value.length>16000||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)))throw Error('Máscara de cuerpo incompatible');bodyMask=structuredClone(mask);}
 return {avatar3d:true,occupiesBottom:!!data.occupiesBottom,occupiesShoes:!!data.occupiesShoes,...(bodyMask?{bodyMask}:{}),part:{url:model.url,binding:part.binding,position,rotation,scale},bytes};
}
