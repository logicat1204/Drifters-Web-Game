import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
const source=new URL('../assets/avatars/v3/',import.meta.url),destination=new URL('../assets/shop/packs/v3-summer/',import.meta.url);
const catalog=JSON.parse(await readFile(new URL('catalog.json',source),'utf8')),items=[];
for(const item of catalog.items){
 const base=item.bases[0],directory=`${base}/${item.key}/`;
 if(item.slot!=='outfit'||item.rig!==`portrait-v2-${base}`||!/^[a-z0-9-]+$/.test(item.key))throw Error('Prenda incompatible: '+item.id);
 await mkdir(new URL(directory,destination),{recursive:true});
 for(const layer of ['color','lines'])await copyFile(new URL(`layers/${base}/outfit-${item.key}-${layer}.png`,source),new URL(directory+layer+'.png',destination));
 await copyFile(new URL(`previews/${base}-${item.key}.png`,source),new URL(directory+'preview.png',destination));
 const descriptor={id:item.id,base,rig:item.rig,slot:item.slot,name:item.name,price:item.price,rarity:item.rarity,starter:item.price===0,layers:{color:'color.png',lines:'lines.png'},preview:'preview.png'};
 await writeFile(new URL(directory+'item.json',destination),JSON.stringify(descriptor,null,2)+'\n');items.push(directory+'item.json');
}
await writeFile(new URL('pack.json',destination),JSON.stringify({schemaVersion:1,name:'Verano · avatares clásicos',items},null,2)+'\n');
console.log(`${items.length} prendas clásicas registradas con los precios originales de v3.`);
