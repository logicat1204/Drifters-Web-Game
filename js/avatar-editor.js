import {ANIME_RIG,ANIME_POSES,animeAvatar,avatarOptions,cosmeticId,defaultAvatar,COSMETICS,renderableAvatar} from './avatar.mjs';
const create=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const categories={hair:'Cabello',eyes:'Ojos',mouth:'Labios',outfit:'Superior',bottom:'Inferior',makeup:'Maquillaje',accessory:'Accesorios'};
const colors={hair:'hairColor',outfit:'outfitColor',bottom:'bottomColor'};
export class AvatarEditor {
 constructor(account){
  this.account=account;this.slot='hair';this.root=create('section','avatar-studio');this.root.setAttribute('aria-label','Personalizar avatar');
  document.getElementById('avatar-options').append(this.root);
 }
 choose(key,id){const a=this.account;a.draft[key]=id;a.refreshAvatarOptions();a.preview();this.root.querySelector(`[data-choice="${key}:${id}"]`)?.focus({preventScroll:true});}
 render(){
  const a=this.account,draft=a.draft,modern=draft.rig===ANIME_RIG,options=avatarOptions(draft.base,draft.rig);
  const signature=JSON.stringify([draft,a.user?.cosmetics,this.slot]);if(signature===this.signature)return;this.signature=signature;
  this.root.replaceChildren();
  const header=create('div','avatar-studio-header');header.append(create('h3','','PERSONALIZAR AVATAR'));
  const format=create('select');format.setAttribute('aria-label','Estilo de avatar');format.append(new Option('Anime','anime-v4'),new Option('Clásico · inventario anterior','portrait-v2'));format.value=modern?ANIME_RIG:'portrait-v2';
  format.onchange=()=>{this.formatDrafts??={};this.formatDrafts[(draft.rig||'portrait-v2')+draft.base]={...draft};a.draft=this.formatDrafts[format.value+draft.base]||(format.value===ANIME_RIG?animeAvatar(draft):renderableAvatar({...draft,rig:'portrait-v2'}));if(this.slot==='bottom'&&format.value!==ANIME_RIG)this.slot='outfit';a.refreshAvatarOptions();a.preview();};header.append(format);this.root.append(header);
  const bases=create('div','avatar-base-switch');
  for(const [id,title]of [['female','MUJER'],['male','HOMBRE']]){const button=create('button','',title);button.type='button';button.setAttribute('aria-pressed',String(draft.base===id));button.onclick=()=>{a.changeBase(id);a.preview();};bases.append(button);}this.root.append(bases);
  if(modern){
   this.root.append(create('p','avatar-section-label','POSE'));
   const poses=create('div','avatar-pose-grid');
   for(const [id,title]of ANIME_POSES){const button=this.choice('pose',id,title,'avatar-pose');const image=create('img');image.src=a.portraitPreview({...draft,pose:id},true);image.alt='';image.loading='lazy';button.prepend(image);poses.append(button);}this.root.append(poses);
  }
  const tabs=create('div','avatar-category-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Partes del avatar');
  for(const [id,title]of Object.entries(categories)){if(!modern&&id==='bottom')continue;const button=create('button','',title);button.type='button';button.id='avatar-tab-'+id;button.setAttribute('role','tab');button.setAttribute('aria-selected',String(this.slot===id));button.setAttribute('aria-controls','avatar-piece-grid');button.onclick=()=>{this.slot=id;this.render();this.root.querySelector('#avatar-tab-'+id)?.focus({preventScroll:true});};button.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const buttons=[...tabs.children],index=buttons.indexOf(button);buttons[(index+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length].click();};tabs.append(button);}this.root.append(tabs);
  const slot=this.slot;if(!options[slot]){this.slot='hair';this.signature=null;return this.render();}
  const grid=create('div','avatar-piece-grid avatar-pieces-'+slot);grid.id='avatar-piece-grid';grid.setAttribute('role','tabpanel');grid.setAttribute('aria-labelledby','avatar-tab-'+slot);
  const full=modern&&['racer','dress'].includes(draft.outfit)||COSMETICS.some(i=>i.pack&&i.key===draft.outfit&&i.bases.includes(draft.base)&&i.occupiesBottom);
  if(slot==='bottom'&&full){const note=create('p','avatar-piece-note','El conjunto completo ocupa ambas prendas. Tu selección inferior se conserva para cuando vuelvas a usar una prenda superior.');grid.append(note);}
  for(const [id,title]of options[slot]){
   const item=COSMETICS.find(i=>i.id===cosmeticId(draft.base,slot,id));
   const owned=(a.user?.cosmetics||[]).includes(item?.id);
   if(!owned)continue;
   const button=this.choice(slot,id,title,'avatar-piece');button.disabled=slot==='bottom'&&full;
   const image=create('img');image.src=a.portraitPreview({...draft,[slot]:id},true);image.alt='';image.loading='lazy';image.decoding='async';const frame=create('div','avatar-piece-art');frame.append(image);button.prepend(frame);grid.append(button);
  }
  if(!grid.children.length)grid.append(create('p','avatar-piece-note','Aún no tienes piezas en esta categoría.'));
  this.root.append(grid);
  const color=colors[slot];if(color){this.root.append(create('p','avatar-section-label',slot==='hair'?'COLOR DEL CABELLO':'COLOR DE LA PRENDA'));this.root.append(this.swatches(color,options[color]));}
  this.root.append(create('p','avatar-section-label','TONO DE PIEL'),this.swatches('skin',options.skin));
 }
 choice(slot,id,title,className){const button=create('button',className);button.type='button';button.dataset.choice=slot+':'+id;button.setAttribute('aria-pressed',String(this.account.draft[slot]===id));button.setAttribute('aria-label',title);button.append(create('span','',title));button.onclick=()=>this.choose(slot,id);return button;}
 swatches(key,options){const row=create('div','avatar-swatches');row.setAttribute('aria-label',key==='skin'?'Tono de piel':'Color');for(const [id,title]of options){const button=this.choice(key,id,title,'avatar-swatch');button.title=title;button.style.setProperty('--swatch',id);row.append(button);}return row;}
}
