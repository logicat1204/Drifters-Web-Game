import {STUDIO_PIECES} from './studio-avatar-catalog.mjs';
import {STUDIO_MALE_PIECES} from './studio-male-catalog.mjs';
import {STUDIO_SHOP} from './studio-shop.mjs';

export const STUDIO_AVATAR_DIR='/assets/avatars/studio';
export const STUDIO_SLOTS=['outfit','expression','accessory','hair'];
const catalog={female:STUDIO_PIECES,male:STUDIO_MALE_PIECES};
const rigs={female:'studio-female-v1',male:'studio-male-v1'};
const shopById=new Map(STUDIO_SHOP.map(item=>[item.id,item]));
export const isStudioRig=rig=>rig===rigs.female||rig===rigs.male;
export const studioShopItem=(base,slot,key)=>typeof key==='string'?shopById.get(`studio.${base}.${slot}.${key}`):undefined;

const skinTones={
  original:{labels:['Actual','Original'],swatch:'#f4c3a7'},
  pale:{labels:['Pálida','Pale'],swatch:'#f6d3c7',matrix:[
    .94,0,0,0,.048,
    0,.94,0,0,.094,
    0,0,.94,0,.116,
    0,0,0,1,0
  ]},
  'light-tan':{labels:['Morena clara','Light tan'],swatch:'#c9916d',matrix:[
    .86,0,0,0,.018,
    0,.83,0,0,.002,
    0,0,.79,0,-.012,
    0,0,0,1,0
  ]}
};

export function studioSkinColor(skin){
  return skinTones[skin].swatch;
}

export function studioOptions(base='female',lang='es',inventory=[]){
  const languageIndex=lang==='en'?1:0;
  const baseCatalog=catalog[base];
  if(!Object.hasOwn(catalog,base))throw Error('Base de avatar inválida.');
  const pieces=Object.fromEntries(STUDIO_SLOTS.map(slot=>[
    slot,baseCatalog[slot].map(piece=>[piece[0],piece[languageIndex+1]])
  ]));
  for(const item of STUDIO_SHOP){
    if(item.bases.includes(base)&&inventory.includes(item.id)){
      pieces[item.slot].push([item.key,languageIndex?item.nameEn:item.name]);
    }
  }
  return {...pieces,skin:Object.entries(skinTones).map(([id,{labels}])=>[
    id,base==='male'&&id==='pale'&&!languageIndex?'Pálido':base==='male'&&id==='light-tan'&&!languageIndex?'Moreno claro':labels[languageIndex]
  ])};
}

export function defaultStudioAvatar(base='female'){
  if(!Object.hasOwn(catalog,base))throw Error('Base de avatar inválida.');
  return {version:2,rig:rigs[base],base,skin:'original',
    ...Object.fromEntries(STUDIO_SLOTS.map(slot=>[slot,catalog[base][slot][0][0]]))};
}

function knownPiece(base,slot,id){
  return Object.hasOwn(catalog,base)&&Object.hasOwn(catalog[base],slot)&&
    (catalog[base][slot].some(([key])=>key===id)||studioShopItem(base,slot,id));
}

export function validateStudioAvatar(value){
  if(typeof value.base!=='string'||!Object.hasOwn(catalog,value.base))throw Error('Base de avatar inválida.');
  const avatar=defaultStudioAvatar(value.base);
  if(value.rig!==avatar.rig)throw Error('Base de avatar inválida.');
  const skin=value.skin??avatar.skin;
  if(typeof skin!=='string'||!Object.hasOwn(skinTones,skin))throw Error('Elige un tono de piel válido.');
  avatar.skin=skin;
  for(const slot of STUDIO_SLOTS){
    if(!knownPiece(value.base,slot,value[slot]))throw Error('Elige una opción válida para '+slot+'.');
    avatar[slot]=value[slot];
  }
  return avatar;
}

export function studioPieceUrl(base,slot,id){
  return knownPiece(base,slot,id)&&id!=='none'?`${STUDIO_AVATAR_DIR}/${base}/${slot}/${id}.png`:null;
}

export function studioLayers(value){
  const avatar=validateStudioAvatar(value);
  const base=avatar.base,folder=STUDIO_AVATAR_DIR+'/'+base;
  const colorMatrix=skinTones[avatar.skin].matrix;
  const body=studioShopItem(base,'outfit',avatar.outfit)?.fullArms?'body-full':'body';
  return [
    {id:'studio/'+base+'/'+body,url:folder+'/'+body+'.png',...(colorMatrix?{colorMatrix}:{})},
    ...STUDIO_SLOTS.flatMap(slot=>{
      const url=studioPieceUrl(base,slot,avatar[slot]);
      return url?[{id:'studio/'+base+'/'+slot+'/'+avatar[slot],url}]:[];
    })
  ];
}

const legacyHair={
  male:{short:2,spiked:3,swept:4,long:8,undercut:5,'racer-cap':2,braids:9},
  female:{bob:1,long:17,ponytail:6,wavy:4,pixie:2,'racer-cap':2,twinbun:9,silk:17}
};
const legacyOutfit={
  male:{shirt:12,hoodie:5,racer:7,f1:7,rally:14,champion:8},
  female:{shirt:2,hoodie:13,racer:10,dress:20,sundress:17,bikini:19,sapphire:15}
};
const numbered=(part,index)=>part+'-'+String(index).padStart(2,'0');

export function studioAvatarForProfile(value={}){
  const base=value.base==='female'?'female':'male';
  const avatar=defaultStudioAvatar(base);
  if(isStudioRig(value.rig)&&value.rig===avatar.rig){
    if(typeof value.skin==='string'&&Object.hasOwn(skinTones,value.skin))avatar.skin=value.skin;
    for(const slot of STUDIO_SLOTS)if(knownPiece(base,slot,value[slot]))avatar[slot]=value[slot];
    return avatar;
  }
  const [r,g,b]=/^#[\da-f]{6}$/i.test(value.skin)?value.skin.slice(1).match(/../g).map(n=>parseInt(n,16)):[220,178,140];
  if(r+g+b>=620)avatar.skin='pale';
  if(r+g+b<490)avatar.skin='light-tan';
  const hair=Object.hasOwn(legacyHair[base],value.hair)?legacyHair[base][value.hair]:null;
  if(hair)avatar.hair=numbered('hair',hair);
  const outfit=Object.hasOwn(legacyOutfit[base],value.outfit)?legacyOutfit[base][value.outfit]:null;
  if(outfit)avatar.outfit=numbered(base==='male'?'outfit':'clothes',outfit);
  if(value.mouth==='smile')avatar.expression=base==='male'?'expression-03':'expression-02';
  else if(['sharp','defined','focused','cat'].includes(value.eyes))avatar.expression=base==='male'?'expression-06':'expression-01';
  if(['glasses','glasses-blue','glasses-red','glasses-gold','gafas-podio','stud','earrings'].includes(value.accessory)){
    const lenses={glasses:base==='male'?1:2,'glasses-blue':4,'glasses-red':base==='male'?4:3,'glasses-gold':base==='male'?2:7,'gafas-podio':base==='male'?2:7,stud:base==='male'?6:5,earrings:base==='male'?7:9};
    avatar.accessory=numbered('accessory',lenses[value.accessory]);
  }
  return avatar;
}

export function studioAvatarWithItem(value,item){
  const base=item.bases[0];
  const avatar=value?.base===base?studioAvatarForProfile(value):defaultStudioAvatar(base);
  return validateStudioAvatar({...avatar,[item.slot]:item.key});
}
