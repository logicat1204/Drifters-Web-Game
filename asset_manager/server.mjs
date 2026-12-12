import http from 'node:http';
import {readFile,readdir,realpath,mkdir,writeFile,rename,unlink} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {itemCatalog} from './catalog.mjs';
import {defaultStudioAvatar,studioOptions,studioLayers,STUDIO_AVATAR_DIR} from '../js/studio-avatar.mjs';
import {STUDIO_SHOP} from '../js/studio-shop.mjs';

const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const port=Number(process.env.ASSET_MANAGER_PORT)||4176,host=`127.0.0.1:${port}`,origin=`http://${host}`;
const folders=['assets/cards','assets/shop/packs','assets/avatars','assets/avatar_lab','songs/shop','songs/menu','campaign_files'];
const sources=['js/campaign-events.mjs','js/avatar.mjs','js/dealership.mjs','js/tuning.mjs','js/vehicles.mjs','js/sim.mjs','server/collectibles.mjs'];
const editable=/\.(json|mjs|md)$/i,media=/\.(png|jpe?g|webp|mp3|opus|ogg|wav|m4a|flac|aac|webm)$/i;
const hash=b=>createHash('sha256').update(b).digest('hex');
const error=(message,status=400)=>Object.assign(Error(message),{status});
async function target(relative,create=false){
  if(typeof relative!=='string'||relative.includes('\\')||relative.split('/').some(p=>!p||p.startsWith('.'))||!(sources.includes(relative)||folders.some(f=>relative.startsWith(f+'/'))))throw error('Ruta fuera del catálogo.');
  const absolute=path.resolve(root,relative);
  let check=absolute;
  while(true){try{const resolved=await realpath(check);if(!resolved.startsWith(root+path.sep)&&resolved!==root)throw error('Ruta externa.');break;}catch(e){if(e.code!=='ENOENT'||!create)throw e;check=path.dirname(check);}}
  return absolute;
}
async function scan(folder){
  const entries=await readdir(path.join(root,folder),{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  const result=[];
  for(const entry of entries){if(entry.isSymbolicLink()||entry.name.startsWith('.'))continue;const file=folder+'/'+entry.name;if(entry.isDirectory())result.push(...await scan(file));else if(editable.test(file)||media.test(file))result.push(file);}
  return result;
}
async function backup(file,bytes){const destination=path.join(root,'asset_manager','backups',Date.now()+'-'+randomUUID(),file);await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,bytes);}
async function commit(writes,validate){
  const originals=new Map(),done=[];
  for(const file of writes.keys()){
    const location=await target(file,true);
    const old=await readFile(location).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    originals.set(file,old);if(old)await backup(file,old);
  }
  try{
    for(const [file,bytes] of writes){
      const location=await target(file,true);done.push(file);
      if(bytes===null)await unlink(location);
      else{await mkdir(path.dirname(location),{recursive:true});const temp=location+'.'+randomUUID()+'.tmp';await writeFile(temp,bytes);await rename(temp,location);}
    }
    await validate();
  }catch(e){
    for(const file of done.reverse()){
      const location=await target(file,true),old=originals.get(file);
      if(old)await writeFile(location,old);else await unlink(location).catch(err=>{if(err.code!=='ENOENT')throw err;});
    }
    throw e;
  }
}
const catalog=itemCatalog({root,scan,target,commit});
let edits=Promise.resolve();
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp3':'audio/mpeg','.opus':'audio/ogg','.ogg':'audio/ogg','.wav':'audio/wav','.m4a':'audio/mp4','.aac':'audio/aac','.webm':'audio/webm','.flac':'audio/flac','.json':'application/json','.mjs':'text/javascript'};
export const server=http.createServer(async(req,res)=>{
  const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  try{
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)throw error('Origen no permitido.',403);
    const url=new URL(req.url,origin),file=url.searchParams.get('file');
    if(url.pathname==='/api/avatar-lab'&&req.method==='GET'){
      const selection=url.searchParams.get('base');
      const base=selection==='female'||selection==='studio'?'female':'male';
      const options=studioOptions(base,'es',STUDIO_SHOP.map(item=>item.id));
      const avatar=defaultStudioAvatar(base);
      for(const [key,items] of Object.entries(options)){
        const value=url.searchParams.get(key);
        if(key!=='base'&&items.some(([id])=>id===value))avatar[key]=value;
      }
      const layers=studioLayers(avatar).map(({url,colorMatrix})=>({
        file:url.slice(1),colorMatrix
      }));
      const files=(await Promise.all([scan('assets/avatar_lab'),scan(STUDIO_AVATAR_DIR.slice(1))])).flat()
        .filter(file=>/\.(png|jpe?g|webp)$/i.test(file));
      json(200,{avatar,options,layers,files,size:'480x640'});return;
    }
    if(url.pathname==='/api/items'&&req.method==='GET'){await edits;json(200,await catalog.list());return;}
    if(url.pathname==='/api/items'&&['PUT','DELETE'].includes(req.method)){
      if(req.headers.origin!==origin)throw error('Origen requerido.',403);
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>35*1024*1024)throw error('Máximo 35 MB.',413);chunks.push(chunk);}
      const data=JSON.parse(Buffer.concat(chunks).toString());
      const operation=edits.then(()=>catalog.change(data,req.method==='DELETE'));
      edits=operation.catch(()=>{});json(200,await operation);return;
    }
    if(url.pathname==='/api/catalog'&&req.method==='GET'){json(200,{files:[...(await Promise.all(folders.map(scan))).flat(),...sources]});return;}
    if(url.pathname==='/api/file'&&req.method==='GET'){
      const location=await target(file),bytes=await readFile(location);
      json(200,{file,revision:hash(bytes),text:editable.test(file)?bytes.toString('utf8'):null,size:bytes.length});return;
    }
    if(url.pathname==='/api/file'&&['PUT','DELETE'].includes(req.method)){
      if(req.headers.origin!==origin)throw error('Origen requerido.',403);
      const location=await target(file,true),chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>35*1024*1024)throw error('Máximo 35 MB.',413);chunks.push(chunk);}
      const data=JSON.parse(Buffer.concat(chunks).toString()),previous=await readFile(location).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
      if(previous?data.revision!==hash(previous):data.revision!==null)throw error('El archivo cambió. Recarga antes de guardar.',409);
      if(sources.includes(file)&&req.method==='DELETE')throw error('Los catálogos de código se pueden editar.');
      if(req.method==='DELETE'){if(!previous)throw error('Archivo inexistente.',404);await backup(file,previous);await import('node:fs/promises').then(fs=>fs.unlink(location));json(200,{ok:true});return;}
      let bytes;
      if(editable.test(file)){
        if(typeof data.text!=='string')throw error('Contenido inválido.');
        if(file.endsWith('.json'))JSON.parse(data.text);
        bytes=Buffer.from(data.text);
      }else{if(!media.test(file)||typeof data.base64!=='string')throw error('Formato no admitido.');bytes=Buffer.from(data.base64,'base64');}
      if(file.endsWith('.mjs')){
        const {spawnSync}=await import('node:child_process');const checked=spawnSync(process.execPath,['--input-type=module','--check'],{input:bytes,encoding:'utf8',windowsHide:true});
        if(checked.status!==0)throw error('Sintaxis JavaScript inválida. '+checked.stderr);
      }
      if(previous)await backup(file,previous);
      await mkdir(path.dirname(location),{recursive:true});const temp=location+'.'+randomUUID()+'.tmp';await writeFile(temp,bytes);await rename(temp,location);
      json(200,{ok:true,revision:hash(bytes)});return;
    }
    if(req.method!=='GET')throw error('Método no admitido.',405);
    const pages={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/avatar-lab':'avatar-lab.html','/avatar-lab.js':'avatar-lab.js','/avatar-lab.css':'avatar-lab.css'};
    if(url.pathname!=='/preview'&&!Object.hasOwn(pages,url.pathname))throw error('No encontrado.',404);
    const location=url.pathname==='/preview'?await target(file):path.join(root,'asset_manager',pages[url.pathname]);
    if(url.pathname==='/preview'&&!media.test(file))throw error('Vista previa no disponible.');
    const bytes=await readFile(location);res.writeHead(200,{'Content-Type':types[path.extname(location)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);
  }catch(e){json(e.code==='ENOENT'?404:e.status||400,{error:e.message});}
});
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))server.listen(port,'127.0.0.1',()=>console.log(`Asset Manager ${origin}`));
