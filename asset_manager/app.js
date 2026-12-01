const $=id=>document.getElementById(id);
const sections={
  cards:{name:'Cartas',icon:'▣',new:'Nueva carta',intro:'Ilustraciones, rarezas e historias de la colección.'},
  music:{name:'Música de tienda',icon:'♫',new:'Nueva canción',intro:'Escucha las canciones y cambia sus datos y precios.'},
  cosmetics:{name:'Cosméticos',icon:'✧',new:'Nuevo cosmético',intro:'Ropa, cabello, maquillaje y accesorios. El paquete se actualiza al guardar.'},
  chests:{name:'Cofres del mundo',icon:'◇',new:'Nuevo cofre',intro:'Elige qué evento abre cada cofre y qué recompensa recibirá el jugador.'},
  base:{name:'Cosméticos base',icon:'♙',intro:'Cambia nombres y precios de los cosméticos integrados en los avatares.'},
  parts:{name:'Piezas de tienda',icon:'⚙',intro:'Personaliza los nombres, descripciones y precios de las piezas de vehículos.'},
  cars:{name:'Concesionaria',icon:'▰',intro:'Ajusta el precio final de cada vehículo disponible en la tienda.'}
};
const rarity={common:'Común',rare:'Raro',special:'Especial',legendary:'Legendario'};
const slots={outfit:'Ropa superior / conjunto',bottom:'Ropa inferior',hair:'Cabello',eyes:'Ojos',mouth:'Labios',accessory:'Accesorio',makeup:'Maquillaje'};
let catalog={items:[],chapters:[],events:[]},kind='cards',editing=null,dirty=false,busy=false;
let uploads={},formObject={},objectUrls=[];
const imageUrl=file=>'/preview?file='+encodeURIComponent(file);
const label=item=>item.title||item.name||item.key;
const element=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
async function api(method='GET',body){
  const response=await fetch('/api/items',{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.error);return data;
}
function notify(message){$('notice').textContent=message;}
async function refresh(){catalog=await api();render();$('warnings').textContent=(catalog.warnings||[]).map(w=>'Paquete '+w.pack+' · '+w.error).join('\n');}
function tags(item){
  const values=[];
  if(item.tier||item.rarity)values.push(rarity[item.tier||item.rarity]);
  if(item.base)values.push(item.base==='male'?'Hombre':'Mujer');
  if(item.slot)values.push(slots[item.slot]);
  if(item.price!==undefined)values.push(item.price===0?'Inicial':item.price.toLocaleString('es')+' '+(item.currency==='golden-keys'?'llaves':'monedas'));
  return values;
}
function itemName(item){return item.kind==='chests'?catalog.chapters.find(c=>c.id===item.key)?.name||item.key:label(item);}
function render(){
  const section=sections[kind];$('title').textContent=section.name;$('intro').textContent=section.intro;
  $('eyebrow').textContent=kind==='chests'?'CAMPAÑA':'CATÁLOGO';$('new').hidden=!section.new;$('new').textContent='＋ '+(section.new||'');
  for(const button of $('categories').children)button.classList.toggle('active',button.dataset.kind===kind);
  const query=$('search').value.toLocaleLowerCase('es');
  const found=catalog.items.filter(i=>i.kind===kind&&[label(i),i.author,i.slot,i.key].join(' ').toLocaleLowerCase('es').includes(query)&&(!$('filter').value||(i.tier||i.rarity) ===$('filter').value||i.base===$('filter').value));
  $('count').textContent=found.length+' artículos';$('items').replaceChildren();$('empty').hidden=found.length>0;
  for(const item of found){
    const card=element('article',undefined,'item tier-'+(item.tier||item.rarity||'none'));
    const art=element('div',undefined,'item-art');
    if(item.preview){const img=element('img');img.src=imageUrl(item.preview);img.alt=label(item);img.loading='lazy';art.append(img);}else art.append(element('span',section.icon,'symbol'));
    const body=element('div',undefined,'item-body');body.append(element('h3',itemName(item)));
    const meta=element('div',undefined,'meta');for(const name of tags(item))meta.append(element('span',name,'tag'));body.append(meta);
    if(item.description)body.append(element('p',item.description,'description'));
    if(kind==='music'){body.append(element('p',item.author));const audio=element('audio');audio.controls=true;audio.preload='none';audio.src=imageUrl(item.audio);body.append(audio);}
    if(kind==='cars')body.append(element('p',item.brand+' · '+item.code+' · '+item.year));
    if(kind==='chests'){
      const event=catalog.events.find(e=>e.id===item.requires);body.append(element('p','Se abre después de '+(event?.name||item.requires)));
      body.append(element('p','Premio · '+(item.name||{balance:'Balance',time:'Time Master',drift:'Drift Master'}[item.id]||item.rewardType)));
    }
    const actions=element('div',undefined,'item-actions');
    const edit=element('button','Editar');edit.onclick=()=>openEditor(item);actions.append(edit);
    if(['cards','music','cosmetics'].includes(kind)){const duplicate=element('button','Duplicar');duplicate.onclick=()=>openEditor(item,true);actions.append(duplicate);}
    if(['cards','music','cosmetics','chests'].includes(kind)){const remove=element('button','Eliminar','remove');remove.onclick=()=>deleteItem(item);actions.append(remove);}
    body.append(actions);card.append(art,body);$('items').append(card);
  }
}
function category(next){kind=next;$('search').value='';$('filter').replaceChildren(new Option('Todos',''));
  if(['cards','cosmetics'].includes(kind))for(const [id,name] of Object.entries(rarity)){if(id!=='special'||kind==='cards')$('filter').append(new Option(name,id));}
  if(['cosmetics','base'].includes(kind))for(const [id,name] of [['male','Hombre'],['female','Mujer']])$('filter').append(new Option(name,id));
  $('filter').hidden=['music','chests','parts'].includes(kind);notify('');render();
}
function field(key,title,type='text',options={}){
  const wrapper=element('label',undefined,'field'+(options.wide?' wide':''));wrapper.append(element('span',title));
  const input=element(type==='textarea'?'textarea':type==='select'?'select':'input');input.id='edit-'+key;input.name=key;
  input.setAttribute('aria-label',title);
  if(type==='select')for(const [value,name] of options.choices||[])input.append(new Option(name,value));
  else if(type!=='textarea')input.type=type;
  if(type==='checkbox')input.checked=formObject[key]!==false;
  else if(type!=='file')input.value=formObject[key]??options.default??'';
  if(type==='number'){input.min=options.min??1;input.max=1000000;input.step=1;}
  if(type==='file')input.accept=options.accept||'image/png,image/jpeg,image/webp';
  if(options.disabled)input.disabled=true;
  input.required=!!options.required;
  input.oninput=()=>{dirty=true;if(type!=='file'){formObject[key]=type==='checkbox'?input.checked:type==='number'?Number(input.value):input.value;updatePreview();}options.change?.(input.value);};
  if(type==='file')input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    if(file.size>24*1024*1024){$('form-status').textContent='El archivo supera los 24 MB.';input.value='';return;}
    if(options.layer){
      const bitmap=await createImageBitmap(file).catch(()=>null);
      if(!bitmap||bitmap.width!==512||bitmap.height!==640){bitmap?.close();$('form-status').textContent='La capa debe medir 512 × 640 píxeles.';input.value='';return;}bitmap.close();
    }
    const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
    const url=URL.createObjectURL(file);objectUrls.push(url);uploads[key]={name:file.name,base64,url};dirty=true;$('form-status').textContent='';updatePreview();
  };
  wrapper.append(input);if(options.help)wrapper.append(element('small',options.help));$('fields').append(wrapper);return input;
}
function initialChest(item){
  if(!item)return {chapter:catalog.chapters.find(c=>!catalog.items.some(i=>i.kind==='chests'&&i.key===c.id))?.id,requires:'',rewardType:'focus',rewardId:'balance',name:''};
  const data={...item,chapter:item.key,rewardId:item.id};
  for(const base of ['male','female']){const key=item.keys?.[base]||item.rewardKey;const found=catalog.items.find(i=>['base','cosmetics'].includes(i.kind)&&i.base===base&&i.slot===item.slot&&(i.id===key||i.id.endsWith('.'+key)));data[base+'Key']=found?.key;}
  return data;
}
function renderFields(){
  $('fields').replaceChildren();
  if(kind==='cards'){
    field('title','Título','text',{required:true,wide:true});
    field('tier','Rareza','select',{choices:Object.entries(rarity),default:'common'});
    field('upload','Ilustración','file',{wide:true,required:!editing&&!formObject.copyFrom,help:'Selecciona una imagen. La numeración y el nombre del archivo se asignan automáticamente.'});
    field('description','Historia de la carta','textarea',{required:true,wide:true});
  }else if(kind==='music'){
    field('title','Título de la canción','text',{required:true,wide:true});field('author','Artista','text',{required:true});field('price','Precio en monedas','number',{required:true});
    field('upload',editing?'Reemplazar audio (opcional)':'Archivo de audio','file',{wide:true,required:!editing&&!formObject.copyFrom,accept:'.mp3,.opus,.ogg,.wav,.m4a,.flac,.aac,.webm',help:'El nombre del archivo se genera con el título, artista y precio.'});
    if(editing)$('fields').append(element('small','Cambiar el título o el artista crea una identidad nueva para las compras. Cambiar solo el precio conserva la canción de los jugadores.','wide'));
  }else if(kind==='cosmetics'){
    field('name','Nombre del cosmético','text',{required:true,wide:true});
    field('format','Formato del avatar','select',{choices:[['v4','Anime · medio cuerpo'],['v2','Clásico · inventario anterior']],default:formObject.rig?.includes('v2')?'v2':'v4',disabled:!!editing||!!formObject.copyFrom,wide:true,change:()=>renderFields()});
    field('base','Avatar','select',{choices:[['male','Hombre'],['female','Mujer']],disabled:!!editing,change:()=>renderFields()});
    field('slot','Tipo de cosmético','select',{choices:Object.entries(slots),disabled:!!editing,change:()=>renderFields()});
    field('price','Precio','number',{required:true});field('currency','Moneda','select',{choices:[['coins','Monedas'],['golden-keys','Llaves doradas']]});
    field('rarity','Rareza','select',{choices:Object.entries(rarity).filter(([id])=>id!=='special')});field('availableForSale','Disponible en la tienda','checkbox');
    const modern=formObject.rig?formObject.rig.includes('v4'):(formObject.format||'v4')==='v4';
    if(modern&&formObject.slot==='outfit')formObject.occupiesBottom??=false;
    if(modern&&formObject.slot==='outfit')field('sleeves','Mangas','select',{choices:[['long','Largas'],['short','Cortas'],['sleeveless','Sin mangas']],default:'long'});
    if(modern&&formObject.slot==='outfit')field('occupiesBottom','Conjunto completo: ocupa superior e inferior','checkbox');
    if(modern)$('fields').append(element('small','Rig portrait-v4 · pose relaxed-front. Usa el lienzo y los anclajes de assets/avatars/v4/registration.json. La transparencia debe conservar las zonas que no pertenecen a la pieza.','wide'));
    const required=modern?['image']:formObject.slot==='hair'?['back','color','lines']:formObject.slot==='outfit'?['color','lines']:['image'];
    for(const layer of required)field(layer,{back:'Capa trasera',color:'Capa de color',lines:'Líneas y detalle',image:'Imagen transparente'}[layer],'file',{wide:true,required:!editing&&!formObject.copyFrom,layer:true,accept:'image/png',help:'PNG transparente de 512 × 640. Se comprueba antes de publicar.'});
    field('previewUpload','Miniatura (opcional)','file',{wide:true});
  }else if(kind==='chests'){
    field('chapter','Región','select',{choices:catalog.chapters.filter(c=>editing||!catalog.items.some(i=>i.kind==='chests'&&i.key===c.id)).map(c=>[c.id,c.name]),disabled:!!editing,change:()=>{formObject.requires='';renderFields();}});
    field('requires','Evento necesario','select',{choices:[['','Selecciona un evento'],...catalog.events.filter(e=>e.chapter===formObject.chapter).map(e=>[e.id,e.name])],required:true});
    field('rewardType','Tipo de recompensa','select',{wide:true,choices:[['focus','Superconcentración'],['music','Canción de la tienda'],['cosmetic','Cosmético']],change:()=>{formObject.rewardId='';renderFields();}});
    if(formObject.rewardType==='focus')field('rewardId','Superconcentración','select',{choices:[['balance','Balance'],['time','Time Master'],['drift','Drift Master']],required:true,wide:true});
    if(formObject.rewardType==='music'){
      const choices=catalog.items.filter(i=>i.kind==='music').map(i=>[i.id,label(i)]);
      if(editing?.rewardType==='music'&&!choices.some(([id])=>id===editing.id))choices.unshift([editing.id,editing.name+' (premio actual)']);
      field('rewardId','Canción','select',{choices:[['','Selecciona una canción'],...choices],required:true,wide:true});
    }
    if(formObject.rewardType==='cosmetic'){
      field('name','Nombre del premio','text',{required:true,wide:true});
      for(const base of ['male','female'])field(base+'Key','Premio para '+(base==='male'?'hombre':'mujer'),'select',{choices:[['','Selecciona un cosmético'],...catalog.items.filter(i=>['base','cosmetics'].includes(i.kind)&&i.base===base).map(i=>[i.key,slots[i.slot]+' · '+i.name])],required:true,wide:true});
    }
  }else{
    field('name','Nombre','text',{required:true,wide:true,disabled:kind==='cars'});field('price','Precio en monedas','number',{required:true,disabled:kind==='base'&&editing.price===0,min:kind==='base'?0:1});
    if(kind==='parts')field('description','Descripción','textarea',{required:true,wide:true});
  }
  updatePreview();
}
function updatePreview(){
  const box=$('live-preview');box.replaceChildren();
  const selected=uploads.upload||uploads.previewUpload||uploads.image||uploads.color;
  const source=selected?.url||(formObject.preview?imageUrl(formObject.preview):null);
  if(kind==='music'){
    box.append(element('span','♫','symbol'));
    const audioSource=uploads.upload?.url||(formObject.audio?imageUrl(formObject.audio):null);
    if(audioSource){const audio=element('audio');audio.controls=true;audio.src=audioSource;box.append(audio);}
  }else if(source){const img=element('img');img.src=source;img.alt='Vista previa';box.append(img);}
  else box.append(element('span',sections[kind].icon,'symbol'));
  box.className='live-preview tier-'+(formObject.tier||formObject.rarity||'none');
  box.append(element('h3',kind==='chests'?catalog.chapters.find(c=>c.id===formObject.chapter)?.name||'Nuevo cofre':formObject.title||formObject.name||'Vista previa'));
  if(formObject.tier||formObject.rarity)box.append(element('span',rarity[formObject.tier||formObject.rarity],'tag'));
  if(formObject.price!==undefined)box.append(element('p',Number(formObject.price).toLocaleString('es')+' '+(formObject.currency==='golden-keys'?'llaves':'monedas')));
  if(formObject.description)box.append(element('p',formObject.description));
  if(kind==='chests')box.append(element('p','El premio estará disponible al completar el evento elegido.'));
}
function openEditor(item=null,duplicate=false){
  for(const url of objectUrls)URL.revokeObjectURL(url);objectUrls=[];uploads={};dirty=false;
  editing=duplicate?null:item;
  formObject=kind==='chests'?initialChest(item):structuredClone(item||{tier:'common',rarity:'common',price:300,base:'male',slot:'outfit',currency:'coins',availableForSale:true});
  if(duplicate){formObject.copyFrom=item.key;formObject.title=item.title?item.title+' (copia)':undefined;formObject.name=item.name?item.name+' (copia)':undefined;delete formObject.key;delete formObject.revision;}
  $('form-status').textContent='';$('edit-kind').textContent=sections[kind].name;
  $('edit-title').textContent=item&&!duplicate?'Editar '+itemName(item):duplicate?'Duplicar '+itemName(item):sections[kind].new;
  $('save').textContent=editing?'Guardar cambios':'Crear artículo';
  $('save-note').textContent=['base','parts','chests','cars'].includes(kind)?'Reinicia el juego para aplicar los cambios del catálogo.':'Los archivos y referencias se actualizan juntos.';
  renderFields();$('editor').showModal();
}
function closeEditor(){if(busy)return;if(dirty&&!confirm('Tienes cambios pendientes. ¿Descartarlos?'))return;$('editor').close();}
$('close').onclick=$('cancel').onclick=closeEditor;
$('editor').oncancel=event=>{event.preventDefault();closeEditor();};
$('form').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  busy=true;$('save').disabled=true;$('form-status').textContent='Guardando artículo…';
  try{
    const data={...formObject,kind,key:editing?.key,revision:editing?.revision,upload:uploads.upload,previewUpload:uploads.previewUpload,uploads:Object.fromEntries(Object.entries(uploads).filter(([key])=>['back','color','lines','image'].includes(key)))};
    await api('PUT',data);dirty=false;$('editor').close();await refresh();notify('Artículo guardado. '+(['base','parts','chests','cars'].includes(kind)?'Reinicia el servidor del juego para aplicar los cambios.':'Ya está disponible en el catálogo.'));
  }catch(error){$('form-status').textContent=error.message;}
  finally{busy=false;$('save').disabled=false;}
};
async function deleteItem(item){
  $('delete-copy').textContent='¿Eliminar «'+label(item)+'» del catálogo?';$('confirm-delete').returnValue='';$('confirm-delete').showModal();
  const answer=await new Promise(resolve=>$('confirm-delete').addEventListener('close',()=>resolve($('confirm-delete').returnValue),{once:true}));
  if(answer!=='delete')return;
  try{await api('DELETE',{kind,key:item.key,revision:item.revision});await refresh();notify('Artículo eliminado. Se conservó una copia de respaldo.');}catch(error){notify(error.message);}
}
for(const [key,section] of Object.entries(sections)){const button=element('button');button.dataset.kind=key;button.append(element('i',section.icon),element('span',section.name));button.onclick=()=>category(key);$('categories').append(button);}
$('new').onclick=()=>openEditor();$('search').oninput=$('filter').onchange=render;
$('refresh').onclick=()=>refresh().catch(e=>notify(e.message));
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
category('cards');refresh().catch(e=>notify(e.message));
