import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {itemCatalog} from '../asset_manager/catalog.mjs';
import {CosmeticPacks} from '../server/cosmetic-packs.mjs';
test('asset manager creates, edits and duplicates registered anime lower garments',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'touge-manager-anime-'));
 try{
  await mkdir(path.join(root,'js'),{recursive:true});
  for(const file of ['campaign-events.mjs','avatar.mjs','dealership.mjs','tuning.mjs'])await copyFile('js/'+file,path.join(root,'js',file));
  const target=async file=>{const absolute=path.resolve(root,file);assert.ok(absolute.startsWith(root+path.sep));return absolute;};
  const scan=async folder=>{const result=[];for(const entry of await readdir(path.join(root,folder),{withFileTypes:true}).catch(()=>[])){const file=folder+'/'+entry.name;if(entry.isDirectory())result.push(...await scan(file));else result.push(file);}return result;};
  const commit=async(writes,validate)=>{for(const [file,bytes]of writes){const absolute=await target(file);await mkdir(path.dirname(absolute),{recursive:true});if(bytes===null)await rm(absolute);else await writeFile(absolute,bytes);}await validate();};
  const catalog=itemCatalog({root,target,scan,commit});
  const image=await readFile('assets/avatars/v4/layers/female/bottom-jeans.png');
  const created=await catalog.change({kind:'cosmetics',format:'v4',base:'female',slot:'bottom',name:'Jeans de prueba',price:300,rarity:'rare',uploads:{image:{name:'jeans.png',base64:image.toString('base64')}}});
  let data=JSON.parse(await readFile(await target(created.key),'utf8'));assert.equal(data.rig,'portrait-v4-female');assert.equal(data.poseFamily,'relaxed-front');assert.equal(data.slot,'bottom');
  const old=(await catalog.list()).items.find(i=>i.key===created.key);await catalog.change({...old,price:450});
  data=JSON.parse(await readFile(await target(created.key),'utf8'));assert.equal(data.price,450);
  const copy=await catalog.change({...old,key:undefined,copyFrom:old.key,name:'Copia'});assert.notEqual(copy.key,old.key);
  const packs=new CosmeticPacks(root);await packs.reload();assert.deepEqual(packs.warnings,[]);assert.equal(packs.items.length,2);
 }finally{await rm(root,{recursive:true,force:true});}
});
