import {AVATAR_3D_RIG,AVATAR_3D_ITEMS,validateAvatar3D,avatar3DOptions,installAvatar3DItems,defaultAvatar3D} from './avatar-3d.mjs';
import {isStudioRig,studioOptions,validateStudioAvatar,studioLayers,studioAvatarForProfile,studioAvatarWithItem} from './studio-avatar.mjs';
// Each base owns its geometry, catalog and inventory IDs. Only color palettes are shared.
export const AVATAR_VERSION=2;
export const AVATAR_CATALOGS={
  male:{
    hair:[['short','Corto'],['spiked','Puntas'],['swept','Flequillo recto'],['long','Largo']],
    eyes:[['calm','Serenos'],['sharp','Intensos'],['round','Abiertos']],
    mouth:[['neutral','Natural'],['smile','Sonrisa'],['full','Labios definidos']],
    outfit:[['shirt','Camiseta recta'],['jacket','Chaqueta de piloto'],['hoodie','Chompa amplia']],
    accessory:[['none','Sin accesorio'],['glasses','Gafas rectangulares'],['stud','Pendiente metálico'],['cap','Gorra']],
    bottom:[['jeans','Jeans oscuros'],['cargo','Pantalón cargo'],['chinos','Chinos'],['formal','Pantalón de vestir']]
  },
  female:{
    hair:[['bob','Media melena'],['long','Largo en capas'],['ponytail','Cola alta'],['wavy','Ondulado']],
    eyes:[['almond','Almendrados'],['defined','Mirada intensa'],['soft','Mirada abierta']],
    mouth:[['natural','Natural'],['smile','Sonrisa suave'],['defined','Labios definidos']],
    outfit:[['shirt','Camiseta entallada'],['jacket','Cazadora corta'],['hoodie','Chompa con cordones']],
    accessory:[['none','Sin accesorio'],['glasses','Gafas redondeadas'],['earrings','Aros dorados'],['headband','Diadema']],
    bottom:[['jeans','Jeans de cintura alta'],['cargo','Pantalón cargo'],['skirt','Falda plisada'],['shorts','Shorts de denim']]
  }
};
const additions={
 male:{hair:[['undercut','Degradado de piloto',280],['racer-cap','Gorra de piloto',400],['braids','Trenzas recogidas',450]],eyes:[['focused','Concentrados',220],['bright','Mirada cristalina',300]],outfit:[['racer','Mono de piloto',420],['f1','Mono de fórmula',900],['rally','Chaqueta de rally',650],['champion','Piloto nocturno · Legendario',1200]],accessory:[['glasses-blue','Gafas azules',140],['glasses-red','Gafas rojas',140],['glasses-gold','Gafas doradas',220]],makeup:[['none','Sin maquillaje',0],['warpaint','Marcas de equipo',180]]},
 female:{hair:[['pixie','Corto asimétrico',280],['racer-cap','Gorra de piloto',400],['twinbun','Moños dobles',450],['silk','Largo de seda · Legendario',700]],eyes:[['cat','Mirada felina',240],['starlight','Destellos',320]],outfit:[['racer','Mono de piloto',420],['dress','Vestido de noche',650],['sundress','Vestido de verano',450],['bikini','Bikini deportivo',400],['sapphire','Vestido zafiro · Legendario',1200]],accessory:[['glasses-blue','Gafas celestes',140],['glasses-red','Gafas rosas',140],['glasses-gold','Gafas doradas',220]],makeup:[['none','Sin maquillaje',0],['blush','Rubor suave',160],['eyeliner','Delineado',220],['gloss','Brillo de labios',200]]}
};
const cosmeticPrices=new Map();
for(const [base,slots]of Object.entries(additions))for(const [slot,items]of Object.entries(slots)){
 AVATAR_CATALOGS[base][slot]??=[];
 for(const [key,name,price]of items){AVATAR_CATALOGS[base][slot].push([key,name]);cosmeticPrices.set(`${base}.${slot}.${key}`,price);}
}
const palettes={
  base:[['male','Hombre'],['female','Mujer']],
  skin:[['#f0d1b0','Claro'],['#dcb28c','Cálido'],['#c18e68','Medio'],['#a66e4f','Bronce'],['#805039','Oscuro'],['#57382e','Profundo']],
  hairColor:[['#242730','Negro'],['#543a30','Castaño'],['#9b653e','Cobrizo'],['#d6b76c','Rubio'],['#afb9c4','Plata']],
  outfitColor:[['#e0dfd4','Marfil'],['#344750','Azul noche'],['#b14d3c','Rojo'],['#69816c','Verde'],['#514658','Violeta']]
};
export const ANIME_RIG='anime-v4';
export const ANIME_POSES=[['neutral','Serena'],['confident','Segura'],['gentle','Relajada']];
const animeKeys={male:{hair:['short','spiked','swept','long'],eyes:['calm','sharp','round'],mouth:['neutral','smile','full'],outfit:['shirt','jacket','hoodie','racer','rally'],accessory:['none','glasses','stud'],makeup:['none','warpaint']},female:{hair:['wavy','long','bob','ponytail'],eyes:['almond','defined','soft'],mouth:['natural','smile','defined'],outfit:['shirt','jacket','hoodie','racer','dress'],accessory:['none','glasses','earrings'],makeup:['none','blush']}};
export function avatarOptions(base='male',rig='portrait-v2'){
  if(rig===AVATAR_3D_RIG)return avatar3DOptions(base);
  if(isStudioRig(rig))return studioOptions(base);
  const c=AVATAR_CATALOGS[base];if(!c)throw Error('Base de avatar inválida.');
  const options={base:palettes.base,skin:palettes.skin,hair:c.hair,hairColor:palettes.hairColor,eyes:c.eyes,mouth:c.mouth,outfit:c.outfit,outfitColor:palettes.outfitColor,accessory:c.accessory,makeup:c.makeup,bottom:c.bottom,bottomColor:palettes.outfitColor};
  if(rig===ANIME_RIG){for(const slot of Object.keys(animeKeys[base]))options[slot]=options[slot].filter(([key])=>animeKeys[base][slot].includes(key)||COSMETICS.some(i=>i.pack&&i.rig===`portrait-v4-${base}`&&i.slot===slot&&i.key===key));options.pose=ANIME_POSES;}
  if(rig===ANIME_RIG)for(const color of ['outfitColor','bottomColor'])options[color]=options[color].map(([key,name])=>[key,key==='#344750'?'Color original':name]);
  for(const slot of ['hair','eyes','mouth','outfit','bottom','accessory','makeup'])options[slot]=options[slot].filter(([key])=>!COSMETICS.some(i=>i.pack&&i.slot===slot&&i.key===key&&i.bases[0]===base&&i.rig!==`portrait-${rig===ANIME_RIG?'v4':'v2'}-${base}`));
  return options;
}
export function defaultAvatar(base='male'){
  if(!AVATAR_CATALOGS[base])throw Error('Base de avatar inválida.');
  return {version:AVATAR_VERSION,base,skin:'#dcb28c',hair:base==='male'?'short':'bob',hairColor:'#242730',eyes:base==='male'?'calm':'almond',mouth:base==='male'?'neutral':'natural',outfit:'jacket',outfitColor:'#344750',accessory:'none',makeup:'none',bottom:'jeans',bottomColor:'#344750'};
}
export function animeAvatar(value={}){
 const a={...defaultAvatar(value.base==='female'?'female':'male'),...value,rig:ANIME_RIG,pose:value.pose||'neutral'};
 if(a.base==='female'&&(!value.hair||value.version&&!value.rig&&a.hair==='bob'))a.hair='wavy';
 for(const [slot,options]of Object.entries(avatarOptions(a.base,ANIME_RIG)))if(!options.some(([id])=>id===a[slot]))a[slot]=options[0][0];
 return validateAvatar(a);
}
export const DEFAULT_AVATAR=defaultAvatar();
export function validateAvatar(value){
  if(value?.version===3)return validateAvatar3D(value);
  if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==AVATAR_VERSION)throw Error('Versión de avatar inválida.');
  if(isStudioRig(value.rig))return validateStudioAvatar(value);
  if(value.rig!==undefined&&!['portrait-v2',ANIME_RIG].includes(value.rig))throw Error('Formato de avatar inválido.');
  const result={version:AVATAR_VERSION,...(value.rig?{rig:value.rig}:{})};
  for(const [key,items] of Object.entries(avatarOptions(value.base,value.rig))){
    const selected=value[key]??({makeup:'none',bottom:'jeans',bottomColor:'#344750',pose:'neutral'})[key];
    if(!items.some(([id])=>id===selected))throw Error('Elige una opción válida para '+key+'.');
    result[key]=selected;
  }
  return result;
}
export const cosmeticId=(base,slot,key)=>`${base}.${slot}.${key}`;
export const COSMETICS=Object.entries(AVATAR_CATALOGS).flatMap(([base,slots])=>Object.entries(slots).flatMap(([slot,items])=>items.map(([key,name])=>{const id=cosmeticId(base,slot,key),price=cosmeticPrices.get(id)||0;return {id,slot,key,name,price,rarity:name.includes('Legendario')||['f1','silk'].includes(key)?'legendary':price?'rare':'starter',starter:price===0,bases:[base],rig:`portrait-${slot==='bottom'?'v4':'v2'}-${base}`};})));
COSMETICS.push(...AVATAR_3D_ITEMS);
const builtinItems=COSMETICS.slice(),builtinCatalog=structuredClone(AVATAR_CATALOGS);
export const AVATAR_OPTIONS=avatarOptions();
export function animeCompatible(item){const base=item.bases?.[0];return item.pack?item.rig===`portrait-v4-${base}`:!!base&&(item.slot==='bottom'||animeKeys[base][item.slot]?.includes(item.key));}
export function avatarWithItem(value,item){if(item.studio)return studioAvatarWithItem(value,item);const base=item.bases[0];if(item.avatar3d)return validateAvatar3D({...((value?.version===3&&value.base===base)?value:defaultAvatar3D(base)),[item.slot]:item.key});const seed=value?.version!==3&&!isStudioRig(value?.rig)&&value?.base===base?value:defaultAvatar(base);return animeCompatible(item)&&(seed.rig!=='portrait-v2'||item.rig===`portrait-v4-${base}`)?validateAvatar({...animeAvatar(seed),[item.slot]:item.key}):validateAvatar({...defaultAvatar(base),...seed,rig:'portrait-v2',[item.slot]:item.key});}
// New free lower garments are available to returning pilots without a DB migration.
export function avatarInventory(ids=[]){return [...new Set([...ids,...COSMETICS.filter(i=>(i.slot==='bottom'||i.avatar3d||i.pack)&&i.starter).map(i=>i.id)])];}
// Install a complete, validated snapshot. IDs remain stable across pack versions.
export function installCosmetics(items=[]){
 const extra3d=items.filter(i=>i.avatar3d&&i.pack);installAvatar3DItems(extra3d);
 const extra=[],ids=new Set(builtinItems.map(i=>i.id));
 for(const item of items.filter(i=>!i.avatar3d)){const base=item.bases?.[0];if(!item.pack||!builtinCatalog[base]?.[item.slot]||item.id!==cosmeticId(base,item.slot,item.key)||ids.has(item.id)||!item.layers)continue;ids.add(item.id);extra.push(item);}
 for(const [base,slots]of Object.entries(builtinCatalog))for(const [slot,options]of Object.entries(slots))AVATAR_CATALOGS[base][slot].splice(0,Infinity,...options.map(o=>o.slice()),...extra.filter(i=>i.bases[0]===base&&i.slot===slot).map(i=>[i.key,i.name]));
 COSMETICS.splice(0,Infinity,...builtinItems,...extra,...extra3d);
}
// Missing/retired packs never prevent a returning pilot from opening their license.
export function renderableAvatar(value){
  if(value?.version===3)return validateAvatar3D(value);
  if(isStudioRig(value?.rig))return validateAvatar(studioAvatarForProfile(value));
  const a={...defaultAvatar(value?.base==='female'?'female':'male'),...value};
  for(const [slot,items]of Object.entries(avatarOptions(a.base,a.rig)))if(['hair','eyes','mouth','outfit','bottom','accessory','makeup','pose'].includes(slot)&&!items.some(([id])=>id===a[slot]))a[slot]=items[0][0];
  return validateAvatar(a);
}
export function migrateAvatar(value){
  if(value.version===AVATAR_VERSION)return validateAvatar(value);
  if(value.version!==1)throw Error('Versión de avatar inválida.');
  const a={...value,version:AVATAR_VERSION};
  if(a.base==='female'){
    a.hair=({short:'bob',spiked:'ponytail',bob:'bob',long:'long'})[a.hair];
    a.eyes=({calm:'almond',sharp:'defined',round:'soft'})[a.eyes];
    a.mouth=({neutral:'natural',smile:'smile',full:'defined'})[a.mouth];
    if(a.accessory==='cap')a.accessory='headband';
  }else{
    if(a.hair==='bob')a.hair='swept';
    if(a.accessory==='earrings')a.accessory='stud';
  }
  return validateAvatar(a);
}
export function avatarLayers(value){
  if(value?.rig===ANIME_RIG)return animeLayers(value);
  if(isStudioRig(value?.rig))return studioLayers(renderableAvatar(value));
  const a=renderableAvatar(value),layer=(id,tint)=>({id:a.base+'/'+id,...(tint?{tint}:{})});
  const slot=(name,part,original,tint)=>{const item=COSMETICS.find(i=>i.id===cosmeticId(a.base,name,a[name])&&i.pack);return item?{id:item.id+':'+part,url:item.layers[part],revision:item.revision,...(tint?{tint}:{})}:layer(original,tint);};
  return [slot('hair','back','hair-'+a.hair+'-back',a.hairColor),layer('base-skin',a.skin),layer('base-lines'),
    slot('outfit','color','outfit-'+a.outfit+'-color',a.outfitColor),slot('outfit','lines','outfit-'+a.outfit+'-lines'),
    slot('eyes','image','eyes-'+a.eyes),slot('mouth','image','mouth-'+a.mouth),slot('hair','color','hair-'+a.hair+'-front',a.hairColor),slot('hair','lines','hair-'+a.hair+'-lines'),
    ...(a.accessory==='none'?[]:[slot('accessory','image','accessory-'+a.accessory)]),...(a.makeup==='none'?[]:[slot('makeup','image','makeup-'+a.makeup)])];
}
// All v4 layers share registration. Poses rotate the entire head around the neck.
function animeLayers(value){
 const a=renderableAvatar(value),rotate=a.pose==='confident'?-3:a.pose==='gentle'?3:0,transform=rotate?`rotate(${rotate} 256 244)`:undefined;
 const piece=(name,slot,key,tone,head=false)=>{const item=COSMETICS.find(i=>i.id===cosmeticId(a.base,slot,key)&&i.pack&&i.rig===`portrait-v4-${a.base}`);return {id:a.base+'/v4/'+name,url:item?item.layers.image:'/assets/avatars/v4/layers/'+a.base+'/'+name+'.png',revision:item?.revision||'4',...(tone?{tone}:{}),...(head&&transform?{transform}:{}),...(name.startsWith('head')?{clip:'head'}:{})};};
 const skin=piece('body','body','body',a.skin),head=piece('head','head','head',a.skin,true);
 if(a.base==='female'&&a.hair==='ponytail')head.clip='head-ponytail';
 const full=['racer','dress'].includes(a.outfit)||COSMETICS.some(i=>i.pack&&i.key===a.outfit&&i.bases[0]===a.base&&i.occupiesBottom);
 const outfit=COSMETICS.find(i=>i.pack&&i.id===cosmeticId(a.base,'outfit',a.outfit));
 skin.clip=a.outfit==='shirt'?'shirt-body':a.outfit==='dress'||outfit&&outfit.sleeves!=='long'?'arms':'cuffs';
 const top=a.outfit==='shirt'?{...piece('body','outfit','shirt',a.outfitColor),material:'fabric',clip:'tank-'+a.base}:piece('outfit-'+a.outfit,'outfit',a.outfit,a.outfitColor);
 return [skin,head,...(!full?[piece('bottom-'+a.bottom,'bottom',a.bottom,a.bottomColor)]:[]),top,piece('eyes-'+a.eyes,'eyes',a.eyes,null,true),piece('mouth-'+a.mouth,'mouth',a.mouth,null,true),...(a.makeup==='none'?[]:[piece('makeup-'+a.makeup,'makeup',a.makeup,null,true)]),piece('hair-'+a.hair,'hair',a.hair,a.hairColor,true),...(a.accessory==='none'?[]:[piece('accessory-'+a.accessory,'accessory',a.accessory,null,true)])];
}

export function classicAvatar(value={}){if(value.version===3||value.rig===ANIME_RIG)return {...defaultAvatar(value.base==='female'?'female':'male'),rig:'portrait-v2'};return renderableAvatar(value);}
