import {readFile,readdir,stat} from 'node:fs/promises';
import {randomInt} from 'node:crypto';
import {english} from '../js/languages/en.mjs';

const root=new URL('../assets/cards/',import.meta.url);
const englishRoot=new URL('../assets/cards_en/',import.meta.url);
const weights={common:62,rare:26,special:10,legendary:2};
const salePrices={common:20,rare:140,special:480,legendary:1800};
export const cardChest={price:750,count:3};

async function englishCard(card){
  const filename=card.image.split('/').at(-1);
  const translation=await readFile(new URL(card.id+'.json',englishRoot),'utf8').then(JSON.parse).catch(()=>null);
  const result={...card};
  for(const [field,maxLength] of [['title',80],['description',2400]]){
    const value=translation?.[field];
    if(typeof value==='string'&&value.trim()&&value.length<=maxLength)result[field]=value;
    else result[field]=english.get(card[field].toLowerCase())||card[field];
  }
  for(const image of [filename,...['.webp','.png','.jpg','.jpeg'].map(ext=>card.id+ext)]){
    if(await stat(new URL(image,englishRoot)).then(file=>file.isFile(),()=>false)){
      result.image='/assets/cards_en/'+image;break;
    }
  }
  return result;
}

export async function cardCatalog(locale='es'){
  const entries=await readdir(root,{withFileTypes:true});
  const cards=await Promise.all(entries.filter(entry=>entry.isFile()&&/^\d{3,8}\.json$/.test(entry.name)).map(async entry=>{
    try{
      const {id,title,tier,description,image}=JSON.parse(await readFile(new URL(entry.name,root),'utf8'));
      if(id!==entry.name.slice(0,-5)||!Object.hasOwn(weights,tier)||typeof title!=='string'||!title.trim()||title.length>80||
        typeof description!=='string'||!description.trim()||description.length>2400||
        typeof image!=='string'||!/^\d{3,8}\.(webp|png|jpe?g)$/.test(image)||!(await stat(new URL(image,root))).isFile())return null;
      return {id,title,tier,description,image:'/assets/cards/'+image,salePrice:salePrices[tier]};
    }catch(error){if(error instanceof SyntaxError||error instanceof TypeError||error.code==='ENOENT')return null;throw error;}
  }));
  const catalog=cards.filter(Boolean).sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
  return locale==='en'?Promise.all(catalog.map(englishCard)):catalog;
}

export function openCardChest(catalog){
  if(!catalog.length)throw Object.assign(Error('No hay cartas disponibles.'),{status:409});
  const tiers=Object.entries(weights).map(([tier,weight])=>({pool:catalog.filter(card=>card.tier===tier),weight})).filter(tier=>tier.pool.length);
  const total=tiers.reduce((sum,tier)=>sum+tier.weight,0);
  return Array.from({length:cardChest.count},()=>{
    let roll=randomInt(total);
    const {pool}=tiers.find(({weight})=>(roll-=weight)<0);
    return pool[randomInt(pool.length)].id;
  });
}

export function cardReceipt(id){
  if(typeof id!=='string'||!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(id))throw Error('Identificador de operación inválido.');
  return id;
}

export function cardSalePrice(catalog,cardId){
  const card=catalog.find(item=>item.id===cardId);
  const price=card&&salePrices[card.tier];
  if(!price)throw Object.assign(Error('Esa carta ya no está disponible.'),{status:404});
  return price;
}

export function checkCardSale(prior,reason){
  if(prior.reason!==reason)throw Object.assign(Error('Este recibo corresponde a otra carta.'),{status:409});
  return prior.delta;
}
