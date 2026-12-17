import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {mkdir,readFile,realpath} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {MediaLibrary,AUDIO_EXTENSIONS} from '../server/media.mjs';
import {loreFile,readLore} from '../server/lore.mjs';
import {CAMPAIGN_CHAPTERS,CAMPAIGN_SEASONS} from '../js/campaign.mjs';
import {CAMPAIGN_WORLDS,INITIAL_D_REGIONS,WORLD_DESTINATIONS} from '../js/campaign-worlds.mjs';
import {campaignEvents,CAMPAIGN_CHESTS} from '../js/campaign-events.mjs';
import {GUIDE_DEFAULTS,LORE_FONTS,loreStoryKey} from '../js/lore-data.mjs';

const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const media=new MediaLibrary(root);
const legacy=JSON.parse(await readFile(new URL('../assets/campaign-media.json',import.meta.url),'utf8'));
const stages=CAMPAIGN_SEASONS.flatMap(season=>campaignEvents(season.id));
const defaultConfig={guides:{},maps:{},stories:{}};
const forms=['es','en'],phases=['start','end'];
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp',
  '.gif':'image/gif','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac',
  '.flac':'audio/flac','.opus':'audio/ogg','.webm':'audio/webm',
  '.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf'};
const pictures=new Set(['.png','.jpg','.jpeg','.webp','.gif']);
const fonts=new Set(['.woff2','.ttf','.otf']);
const text=(value,size)=>typeof value==='string'&&value.length<=size;
const position=(value,min=0,max=100)=>typeof value==='number'&&value>=min&&value<=max;
const check=(condition,message)=>{if(!condition)throw Object.assign(Error(message),{status:400});};
const response=(res,code,data)=>res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const mapKeys=new Map([...CAMPAIGN_WORLDS.map(world=>['world:'+world.id,new Set(world.chapters)]),
  ...CAMPAIGN_CHAPTERS.map(chapter=>['region:'+chapter.id,new Set([
    ...stages.filter(stage=>stage.chapter===chapter.id).map(stage=>stage.baseId||stage.id),
    ...CAMPAIGN_CHESTS.filter(chest=>chest.chapter===chapter.id).map(chest=>chest.id)
  ])])]);
const storyKeys=new Set(stages.flatMap(stage=>forms.flatMap(locale=>phases.map(phase=>loreStoryKey(stage,locale,phase)))));

async function requestBody(req,limit){
  let size=0;
  const buffers=[];
  for await(const chunk of req){
    size+=chunk.length;
    if(size>limit)throw Object.assign(Error('El archivo supera el tamaño permitido.'),{status:413});
    buffers.push(chunk);
  }
  return Buffer.concat(buffers);
}
const fromRoot=value=>path.resolve(root,'.'+decodeURIComponent(value));
function assetUrl(value,extensions){
  if(!text(value,800)||!/^\/(assets|campaign_files|songs)\//.test(value))return false;
  const full=fromRoot(value);
  return full.startsWith(root+path.sep)&&extensions.has(path.extname(full).toLowerCase());
}
function validate(data){
  check(data&&['guides','maps','stories'].every(key=>data[key]&&typeof data[key]==='object'&&!Array.isArray(data[key])),'Datos inválidos.');
  for(const [section,guide] of Object.entries(data.guides)){
    check(Object.hasOwn(GUIDE_DEFAULTS,section)&&assetUrl(guide?.image,pictures)&&forms.every(lang=>text(guide[lang],1500)&&guide[lang].trim()),'Completa la imagen y los textos de la guía.');
  }
  for(const [key,map] of Object.entries(data.maps)){
    check(mapKeys.has(key)&&map&&(!map.background||assetUrl(map.background,pictures))&&map.positions&&typeof map.positions==='object','Mapa inválido.');
    for(const [id,point] of Object.entries(map.positions))check(mapKeys.get(key).has(id)&&Array.isArray(point)&&point.length===2&&point.every(value=>position(value)),'La posición del nodo queda fuera del mapa.');
  }
  for(const [key,story] of Object.entries(data.stories)){
    check(storyKeys.has(key)&&Array.isArray(story?.pages)&&story.pages.length>0&&story.pages.length<=100&&(!story.music||assetUrl(story.music,AUDIO_EXTENSIONS)),'La historia requiere páginas válidas.');
    for(const page of story.pages){
      check(assetUrl(page?.image,pictures)&&(!page.sound||assetUrl(page.sound,AUDIO_EXTENSIONS))&&Array.isArray(page.labels)&&page.labels.length<=60,'Cada página requiere una imagen.');
      for(const label of page.labels)check(text(label?.text,3000)&&position(label.x)&&position(label.y)&&position(label.width,5,100)&&
        position(label.size,1,15)&&Object.hasOwn(LORE_FONTS,label.font)&&/^#[\da-f]{6}$/i.test(label.color)&&
        (!label.background||/^#[\da-f]{6}$/i.test(label.background))&&(!label.fontAsset||assetUrl(label.fontAsset,fonts))&&
        ['left','center','right'].includes(label.align),'Etiqueta inválida.');
    }
  }
  return {guides:data.guides,maps:data.maps,stories:data.stories};
}
async function bootstrap(){
  const config={...defaultConfig,...await readLore()};
  const worldMedia=await media.worldCovers(CAMPAIGN_WORLDS);
  const chapters=await Promise.all(CAMPAIGN_CHAPTERS.map(async chapter=>{
    const detail=await media.chapterMedia(chapter);
    return {id:chapter.id,name:chapter.name,background:detail.eventMap};
  }));
  return {config,revision:hash(config),worldMedia,chapters,worlds:CAMPAIGN_WORLDS,groups:INITIAL_D_REGIONS,
    destinations:WORLD_DESTINATIONS,chests:CAMPAIGN_CHESTS,stages:stages.map(({id,baseId,chapter,name,season,kind})=>({id,baseId:baseId||id,chapter,name,season,kind}))};
}

async function originalStory(stage,locale,phase){
  const chapter=CAMPAIGN_CHAPTERS.find(chapter=>chapter.id===stage.chapter);
  const fallback=legacy.stages[stage.baseId||stage.id]||{
    portrait:chapter.referenceCover?'/'+chapter.referenceCover.split('/').map(encodeURIComponent).join('/'):
      Object.values(legacy.stages)[0].portrait
  };
  const entry=await media.stageMedia({...stage,season:stage.season==='dry'?undefined:stage.season},fallback,locale);
  const key=phase==='start'?'Start':'End';
  const script=entry['dialogue'+key]||[];
  const sound=entry['storySounds'+key];
  const pages=entry['story'+key].map((image,index)=>({image,sound:sound[index]?.url||'',labels:[]}));
  if(!pages.length&&entry.portrait)for(const [index,line] of script.entries())pages.push({image:entry.portrait,sound:sound[index]?.url||'',
    labels:[{text:line,x:7,y:72,width:86,size:3,font:'sans',color:'#ffffff',background:'#111a27',align:'left'}]});
  const music=entry['narrative'+key];
  return {pages,music:music?.url||'',musicName:music?.name||''};
}

let origin;
const server=http.createServer(async(req,res)=>{
  try{
    if(!origin||req.headers.host!==new URL(origin).host)return response(res,403,{error:'Usa la dirección local de EditorLore.'});
    const url=new URL(req.url,origin);
    if(req.method!=='GET'&&(req.headers.origin!==origin||req.headers['x-editor-lore']!=='1'))return response(res,403,{error:'Petición fuera del editor.'});
    if(url.pathname==='/api/bootstrap'&&req.method==='GET')return response(res,200,await bootstrap());
    if(url.pathname==='/api/story'&&req.method==='GET'){
      const stage=stages.find(stage=>stage.id===url.searchParams.get('id'));
      const locale=url.searchParams.get('locale'),phase=url.searchParams.get('phase');
      check(stage&&forms.includes(locale)&&phases.includes(phase),'Evento inválido.');
      return response(res,200,await originalStory(stage,locale,phase));
    }
    if(url.pathname==='/api/config'&&req.method==='PUT'){
      const {revision,config}=JSON.parse(await requestBody(req,2_000_000));
      const current={...defaultConfig,...JSON.parse(readFileSync(loreFile,'utf8'))};
      if(revision!==hash(current))return response(res,409,{error:'El archivo cambió. Recarga el editor antes de volver a guardar.'});
      const next=validate(config),temporary=new URL('config-'+randomUUID()+'.tmp',loreFile);
      writeFileSync(temporary,JSON.stringify(next,null,2)+'\n');
      renameSync(temporary,loreFile);
      return response(res,200,{revision:hash(next)});
    }
    if(url.pathname==='/api/media'&&req.method==='POST'){
      const ext=path.extname(url.searchParams.get('name')||'').toLowerCase();
      check(pictures.has(ext)||AUDIO_EXTENSIONS.has(ext)||fonts.has(ext),'Usa una imagen, un audio o una fuente compatible.');
      const bytes=await requestBody(req,35_000_000);
      check(bytes.length>0,'El archivo está vacío.');
      const directory=new URL('../assets/lore/media/',import.meta.url);
      await mkdir(directory,{recursive:true});
      const name=createHash('sha256').update(bytes).digest('hex')+ext;
      writeFileSync(new URL(name,directory),bytes);
      return response(res,200,{url:'/assets/lore/media/'+name});
    }
    if(req.method!=='GET')return response(res,405,{error:'Método inválido.'});
    const pathname=url.pathname==='/'?'/EditorLore/index.html':url.pathname;
    if(!/^\/(EditorLore|js|assets|campaign_files|songs)\//.test(pathname)&&pathname!=='/style.css')return response(res,404,{error:'Archivo no disponible.'});
    const file=await realpath(fromRoot(pathname));
    const type=types[path.extname(file).toLowerCase()];
    if(!file.startsWith(root+path.sep)||!type)return response(res,404,{error:'Archivo no disponible.'});
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(await readFile(file));
  }catch(error){
    if(!res.headersSent)response(res,error.status||(error.code==='ENOENT'?404:500),{error:error.message});
    else res.end();
  }
});
server.listen(Number(process.env.EDITOR_LORE_PORT)||0,'127.0.0.1',()=>{
  origin='http://127.0.0.1:'+server.address().port;
  console.log('EditorLore '+origin);
  if(process.platform==='win32'&&!process.env.EDITOR_LORE_NO_BROWSER){
    execFile('rundll32.exe',['url.dll,FileProtocolHandler',origin],{windowsHide:true});
  }
});
