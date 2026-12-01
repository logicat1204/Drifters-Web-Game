// Serializable character recipe shared by client and server. No renderer import.
export const AVATAR_3D_VERSION=3;
export const AVATAR_3D_RIG='vrm-v1';
export const AVATAR_3D_RENDER='2';
export const AVATAR_3D_BASES={
 female:{id:'female-v1',rig:'touge-vrm-v1-female',name:'Piloto · Mujer',model:'/assets/avatars/3d/models/female-v1.vrm',revision:'dd398ece',fullOutfit:false},
 male:{id:'male-v1',rig:'touge-vrm-v1-male',name:'Piloto · Hombre',model:'/assets/avatars/3d/models/male-v1.vrm',revision:'4999bcc1',fullOutfit:false}
};
export const AVATAR_3D_POSES=[['relaxed','Natural'],['confident','Confianza'],['gentle','Calma']];
export const AVATAR_3D_PALETTES={
 skin:[['#ffffff','Original'],['#e7c5ae','Cálido'],['#c99a7b','Bronce'],['#98664d','Oscuro']],
 hairColor:[['#24222c','Carbón'],['#563729','Castaño'],['#966647','Cobrizo'],['#ffffff','Rubio original'],['#aebfd1','Plata']],
 eyeColor:[['#ffffff','Original'],['#80b8d6','Azul'],['#73aa8a','Verde'],['#c49354','Ámbar'],['#a99ac7','Lavanda']],
 outfitColor:[['#ffffff','Original'],['#323640','Carbón'],['#5d7282','Azul acero'],['#846c7e','Malva'],['#778374','Oliva']],
 bottomColor:[['#ffffff','Original'],['#323640','Carbón'],['#5d7282','Azul acero'],['#846c7e','Malva'],['#778374','Oliva']]
};
const definitions={
 female:{hair:[['vrm-tail','Cola alta',{variant:'tail'}],['vrm-bob','Media melena',{variant:'bob'}]],outfit:[['vrm-original','Vestido base',{variant:'original'}]],bottom:[['vrm-original','Base interior',{variant:'original'}]],shoes:[['vrm-original','Calzado base',{variant:'original'}]]},
 male:{hair:[['vrm-short','Corto',{variant:'original'}]],outfit:[['vrm-original','Conjunto base',{variant:'original'}]],bottom:[['vrm-original','Pantalón base',{variant:'original'}]],shoes:[['vrm-original','Calzado base',{variant:'original'}]]}
};
const common={eyes:[['vrm-serene','Mirada serena',{variant:'serene'}],['vrm-focused','Mirada decidida',{variant:'focused'}],['vrm-soft','Mirada suave',{variant:'soft'}]],mouth:[['vrm-neutral','Natural',{variant:'neutral'}],['vrm-smile','Sonrisa',{variant:'smile'}],['vrm-parted','Labios entreabiertos',{variant:'parted'}]],makeup:[['vrm-none','Sin maquillaje',{variant:'none'}],['vrm-blush','Rubor suave',{variant:'blush'}]],accessory:[['vrm-none','Sin accesorio',{variant:'none'}],['vrm-glasses','Gafas de piloto',{variant:'glasses'}]]};
export const AVATAR_3D_ITEMS=Object.entries(definitions).flatMap(([base,slots])=>Object.entries({...slots,...common}).flatMap(([slot,items])=>items.map(([key,name,effect])=>({id:`${base}.${slot}.${key}`,key,name,slot,price:0,rarity:'starter',starter:true,bases:[base],rig:AVATAR_3D_BASES[base].rig,avatar3d:true,effect}))));
const builtins=AVATAR_3D_ITEMS.slice();
export function installAvatar3DItems(items=[]){AVATAR_3D_ITEMS.splice(0,Infinity,...builtins,...items.filter(i=>i.avatar3d&&!builtins.some(b=>b.id===i.id)));}
export function avatar3DOptions(base='female'){
 if(!AVATAR_3D_BASES[base])throw Error('Base 3D inválida.');
 return {base:[['female','Mujer'],['male','Hombre']],...AVATAR_3D_PALETTES,...Object.fromEntries(['hair','eyes','mouth','outfit','bottom','shoes','makeup','accessory'].map(slot=>[slot,AVATAR_3D_ITEMS.filter(i=>i.bases[0]===base&&i.slot===slot).map(i=>[i.key,i.name])])),pose:AVATAR_3D_POSES,view:[['front','Frente'],['left','¾ izquierda'],['right','¾ derecha']]};
}
export function defaultAvatar3D(base='female'){
 const model=AVATAR_3D_BASES[base];if(!model)throw Error('Base 3D inválida.');
 return {version:3,rig:AVATAR_3D_RIG,model:model.id,base,skin:'#ffffff',hair:base==='female'?'vrm-tail':'vrm-short',hairColor:'#24222c',eyes:'vrm-serene',eyeColor:'#ffffff',mouth:'vrm-neutral',outfit:'vrm-original',outfitColor:'#ffffff',bottom:'vrm-original',bottomColor:'#ffffff',shoes:'vrm-original',makeup:'vrm-none',accessory:'vrm-none',pose:'relaxed',view:'front'};
}
export function validateAvatar3D(value){
 if(!value||Array.isArray(value)||value.version!==3||value.rig!==AVATAR_3D_RIG||value.model!==AVATAR_3D_BASES[value.base]?.id)throw Error('Modelo de avatar 3D inválido.');
 const result={version:3,rig:AVATAR_3D_RIG,model:value.model};
 for(const [key,options]of Object.entries(avatar3DOptions(value.base))){const selected=key==='shoes'&&value[key]===undefined?'vrm-original':value[key];if(!options.some(([id])=>id===selected))throw Error('Elige una opción 3D válida para '+key+'.');result[key]=selected;}
 return result;
}
export function avatar3DItem(avatar,slot){return AVATAR_3D_ITEMS.find(i=>i.id===`${avatar.base}.${slot}.${avatar[slot]}`);}
export function avatar3DSelectionKey(value){const a=validateAvatar3D(value);return JSON.stringify({appearance:a,render:AVATAR_3D_RENDER,modelRevision:AVATAR_3D_BASES[a.base].revision,parts:['hair','eyes','mouth','outfit','bottom','shoes','makeup','accessory'].map(slot=>avatar3DItem(a,slot)?.revision||'native')});}
export function avatar3DOutfitCoverage(a){const item=avatar3DItem(a,'outfit');return {bottom:a.base==='female'&&a.outfit==='vrm-original'||!!item?.occupiesBottom,shoes:!!item?.occupiesShoes};}
export function toAvatar3D(value={}){const fallback=defaultAvatar3D(value.base==='male'?'male':'female');if(value.version!==3)return fallback;const a={...fallback,...value,rig:AVATAR_3D_RIG,model:fallback.model,base:fallback.base};for(const [key,options]of Object.entries(avatar3DOptions(a.base)))if(!options.some(([id])=>id===a[key]))a[key]=fallback[key];return validateAvatar3D(a);}
