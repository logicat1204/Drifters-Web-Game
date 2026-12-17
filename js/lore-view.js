import {GUIDE_DEFAULTS,LORE_FONTS} from './lore-data.mjs';
import {language} from './i18n.js';

const installedFonts=new Map();
const seenGuides=new Set();
const guideSeen=key=>{
  try{return seenGuides.has(key)||localStorage.getItem(key);}
  catch{return seenGuides.has(key);}
};
function loreFont(label){
  const fallback=LORE_FONTS[label.font]||LORE_FONTS.sans;
  if(!label.fontAsset)return fallback;
  if(!installedFonts.has(label.fontAsset)){
    const name='EditorLoreFont'+installedFonts.size;
    const font=new FontFace(name,'url('+JSON.stringify(label.fontAsset)+')');
    installedFonts.set(label.fontAsset,name);
    document.fonts.add(font);
    void font.load().catch(()=>{});
  }
  return installedFonts.get(label.fontAsset)+', '+fallback;
}

export function paintLorePage(container,page,{player='Piloto',selectLabel}={}){
  const image=document.createElement('img');
  image.alt='';
  image.draggable=false;
  const layer=document.createElement('div');
  layer.className='lore-letters';
  for(const [index,label] of (page.labels||[]).entries()){
    const text=document.createElement(selectLabel?'button':'div');
    text.className='lore-letter';
    text.textContent=label.text.replaceAll('{player}',player);
    Object.assign(text.style,{left:label.x+'%',top:label.y+'%',width:label.width+'%',
      fontFamily:loreFont(label),color:label.color,backgroundColor:label.background||'transparent',
      fontSize:label.size+'cqw',textAlign:label.align||'left'});
    if(selectLabel)text.onpointerdown=event=>selectLabel(event,index,layer,text);
    layer.append(text);
  }
  container.replaceChildren(image,layer);
  const resize=()=>{
    if(!image.naturalWidth)return;
    const w=container.clientWidth,h=container.clientHeight;
    const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);
    layer.style.width=image.naturalWidth*scale+'px';
    layer.style.height=image.naturalHeight*scale+'px';
  };
  container.loreObserver?.disconnect();
  container.loreObserver=new ResizeObserver(resize);
  container.loreObserver.observe(container);
  image.onload=resize;
  image.src=page.image;
  return image;
}

export function setGuide(dialog,section,config={},locale=language()){
  const guide={...GUIDE_DEFAULTS[section],...config};
  dialog.querySelector('img').src=guide.image;
  dialog.querySelector('.lore-guide-text').textContent=guide[locale]||guide.es;
  dialog.querySelector('.lore-guide-accept').textContent=locale==='en'?'Accept':'Aceptar';
  dialog.querySelector('.lore-guide-close').setAttribute('aria-label',locale==='en'?'Close':'Cerrar');
}

export async function showFirstGuide(section,account,isCurrent){
  if(!Object.hasOwn(GUIDE_DEFAULTS,section)||!account?.user?.onboarded)return;
  const dialog=document.getElementById('lore-guide');
  const userId=account.user.id,key='rdream-guide:'+userId+':'+section;
  if(guideSeen(key)||dialog.open)return;
  let config={};
  try{
    const response=await fetch('/assets/lore/config.json',{cache:'no-store'});
    if(response.ok)config=(await response.json()).guides?.[section]||{};
  }catch{}
  if(!isCurrent()||account.user?.id!==userId||dialog.open||guideSeen(key))return;
  if(document.querySelector('dialog[open]')||document.getElementById('app').inert)return;
  setGuide(dialog,section,config);
  const button=dialog.querySelector('.lore-guide-accept');
  dialog.onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing&&!event.altKey){
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    }
  };
  dialog.addEventListener('close',()=>{
    seenGuides.add(key);
    try{localStorage.setItem(key,'1');}catch{}
  },{once:true});
  dialog.showModal();
  button.focus();
}
