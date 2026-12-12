import {studioOptions,studioPieceUrl,studioSkinColor} from './studio-avatar.mjs';
import {language,t} from './i18n.js';
const create=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const categories={hair:'Cabello',outfit:'Ropa',expression:'Expresión',accessory:'Accesorios'};
export class AvatarEditor {
 constructor(account){
  this.account=account;this.slot='hair';this.root=create('section','avatar-studio');this.root.setAttribute('aria-label','Personalizar avatar');
  document.getElementById('avatar-options').append(this.root);
 }
 choose(key,id){const a=this.account;a.draft[key]=id;a.preview();this.root.querySelector(`[data-choice="${key}:${id}"]`)?.focus({preventScroll:true});}
 render(){
  const a=this.account,draft=a.draft,options=studioOptions(draft.base,language(),a.user?.cosmetics);
  const signature=JSON.stringify([draft,a.user?.cosmetics,this.slot,language()]);if(signature===this.signature)return;this.signature=signature;
  this.root.replaceChildren();
  const header=create('div','avatar-studio-header');header.append(create('h3','','PERSONALIZAR AVATAR'));
  this.root.append(header);
  const bases=create('div','avatar-base-switch');
  for(const [id,title]of [['female','MUJER'],['male','HOMBRE']]){const button=create('button','',title);button.type='button';button.dataset.base=id;button.setAttribute('aria-pressed',String(draft.base===id));button.onclick=()=>{a.changeBase(id);a.preview();this.root.querySelector(`[data-base="${id}"]`)?.focus({preventScroll:true});};bases.append(button);}this.root.append(bases);
  {
   this.root.append(create('p','avatar-section-label',t('TONO DE PIEL')));
   const tones=create('div','avatar-studio-tones');tones.setAttribute('role','group');tones.setAttribute('aria-label',t('Tono de piel'));
   for(const [id,title] of options.skin){
    const button=this.choice('skin',id,title,'');
    const sample=create('span','avatar-skin-sample');
    sample.style.backgroundColor=studioSkinColor(id);
    button.prepend(sample);tones.append(button);
   }
   this.root.append(tones);
  }
  const tabs=create('div','avatar-category-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Partes del avatar');
  for(const [id,title]of Object.entries(categories)){const button=create('button','',t(title));button.type='button';button.id='avatar-tab-'+id;button.setAttribute('role','tab');button.setAttribute('aria-selected',String(this.slot===id));button.setAttribute('aria-controls','avatar-piece-grid');button.onclick=()=>{this.slot=id;this.render();this.root.querySelector('#avatar-tab-'+id)?.focus({preventScroll:true});};button.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const buttons=[...tabs.children],index=buttons.indexOf(button);buttons[(index+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].click();};tabs.append(button);}this.root.append(tabs);
  const slot=this.slot,grid=create('div','avatar-piece-grid avatar-pieces-studio avatar-pieces-'+slot);
  grid.id='avatar-piece-grid';grid.setAttribute('role','tabpanel');grid.setAttribute('aria-labelledby','avatar-tab-'+slot);
  const gridKey=draft.base+':'+slot,scroll=this.gridKey===gridKey?this.gridScroll:0;
  this.gridKey=gridKey;this.gridScroll=scroll;
  grid.onscroll=()=>{if(grid.isConnected)this.gridScroll=grid.scrollTop;};
  for(const [id,title]of options[slot]){
   const button=this.choice(slot,id,title,'avatar-piece');
   const url=studioPieceUrl(draft.base,slot,id);
   const frame=create('div','avatar-piece-art');
   if(url){const image=create('img');image.src=url;image.alt='';image.loading='lazy';image.decoding='async';frame.append(image);}
   button.prepend(frame);grid.append(button);
  }
  this.root.append(grid);
  grid.scrollTop=scroll;
 }
 choice(slot,id,title,className){const button=create('button',className);button.type='button';button.dataset.choice=slot+':'+id;button.setAttribute('aria-pressed',String(this.account.draft[slot]===id));button.setAttribute('aria-label',title);button.append(create('span','',title));button.onclick=()=>this.choose(slot,id);return button;}
}
