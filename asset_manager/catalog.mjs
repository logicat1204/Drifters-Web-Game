import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {parseShopSong} from '../server/media.mjs';
import {CosmeticPacks} from '../server/cosmetic-packs.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const fail=message=>{throw Error(message);};
const text=(value,max=80)=>typeof value==='string'&&value.trim()&&value.trim().length<=max?value.trim():fail('Completa los campos de texto.');
const price=value=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=1000000?Number(value):fail('El precio debe estar entre 1 y 1.000.000.');
const imageExtension=name=>/\.(png|webp|jpe?g)$/i.exec(name||'')?.[0].toLowerCase()||fail('Selecciona una imagen PNG, JPG o WebP.');
function literal(source,start,end){
  const from=source.indexOf(start),to=source.indexOf(end,from+start.length);
  if(from<0||to<0)fail('La estructura del catálogo cambió.');
  const body=source.slice(from+start.length,to);
  return {value:runInNewContext('('+body+')',Object.create(null),{timeout:1000}),replace:value=>source.slice(0,from+start.length)+JSON.stringify(value,null,2)+source.slice(to)};
}
export function itemCatalog({root,scan,target,commit}){
  const read=file=>readFile(path.join(root,file),'utf8');
  async function carPrices(){
    const file='js/dealership.mjs',source=(await read(file)).replaceAll('\r\n','\n');
    if(source.includes('const managedPrices='))return {file,revision:digest(source),...literal(source,'const managedPrices=',';\n')};
    return {file,revision:digest(source),value:{},replace:value=>'const managedPrices='+JSON.stringify(value,null,2)+';\n'+source.replace('return {...car,price,era:', 'return {...car,price:managedPrices[car.id]??price,era:')};
  }
  async function sourceData(kind){
    const definitions={chests:['js/campaign-events.mjs','const chestRewards=',';\nexport const CAMPAIGN_CHESTS'],base:['js/avatar.mjs','const additions=',';\nconst cosmeticPrices'],starter:['js/avatar.mjs','export const AVATAR_CATALOGS=',';\nconst additions'],parts:['js/tuning.mjs','export const VEHICLE_PARTS=',';\nexport const PAINTS']};
    const [file,start,end]=definitions[kind];
    const source=(await read(file)).replaceAll('\r\n','\n');
    return {file,revision:digest(source),...literal(source,start,end)};
  }
  async function list(){
    const items=[],packFiles=await scan('assets/shop/packs');
    for(const file of await scan('assets/cards'))if(/^assets\/cards\/\d{3,8}\.json$/.test(file)){
      const raw=await read(file);try{const data=JSON.parse(raw);items.push({...data,kind:'cards',key:file,revision:digest(raw),preview:'assets/cards/'+data.image});}catch{}
    }
    for(const file of await scan('songs/shop')){const data=parseShopSong(path.basename(file));if(data)items.push({...data,kind:'music',key:file,revision:digest(await readFile(path.join(root,file))),audio:file});}
    for(const file of packFiles.filter(f=>f.endsWith('/item.json'))){const raw=await read(file);try{const data=JSON.parse(raw),dir=file.slice(0,file.lastIndexOf('/'));items.push({...data,kind:'cosmetics',key:file,revision:digest(raw),previewFile:data.preview||null,preview:dir+'/'+(data.preview||Object.values(data.layers)[0])});}catch{}}
    const chest=await sourceData('chests');
    for(const [chapter,[requires,reward]] of Object.entries(chest.value))items.push({...reward,kind:'chests',key:chapter,title:chapter,requires,rewardKey:reward.key,rewardType:reward.type,revision:chest.revision});
    const base=await sourceData('base');
    for(const [gender,slots] of Object.entries(base.value))for(const [slot,rows] of Object.entries(slots))for(const [id,name,cost] of rows)items.push({kind:'base',key:gender+'.'+slot+'.'+id,id,name,price:cost,base:gender,slot,revision:base.revision});
    const starter=await sourceData('starter');
    for(const [gender,slots] of Object.entries(starter.value))for(const [slot,rows] of Object.entries(slots))for(const [id,name] of rows)items.push({kind:'base',key:gender+'.'+slot+'.'+id,id,name,price:0,starter:true,base:gender,slot,revision:starter.revision});
    const parts=await sourceData('parts');
    for(const part of parts.value)items.push({...part,kind:'parts',key:part.id,revision:parts.revision});
    const prices=await carPrices(),{ALL_CARS}=await import('../js/sim.mjs'),{shopCar}=await import('../js/dealership.mjs');
    for(const car of ALL_CARS)items.push({...shopCar(car),kind:'cars',key:car.id,price:prices.value[car.id]??shopCar(car).price,revision:prices.revision});
    const {CAMPAIGN_CHAPTERS}=await import('../js/campaign.mjs');
    const {campaignEvents}=await import('../js/campaign-events.mjs');
    const {COSMETICS}=await import('../js/avatar.mjs');
    const warnings=new CosmeticPacks(root);await warnings.reload();
    return {items,chapters:CAMPAIGN_CHAPTERS.map(c=>({id:c.id,name:c.name})),events:campaignEvents().map(e=>({id:e.baseId||e.id,name:e.name,chapter:e.chapter})),baseOptions:COSMETICS.filter(c=>c.starter),warnings:warnings.warnings};
  }
  async function change(data,remove=false){
    const catalog=await list(),old=data.key?catalog.items.find(i=>i.kind===data.kind&&i.key===data.key):null;
    const copy=data.copyFrom?catalog.items.find(i=>i.kind===data.kind&&i.key===data.copyFrom):null;
    if(data.copyFrom&&!copy)fail('El artículo original ya no existe.');
    if(data.key&&!old)fail('El artículo ya no existe. Actualiza el catálogo.');
    if(old&&old.revision!==data.revision)fail('Este artículo cambió. Vuelve a abrirlo.');
    const writes=new Map();
    const put=(file,body)=>writes.set(file,Buffer.isBuffer(body)?body:Buffer.from(typeof body==='string'?body:JSON.stringify(body,null,2)+'\n'));
    const upload=(file,value)=>{if(!value?.base64)fail('Selecciona el archivo requerido.');put(file,Buffer.from(value.base64,'base64'));};
    let key=old?.key;
    if(data.kind==='cards'){
      const existing=(await scan('assets/cards')).filter(file=>/\/\d{3,8}\.json$/.test(file)).map(file=>Number(path.basename(file,'.json')));
      const id=old?.id||String(Math.max(0,...existing)+1).padStart(3,'0');
      if(!/^\d{3,8}$/.test(id))fail('Se agotaron los identificadores de cartas admitidos por el juego.');
      key='assets/cards/'+id+'.json';
      if(remove)writes.set(key,null);
      else{
        const tier=['common','rare','special','legendary'].includes(data.tier)?data.tier:fail('Rareza inválida.');
        const image=data.upload?id+imageExtension(data.upload.name):old?.image||copy?.image||fail('Selecciona la ilustración de la carta.');
        if(data.upload)upload('assets/cards/'+image,data.upload);
        put(key,{id,title:text(data.title),tier,description:text(data.description,2400),image});
      }
    }else if(data.kind==='music'){
      if(remove)writes.set(old.key,null);
      else{
        const title=text(data.title).replaceAll('_',' '),author=text(data.author).replaceAll('_',' ');
        if(/[\\/:*?"<>|]/.test(title+author))fail('El título y el autor contienen caracteres no válidos.');
        const extension=path.extname(data.upload?.name||old?.key||copy?.key||'').toLowerCase();
        if(!['.mp3','.opus','.ogg','.wav','.m4a','.flac','.aac','.webm'].includes(extension))fail('Selecciona un archivo de audio.');
        key='songs/shop/'+title+'_'+author+'_'+price(data.price)+extension;
        if(key!==old?.key&&catalog.items.some(i=>i.key===key))fail('Ya existe esta canción.');
        const identity=parseShopSong(path.basename(key));
        if(catalog.items.some(i=>i.kind==='music'&&i.id===identity.id&&i.key!==old?.key))fail('Ya existe una canción con ese título y artista.');
        if(data.upload)upload(key,data.upload);else put(key,await readFile(await target(old?.key||copy?.key)));
        if(old&&old.key!==key)writes.set(old.key,null);
      }
    }else if(data.kind==='cosmetics'){
      const base=old?.base||data.base,slot=old?.slot||data.slot;
      if(!['male','female'].includes(base)||!['hair','eyes','mouth','outfit','bottom','accessory','makeup'].includes(slot))fail('Elige avatar y categoría.');
      const id=old?.id||base+'.'+slot+'.custom-'+randomUUID().slice(0,8);
      key=old?.key||'assets/shop/packs/manager/'+base+'/'+slot+'/'+id.split('.').at(-1)+'/item.json';
      const pack=key.split('/').slice(0,4).join('/'),manifestFile=pack+'/pack.json';
      const manifest=JSON.parse(await read(manifestFile).catch(e=>{if(e.code==='ENOENT')return '{"schemaVersion":1,"items":[]}';throw e;}));
      const relative=key.slice(pack.length+1);
      if(remove){writes.set(key,null);manifest.items=manifest.items.filter(p=>p!==relative);}
      else{
        const rig=old?.rig||copy?.rig||((data.format||'v4')==='v4'?'portrait-v4-':'portrait-v2-')+base;
        if(!['portrait-v4-'+base,'portrait-v2-'+base].includes(rig))fail('Formato de avatar inválido.');
        const modern=rig==='portrait-v4-'+base;
        const layers={...old?.layers},required=modern?['image']:slot==='hair'?['back','color','lines']:slot==='outfit'?['color','lines']:['image'];
        for(const layer of required){
          const file=data.uploads?.[layer];
          if(file){if(!/\.png$/i.test(file.name))fail('Las capas requieren PNG transparente de 512 × 640.');layers[layer]=layer+'.png';upload(path.posix.dirname(key)+'/'+layers[layer],file);}
          else if(copy?.layers[layer]){layers[layer]=layer+'.png';put(path.posix.dirname(key)+'/'+layers[layer],await readFile(await target(path.posix.normalize(path.posix.dirname(copy.key)+'/'+copy.layers[layer]))));}
          if(!layers[layer])fail('Falta la capa '+layer+'.');
        }
        const rarity=['common','rare','legendary'].includes(data.rarity)?data.rarity:fail('Rareza inválida.');
        const item={base,rig,...(modern?{poseFamily:'relaxed-front',...(slot==='outfit'?{occupiesBottom:!!data.occupiesBottom,sleeves:data.sleeves||'long'}:{})}:{}),slot,id,name:text(data.name,70),price:price(data.price),rarity,layers,currency:data.currency==='golden-keys'?'golden-keys':'coins',availableForSale:data.availableForSale!==false};
        if(old?.previewFile)item.preview=old.previewFile;
        if(data.previewUpload){item.preview='preview'+imageExtension(data.previewUpload.name);upload(path.posix.dirname(key)+'/'+item.preview,data.previewUpload);}
        put(key,item);if(!manifest.items.includes(relative))manifest.items.push(relative);
      }
      put(manifestFile,manifest);
    }else if(data.kind==='cars'){
      if(!old||remove)fail('Puedes ajustar el precio de cada vehículo existente.');
      const prices=await carPrices();if(prices.revision!==data.revision)fail('El catálogo cambió. Vuelve a abrir el vehículo.');
      prices.value[old.id]=price(data.price);put(prices.file,prices.replace(prices.value));
    }else if(['chests','base','parts'].includes(data.kind)){
      const source=await sourceData(old?.starter?'starter':data.kind);
      if(old&&source.revision!==data.revision)fail('El catálogo cambió. Actualiza antes de guardar.');
      if(data.kind==='chests'){
        key=old?.key||data.chapter;
        if(!catalog.chapters.some(c=>c.id===key))fail('Elige una región.');
        if(!old&&source.value[key])fail('La región ya tiene un cofre.');
        if(remove)delete source.value[key];
        else{
          if(!catalog.events.some(e=>e.chapter===key&&e.id===data.requires))fail('Selecciona el evento que desbloquea el cofre.');
          let reward;
          if(data.rewardType==='focus'){if(!['balance','time','drift'].includes(data.rewardId))fail('Selecciona una superconcentración.');reward={type:'focus',id:data.rewardId};}
          else if(data.rewardType==='music'){
            const music=catalog.items.find(i=>i.kind==='music'&&i.id===data.rewardId);
            if(!music&&!(old?.rewardType==='music'&&old.id===data.rewardId))fail('Selecciona una canción de la tienda.');
            reward={type:'music',id:music?.id||old.id,name:music?.name||old.name};
          }
          else if(data.rewardType==='cosmetic'){
            const male=catalog.items.find(i=>['base','cosmetics'].includes(i.kind)&&i.key===data.maleKey),female=catalog.items.find(i=>['base','cosmetics'].includes(i.kind)&&i.key===data.femaleKey);
            if(!male||!female||male.base!=='male'||female.base!=='female'||male.slot!==female.slot)fail('Elige un cosmético de la misma categoría para cada avatar.');
            reward={type:'cosmetic',slot:male.slot,keys:{male:male.id.split('.').at(-1),female:female.id.split('.').at(-1)},name:text(data.name)};
          }else fail('Elige un tipo de recompensa.');
          source.value[key]=[data.requires,reward];
        }
      }else if(data.kind==='base'){
        if(!old||remove)fail('Estos cosméticos forman el avatar base. Puedes cambiar su nombre y precio.');
        const row=source.value[old.base][old.slot].find(row=>row[0]===old.id);row[1]=text(data.name,70);if(!old.starter)row[2]=old.price===0?0:price(data.price);
      }else{
        if(!old||remove)fail('Las piezas existentes admiten cambios de nombre, descripción y precio.');
        const part=source.value.find(p=>p.id===old.id);Object.assign(part,{name:text(data.name),description:text(data.description,500),price:price(data.price)});
      }
      put(source.file,source.replace(source.value));
    }else fail('Categoría desconocida.');
    await commit(writes,async()=>{
      if(data.kind==='cosmetics'){
        const packs=new CosmeticPacks(root);await packs.reload();
        const pack=key.split('/')[3],warning=packs.warnings.find(w=>w.pack===pack);if(warning)fail(warning.error);
      }
    });
    return {key,kind:data.kind};
  }
  return {list,change};
}
