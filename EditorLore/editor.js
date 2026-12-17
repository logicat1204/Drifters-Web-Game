import {GUIDE_DEFAULTS,LORE_FONTS,defaultWorldPosition,loreStoryKey} from '/js/lore-data.mjs';
import {paintLorePage,setGuide} from '/js/lore-view.js';
import {decorateCampaignMap} from '/js/campaign-map.js';
import {campaignRegionCoordinates,renderRegionPaths,campaignNodeIcon} from '/js/campaign-region-map.js';
import {StoryPageAudio} from '/js/story-audio.mjs';

const $=id=>document.getElementById(id);
const el=(tag,content,cls)=>{
  const node=document.createElement(tag);
  if(content!==undefined)node.textContent=content;
  if(cls)node.className=cls;
  return node;
};
const guideNames={garage:'Garaje',shop:'Tienda',campaign:'Campaña'};
const fontNames={sans:'Arial',display:'Impact',serif:'Georgia',mono:'Consolas',rounded:'Trebuchet',classic:'Times New Roman'};
const images='image/png,image/jpeg,image/webp,image/gif';
const audio='.mp3,.wav,.m4a,.ogg,.aac,.flac,.opus,.webm';
const pageAudio=new StoryPageAudio(),musicAudio=new Audio();
pageAudio.setVolume(.65);
musicAudio.loop=true;
musicAudio.volume=.4;
let project,tab='guides',dirty=false,saving=false,changeCount=0,guide='garage',guideLocale='es';
let mapMode='world',worldId='initial-d',regionIndex=0,mapChapter='akina',selectedNode=null;
let season='dry',storyChapter='akina',storyStage='',locale='es',phase='start',pageIndex=0,selectedLabel=0;
let preview,previewIndex=0,previewToken=0;
const drafts=new Map();
const defaults=()=>({image:'',sound:'',labels:[]});
const newLabel=()=>({text:'Texto',x:12,y:72,width:76,size:3,font:'sans',color:'#ffffff',background:'#111a27',align:'left'});

async function api(url,options={}){
  const response=await fetch(url,options);
  const body=await response.json();
  if(!response.ok)throw Error(body.error||'No se pudo completar la acción.');
  return body;
}
function status(message,error=false){
  $('editor-status').textContent=message;
  $('editor-status').dataset.error=error;
}
function markDirty(){
  dirty=true;
  changeCount++;
  $('save').disabled=saving;
  status('Cambios sin guardar');
}
function button(text,action,cls,disabled=false){
  const control=el('button',text,cls);
  control.type='button';
  control.disabled=disabled;
  control.onclick=action;
  return control;
}
function control(text,input){
  const label=el('label',text);
  label.append(input);
  return label;
}
function select(text,options,value,change){
  const input=el('select');
  input.setAttribute('aria-label',text);
  for(const [key,name] of options){const option=el('option',name);option.value=key;input.append(option);}
  input.value=value;
  input.onchange=()=>change(input.value);
  return control(text,input);
}
function file(text,accept,change){
  const label=el('label',undefined,'editor-file'),caption=el('span',text),input=el('input');
  input.type='file';input.accept=accept;input.setAttribute('aria-label',text);
  input.onchange=async()=>{
    const asset=input.files[0];
    if(!asset)return;
    input.disabled=true;
    try{
      const result=await api('/api/media?name='+encodeURIComponent(asset.name),{method:'POST',headers:{'X-Editor-Lore':'1'},body:asset});
      change(result.url,asset.name);
    }catch(error){status(error.message,true);}
    finally{input.disabled=false;input.value='';}
  };
  label.append(caption,input);
  return label;
}
function layout(side,main){
  const grid=el('div',undefined,'editor-layout');
  const left=el('aside',undefined,'editor-side'),right=el('section',undefined,'editor-main');
  left.append(...side);right.append(...main);grid.append(left,right);
  $('workspace').replaceChildren(grid);
}
function actions(...buttons){const row=el('div',undefined,'editor-actions');row.append(...buttons);return row;}
const languageChoices=[['es','Español'],['en','English']];
const chapterChoices=()=>project.chapters.map(chapter=>[chapter.id,chapter.name]);
const image=node=>{const art=el('img',undefined,'editor-art');art.src=node;art.alt='';return art;};

function showGuides(){
  const section=guide,draft=project.config.guides[section]||{...GUIDE_DEFAULTS[section]};
  const change=(key,value)=>{
    draft[key]=value;project.config.guides[section]=draft;markDirty();
  };
  const fields=languageChoices.map(([key,name])=>{
    const field=el('textarea');field.maxLength=1500;field.value=draft[key];
    field.oninput=()=>change(key,field.value);
    return control('Texto · '+name,field);
  });
  layout([
    select('Guía',Object.entries(guideNames),guide,value=>{guide=value;render();}),
    file('Cambiar imagen',images,url=>{change('image',url);render();}),...fields,
    select('Idioma de la vista previa',languageChoices,guideLocale,value=>{guideLocale=value;}),
    actions(button('Simular guía',()=>{
      const dialog=$('guide-preview');
      setGuide(dialog,section,draft,guideLocale);
      dialog.showModal();
    },'primary'))
  ],[el('h2',guideNames[section]),image(draft.image)]);
}

const coords=(rect,event)=>[Math.max(4,Math.min(96,(event.clientX-rect.left)/rect.width*100)),Math.max(4,Math.min(96,(event.clientY-rect.top)/rect.height*100))];
function drag(event,node,surface,move,end){
  if(event.button!==0)return;
  event.preventDefault();
  node.setPointerCapture(event.pointerId);
  const rect=surface.getBoundingClientRect();
  const update=event=>move(coords(rect,event));
  node.addEventListener('pointermove',update);
  const finish=()=>{
    node.removeEventListener('pointermove',update);
    node.removeEventListener('pointercancel',finish);
    node.removeEventListener('pointerup',finish);
    end();
  };
  node.addEventListener('pointercancel',finish);
  node.addEventListener('pointerup',finish);
}
function showMaps(){
  const world=project.worlds.find(world=>world.id===worldId);
  const chapter=project.chapters.find(chapter=>chapter.id===mapChapter);
  const isWorld=mapMode==='world',key=isWorld?'world:'+worldId:'region:'+mapChapter;
  const draft=project.config.maps[key]||{positions:{}};
  const save=()=>{project.config.maps[key]=draft;markDirty();};
  const group=worldId==='initial-d'?project.groups[regionIndex].ids:world.chapters;
  const destinations=group.map(id=>({...project.chapters.find(chapter=>chapter.id===id),map:project.destinations[id]}));
  const events=project.stages.filter(stage=>stage.chapter===mapChapter&&stage.season==='dry');
  const chest=project.chests.find(chest=>chest.chapter===mapChapter);
  const surface=el('div');
  surface.id=isWorld?'campaign-map-destinations':'campaign-stages';
  const readout=el('p','Arrastra un nodo o usa las flechas con el nodo seleccionado.','editor-help');
  readout.id='editor-coordinate';
  const initial=isWorld?new Map(destinations.map((item,index)=>[item.id,defaultWorldPosition(item,index,destinations.length)])):
    campaignRegionCoordinates(chapter,events,chest);
  const items=isWorld?destinations:[...events,...(chest?[chest]:[])];
  for(const item of items){
    const itemKey=item.baseId||item.id;
    const marker=button((item.short||item.name),()=>{},'editor-marker');
    if(!isWorld)marker.prepend(campaignNodeIcon(item.kind));
    if(isWorld)marker.dataset.chapter=item.id;
    else marker.dataset.stage=item.id;
    marker.dataset.selected=String(itemKey===selectedNode);
    const locate=()=>draft.positions[itemKey]||initial.get(item.id);
    const selectMarker=()=>{
      selectedNode=itemKey;
      for(const other of surface.querySelectorAll('.editor-marker'))other.dataset.selected=String(other===marker);
      readout.textContent=item.name+' · '+locate().map(value=>value.toFixed(1)).join(' / ');
    };
    const move=point=>{
      draft.positions[itemKey]=point.map(value=>Math.round(value*10)/10);
      marker.style.left=point[0]+'%';marker.style.top=point[1]+'%';save();selectMarker();
    };
    marker.onfocus=selectMarker;
    marker.onpointerdown=event=>{selectMarker();drag(event,marker,surface,move,render);};
    marker.onkeydown=event=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if(!delta)return;
      event.preventDefault();event.stopPropagation();
      move(locate().map((value,index)=>Math.max(4,Math.min(96,value+delta[index]))));
    };
    surface.append(marker);
  }
  if(isWorld)decorateCampaignMap(surface,selectedNode,destinations,draft.background||project.worldMedia[worldId]?.map,draft.positions);
  else renderRegionPaths(surface,{...chapter,media:{eventMap:chapter.background}},events,chest,draft);
  const side=[select('Tipo de mapa',[['world','Destinos del mundo'],['region','Eventos de una región']],mapMode,value=>{mapMode=value;selectedNode=null;render();})];
  if(isWorld){
    side.push(select('Mundo',project.worlds.map(world=>[world.id,world.name]),worldId,value=>{worldId=value;selectedNode=null;render();}));
    if(worldId==='initial-d')side.push(select('Zona',project.groups.map((group,index)=>[String(index),group.name]),String(regionIndex),value=>{regionIndex=Number(value);selectedNode=null;render();}));
  }else side.push(select('Región',chapterChoices(),mapChapter,value=>{mapChapter=value;selectedNode=null;render();}));
  side.push(file('Cambiar fondo',images,url=>{draft.background=url;save();render();}),
    actions(button('Recuperar fondo original',()=>{delete draft.background;save();render();},'',!draft.background),
      button('Recuperar posiciones',()=>{draft.positions={};save();render();},'',!Object.keys(draft.positions).length)));
  layout(side,[el('h2',isWorld?world.name:chapter.name),surface,readout]);
}

function storySelection(){
  const available=project.stages.filter(stage=>stage.season===season&&stage.chapter===storyChapter);
  const stage=available.find(stage=>stage.id===storyStage)||available[0];
  return {available,stage,key:stage?loreStoryKey(stage,locale,phase):null};
}
async function showStories(){
  const {available,stage,key}=storySelection();
  const reset=()=>{pageIndex=0;selectedLabel=0;render();};
  const side=[
    select('Temporada',[['dry','Seco'],['rain','Lluvia'],['ngplus','NG+']],season,value=>{season=value;reset();}),
    select('Región',chapterChoices(),storyChapter,value=>{storyChapter=value;storyStage='';reset();}),
    select('Evento',available.map(stage=>[stage.id,stage.name]),stage?.id||'',value=>{storyStage=value;reset();}),
    select('Historia',[['start','Antes del evento'],['end','Después del evento']],phase,value=>{phase=value;reset();}),
    select('Idioma',languageChoices,locale,value=>{locale=value;reset();})
  ];
  if(!stage){layout(side,[el('p','Esta región no tiene eventos en la temporada elegida.')]);return;}
  const title=stage.name;
  if(!drafts.has(key)){
    layout(side,[el('p','Cargando recursos del juego…')]);
    try{
      const data=project.config.stories[key]||await api('/api/story?'+new URLSearchParams({id:stage.id,locale,phase}));
      drafts.set(key,data);
      if(tab==='stories'&&storySelection().key===key)render();
    }catch(error){status(error.message,true);}
    return;
  }
  const draft=drafts.get(key);
  const commit=()=>{
    if(draft.pages.length)project.config.stories[key]=draft;
    else delete project.config.stories[key];
    markDirty();
  };
  const page=draft.pages[pageIndex];
  const setPage=index=>{if(tab==='stories'&&storySelection().key===key){pageIndex=index;selectedLabel=0;render();}};
  const list=el('div',undefined,'editor-list');
  draft.pages.forEach((page,index)=>{
    const item=button('Página '+(index+1),()=>setPage(index));
    item.setAttribute('aria-pressed',String(pageIndex===index));list.append(item);
  });
  const pageList=[
    el('h2','Páginas'),list,
    file('Añadir página con imagen',images,url=>{draft.pages.push({...defaults(),image:url});commit();setPage(draft.pages.length-1);}),
    file('Música de la historia',audio,(url,name)=>{draft.music=url;draft.musicName=name;commit();render();}),
    actions(button('Oír música',()=>playMusic(draft.music),'',!draft.music),
      button('Quitar música',()=>{draft.music='';draft.musicName='';musicAudio.pause();commit();render();},'',!draft.music)),
    actions(button('Simular historia',()=>openPreview(draft,title,phase),'primary',!draft.pages.length),
      button('Recuperar historia del juego',async()=>{
        try{
          const original=await api('/api/story?'+new URLSearchParams({id:stage.id,locale,phase}));
          delete project.config.stories[key];drafts.set(key,original);markDirty();
          if(tab==='stories'&&storySelection().key===key)setPage(0);
        }catch(error){status(error.message,true);}
      },'',!project.config.stories[key]))
  ];
  if(draft.musicName)pageList.push(el('p',draft.musicName));
  if(!page){layout([...side,...pageList],[el('h2',title),el('p','Añade una imagen para crear la primera página.')]);return;}
  const shift=delta=>{
    [draft.pages[pageIndex],draft.pages[pageIndex+delta]]=[draft.pages[pageIndex+delta],draft.pages[pageIndex]];
    commit();setPage(pageIndex+delta);
  };
  const frame=el('div',undefined,'lore-frame editor-preview-viewport');
  const label=page.labels[selectedLabel];
  const fieldsPanel=el('div');
  const paint=()=>paintLorePage(frame,page,{selectLabel:(event,index,layer,node)=>{
    selectedLabel=index;
    listLabels();
    const item=page.labels[index];
    const rect=layer.getBoundingClientRect();
    const offsetX=(event.clientX-rect.left)/Math.max(1,rect.width)*100-item.x;
    const offsetY=(event.clientY-rect.top)/Math.max(1,rect.height)*100-item.y;
    drag(event,node,layer,([x,y])=>{
      item.x=Math.round(Math.max(0,Math.min(100-item.width,x-offsetX))*10)/10;
      item.y=Math.round(Math.max(0,Math.min(96,y-offsetY))*10)/10;
      node.style.left=item.x+'%';node.style.top=item.y+'%';
      commit();
    },()=>listLabels());
  }});
  const listLabels=()=>{
    const labels=el('div',undefined,'editor-list');
    page.labels.forEach((label,index)=>{
      const item=button(label.text.slice(0,40)||'Etiqueta '+(index+1),()=>{selectedLabel=index;listLabels();});
      item.setAttribute('aria-pressed',String(selectedLabel===index));labels.append(item);
    });
    fieldsPanel.replaceChildren(labels);
    const item=page.labels[selectedLabel];
    if(!item)return;
    const set=(key,value)=>{item[key]=value;commit();paint();};
    const textarea=el('textarea');textarea.maxLength=3000;textarea.value=item.text;textarea.oninput=()=>set('text',textarea.value);
    const range=(name,key,min,max,step)=>{
      const input=el('input');Object.assign(input,{type:'number',min,max,step,value:item[key]});
      input.onchange=()=>{const value=Math.max(min,Math.min(max,Number(input.value)));input.value=value;set(key,value);};
      return control(name,input);
    };
    const picker=(name,key)=>{
      const input=el('input');input.type='color';input.value=item[key]||'#111a27';
      input.oninput=()=>set(key,input.value);return control(name,input);
    };
    fieldsPanel.append(control('Texto de la etiqueta',textarea),
      select('Fuente',Object.entries(fontNames),item.font,value=>{item.fontAsset='';set('font',value);listLabels();}),
      file('Importar fuente WOFF2, TTF u OTF','.woff2,.ttf,.otf',(url,name)=>{item.fontName=name;set('fontAsset',url);listLabels();}),
      ...(item.fontAsset?[el('p',item.fontName||'Fuente importada')]:[]),
      select('Alineación',[['left','Izquierda'],['center','Centro'],['right','Derecha']],item.align,value=>set('align',value)),
      range('Tamaño de texto', 'size',1,15,.1),range('Ancho (%)','width',5,100,1),
      range('Posición X (%)','x',0,100,.1),range('Posición Y (%)','y',0,100,.1),
      picker('Color del texto','color'),picker('Fondo de la etiqueta','background'),
      actions(button('Fondo transparente',()=>set('background','')),
        button('Quitar etiqueta',()=>{page.labels.splice(selectedLabel,1);selectedLabel=Math.max(0,selectedLabel-1);commit();listLabels();paint();})));
  };
  const pageTools=actions(button('Subir página',()=>shift(-1),'',pageIndex===0),
    button('Bajar página',()=>shift(1),'',pageIndex===draft.pages.length-1),
    button('Quitar página',()=>{draft.pages.splice(pageIndex,1);commit();setPage(Math.max(0,pageIndex-1));}));
  layout([...side,...pageList],[el('h2',title+' · Página '+(pageIndex+1)),frame,pageTools,
    file('Cambiar imagen',images,url=>{page.image=url;commit();paint();}),
    file('Sonido de esta página',audio,url=>{page.sound=url;commit();render();}),
    actions(button('Oír sonido',()=>pageAudio.play({url:page.sound}),'',!page.sound),
      button('Quitar sonido',()=>{page.sound='';pageAudio.stop();commit();render();},'',!page.sound),
      button('Añadir etiqueta',()=>{page.labels.push(newLabel());selectedLabel=page.labels.length-1;commit();listLabels();paint();})),
    el('p','Arrastra el texto sobre la imagen. Puedes usar {player} para mostrar el nombre del piloto.','editor-help')]);
  const main=$('workspace').querySelector('.editor-main');
  const fieldBox=el('div',undefined,'editor-side');
  fieldBox.append(fieldsPanel);
  main.append(fieldBox);
  listLabels();paint();
}

function playMusic(url){
  musicAudio.pause();
  if(!url)return;
  musicAudio.src=url;
  musicAudio.play().catch(()=>{});
}
function openPreview(draft,title,phase){
  preview={draft,phase,focus:document.activeElement};previewIndex=0;
  for(const id of ['workspace','save'])$(id).inert=true;
  document.querySelector('.editor-tabs').inert=true;
  $('preview-title').textContent=title;
  $('preview-phase').textContent=phase==='start'?'CAMPAÑA / PRÓLOGO':'CAMPAÑA / DESENLACE';
  $('preview-music').textContent=draft.musicName||'';
  $('story-preview').classList.remove('hidden');
  $('preview-reader').classList.remove('zoomed');
  $('preview-zoom').textContent='AMPLIAR';
  playMusic(draft.music);drawPreview();
  $('preview-next').focus();
}
function drawPreview(){
  const {draft,phase}=preview,page=draft.pages[previewIndex],token=++previewToken;
  pageAudio.stop();
  const img=paintLorePage($('preview-frame'),page);
  img.addEventListener('load',()=>{if(preview&&token===previewToken&&page.sound)pageAudio.play({url:page.sound});});
  $('preview-page').textContent=(phase==='start'?'PRÓLOGO':'DESENLACE')+' / '+(previewIndex+1)+' DE '+draft.pages.length;
  $('preview-prev').disabled=previewIndex===0;
  $('preview-next').firstElementChild.textContent=previewIndex===draft.pages.length-1?(phase==='start'?'INICIAR DUELO':'VER RESULTADOS'):'CONTINUAR';
  $('preview-reader').scrollTop=0;
}
function closePreview(){
  $('story-preview').classList.add('hidden');
  $('preview-frame').loreObserver?.disconnect();
  musicAudio.pause();pageAudio.stop();
  for(const id of ['workspace','save'])$(id).inert=false;
  document.querySelector('.editor-tabs').inert=false;
  preview?.focus?.focus();
  preview=null;
}
$('preview-prev').onclick=()=>{if(previewIndex>0){previewIndex--;drawPreview();}};
$('preview-next').onclick=()=>{if(++previewIndex===preview.draft.pages.length)closePreview();else drawPreview();};
$('preview-close').onclick=closePreview;
$('preview-zoom').onclick=()=>{
  const zoom=$('preview-reader').classList.toggle('zoomed');
  $('preview-zoom').textContent=zoom?'AJUSTAR':'AMPLIAR';
};
window.addEventListener('keydown',event=>{
  if(!preview)return;
  if(event.key==='Escape')closePreview();
  if(event.key==='ArrowRight')$('preview-next').click();
  if(event.key==='ArrowLeft')$('preview-prev').click();
});

function render(){
  $('workspace').querySelector('.lore-frame')?.loreObserver?.disconnect();
  if(tab==='guides')showGuides();
  if(tab==='maps')showMaps();
  if(tab==='stories')void showStories();
}
for(const button of document.querySelectorAll('[data-tab]')){
  button.onclick=()=>{
    if(!project)return;
    tab=button.dataset.tab;pageAudio.stop();musicAudio.pause();
    for(const other of document.querySelectorAll('[data-tab]'))other.setAttribute('aria-pressed',String(other===button));
    render();
  };
}
$('save').onclick=async()=>{
  if(saving)return;
  saving=true;
  $('save').disabled=true;
  const savedChanges=changeCount;
  try{
    const {revision}=await api('/api/config',{method:'PUT',headers:{'Content-Type':'application/json','X-Editor-Lore':'1'},
      body:JSON.stringify({revision:project.revision,config:project.config})});
    project.revision=revision;
    dirty=savedChanges!==changeCount;
    status(dirty?'Hay cambios nuevos sin guardar.':'Guardado. Vuelve a abrir la campaña para cargar los cambios.');
  }catch(error){status(error.message,true);}
  finally{saving=false;$('save').disabled=!dirty;}
};
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
try{project=await api('/api/bootstrap');status('Proyecto cargado');render();}
catch(error){status(error.message,true);}
