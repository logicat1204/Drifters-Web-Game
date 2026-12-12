const $=id=>document.getElementById(id);
const canvas=$('preview-canvas');
const context=canvas.getContext('2d');
const tintCanvas=document.createElement('canvas');
const tintContext=tintCanvas.getContext('2d');
const draftKey='r-dream-avatar-lab';
const folderRoot='assets/avatar_lab/';
const slots={hair:'Cabello',expression:'Expresión',eyes:'Ojos',mouth:'Labios',outfit:'Ropa',accessory:'Accesorio',makeup:'Maquillaje',skin:'Piel',hairColor:'Color de pelo',outfitColor:'Color de ropa'};
const baseFiles=['body_01.png','clothes_01.png','expression_01.png','hair_01.png','acesory_01.png'];
const variantFiles=['body_01.png','clothes_02-petroleo.png','expression_01.png','hair_02-cobre.png','acesory_01.png'];
const images=new Map();
let files=[],layers=[],solo=null,replace=null,renderId=0,requestId=0;

const fileName=file=>file.split('/').at(-1);
const folderName=file=>file.slice(0,file.lastIndexOf('/'))
  .replace(/^assets\/avatar_lab\/?/,'')
  .replace(/^assets\/avatars\/studio\//,'Estudio/');
const source=file=>'/preview?'+new URLSearchParams({file});
const report=message=>{$('lab-status').textContent=message;};
function node(tag,label){
  const element=document.createElement(tag);
  if(label!==undefined)element.textContent=label;
  return element;
}
function button(label,run){
  const element=node('button',label);
  element.type='button';
  element.onclick=run;
  return element;
}
function field(label,control){
  const element=node('label',label+' ');
  element.append(control);
  return element;
}
function layer(file,tint,colorMatrix){
  return {file,tint,colorMatrix,visible:true,x:0,y:0,scale:100,opacity:100};
}
function image(file){
  if(!images.has(file)){
    const element=new Image();
    element.src=source(file);
    images.set(file,element.decode().then(()=>element).catch(()=>null));
  }
  return images.get(file);
}
async function draw(){
  const id=++renderId;
  const [width,height]=$('size').value.split('x').map(Number);
  const active=layers.filter(item=>item.visible&&(!solo||item===solo));
  const loaded=await Promise.all(active.map(item=>image(item.file)));
  if(id!==renderId)return false;
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  context.clearRect(0,0,width,height);
  for(const [index,item] of active.entries()){
    const raster=loaded[index];
    if(!raster)continue;
    const factor=Math.min(width/raster.width,height/raster.height)*item.scale/100;
    const w=raster.width*factor,h=raster.height*factor;
    let input=raster;
    if(item.tint||item.colorMatrix){
      tintCanvas.width=raster.width;tintCanvas.height=raster.height;
      tintContext.drawImage(raster,0,0);
      if(item.colorMatrix){
        const m=item.colorMatrix,frame=tintContext.getImageData(0,0,raster.width,raster.height);
        for(let i=0;i<frame.data.length;i+=4){
          frame.data[i]=frame.data[i]*m[0]+255*m[4];
          frame.data[i+1]=frame.data[i+1]*m[6]+255*m[9];
          frame.data[i+2]=frame.data[i+2]*m[12]+255*m[14];
        }
        tintContext.putImageData(frame,0,0);
      }else{
        tintContext.globalCompositeOperation='source-in';
        tintContext.fillStyle=item.tint;
        tintContext.fillRect(0,0,raster.width,raster.height);
      }
      input=tintCanvas;
    }
    context.globalAlpha=item.opacity/100;
    context.drawImage(input,(width-w)/2+item.x,(height-h)/2+item.y,w,h);
  }
  context.globalAlpha=1;
  $('preview-status').textContent=loaded.some(value=>!value)?'Alguna capa no se pudo abrir. Comprueba que su archivo siga en el proyecto.':'';
  return loaded.every(Boolean);
}
function numeric(label,item,key,min,max){
  const input=node('input');
  input.type='number';input.min=min;input.max=max;input.value=item[key];
  input.onchange=()=>{
    item[key]=Math.min(max,Math.max(min,input.valueAsNumber||0));
    input.value=item[key];void draw();
  };
  return field(label,input);
}
function move(item,direction){
  const index=layers.indexOf(item),next=index+direction;
  if(next<0||next>=layers.length)return;
  [layers[index],layers[next]]=[layers[next],layers[index]];
  renderLayers();
}
function renderLayers(){
  const list=$('layers');
  list.replaceChildren();
  if(!layers.length)list.append(node('p','Carga un avatar o añade una imagen para empezar.'));
  for(const item of [...layers].reverse()){
    const row=node('div'),name=node('strong',fileName(item.file));
    row.className='lab-layer';name.title=item.file;
    const title=node('div'),caption=node('div'),thumb=node('img'),dimensions=node('small');
    title.className='lab-layer-title';
    thumb.src=source(item.file);thumb.alt='';thumb.loading='lazy';
    caption.append(name,dimensions);title.append(thumb,caption);
    void image(item.file).then(raster=>{dimensions.textContent=raster?`${raster.width} × ${raster.height}`:'Archivo no disponible';});
    const controls=node('div'),visible=node('input');
    visible.type='checkbox';visible.checked=item.visible;
    visible.onchange=()=>{item.visible=visible.checked;void draw();};
    const focus=button('Solo',()=>{solo=solo===item?null:item;if(solo)item.visible=true;renderLayers();});
    focus.setAttribute('aria-pressed',String(solo===item));
    const change=button(replace===item?'Cancelar cambio':'Sustituir',()=>{
      replace=replace===item?null:item;
      report(replace?'Elige en la biblioteca la imagen que sustituirá esta capa.':'');
      renderLayers();
    });
    const front=button('↑ Frente',()=>move(item,1)),back=button('↓ Fondo',()=>move(item,-1));
    front.disabled=layers.at(-1)===item;back.disabled=layers[0]===item;
    controls.append(field('Visible',visible),focus,front,back,change,button('Quitar',()=>{
      if(solo===item)solo=null;if(replace===item)replace=null;
      layers=layers.filter(value=>value!==item);renderLayers();
    }));
    const transforms=node('div');transforms.className='lab-transform';
    transforms.append(numeric('X',item,'x',-2304,2304),numeric('Y',item,'y',-2304,2304),
      numeric('Escala %',item,'scale',5,400),numeric('Opacidad %',item,'opacity',0,100));
    row.append(title,controls,transforms);list.append(row);
  }
  void draw();
}
function renderLibrary(){
  const list=$('library'),folder=$('lab-folder').value,query=$('search-lab').value.trim().toLowerCase();
  list.replaceChildren();
  for(const file of files.filter(file=>folderName(file)===folder&&fileName(file).toLowerCase().includes(query))){
    const item=button(fileName(file),()=>{
      if(replace){
        replace.file=file;delete replace.tint;delete replace.colorMatrix;replace=null;
        report('Capa sustituida.');
      }else{
        layers.push(layer(file));solo=null;report('Capa añadida.');
      }
      renderLayers();
    });
    const thumb=node('img');
    thumb.src=source(file);thumb.alt='';thumb.loading='lazy';item.prepend(thumb);
    item.className='lab-item';list.append(item);
  }
  if(!list.childElementCount)list.append(node('p','No hay imágenes para este filtro.'));
  $('load-variant').hidden=folder!=='female'||!variantFiles.every(name=>files.includes(folderRoot+folder+'/'+name));
}
function updateFolders(){
  const select=$('lab-folder'),current=select.value,folders=[...new Set(files.map(folderName))].sort();
  select.replaceChildren(...folders.map(folder=>new Option(folder||'avatar_lab',folder)));
  if(folders.includes(current))select.value=current;
  else if(folders.includes('female'))select.value='female';
  renderLibrary();
}
async function loadCatalog({reset=false,apply=false,refresh=false}={}){
  const id=++requestId,params=new URLSearchParams({base:$('base').value});
  if(!reset)for(const select of $('options').querySelectorAll('select'))params.set(select.name,select.value);
  try{
    const response=await fetch('/api/avatar-lab?'+params);
    if(!response.ok)throw Error('No se pudo cargar el catálogo de avatares.');
    const data=await response.json();
    if(id!==requestId)return;
    files=data.files.sort();
    if(refresh)images.clear();
    updateFolders();
    const options=$('options');
    options.replaceChildren();
    for(const [key,label] of Object.entries(slots)){
      if(!data.options[key])continue;
      const select=node('select');
      select.name=key;
      select.replaceChildren(...data.options[key].map(([value,caption])=>new Option(caption,value)));
      select.value=data.avatar[key];
      options.append(field(label,select));
    }
    if(apply)showSet(data.layers.map(({file,tint,colorMatrix})=>layer(file,tint,colorMatrix)),data.size);
    else if(refresh)void draw();
    return data;
  }catch(error){report(error.message);}
}
function showSet(next,size){
  layers=next;solo=null;replace=null;$('size').value=size;report('');renderLayers();
}
function category(name){
  return [
    /^(body|base|cuerpo)/i,/^(clothes|outfit|ropa)/i,/^(expression|expresi[oó]n|face|rostro)/i,
    /^(hair|pelo|cabello)/i,/^(accessor|acesor|accesor|gafas)/i
  ].findIndex(pattern=>pattern.test(name));
}
function mount(variant=false){
  const folder=$('lab-folder').value;
  const entries=files.filter(file=>folderName(file)===folder);
  const prefix=folderRoot+(folder?folder+'/':'');
  const known=(variant?variantFiles:baseFiles).map(name=>prefix+name);
  const chosen=known.every(file=>entries.includes(file))?known:Array.from({length:5},(_,index)=>
    entries.find(file=>category(fileName(file))===index)).filter(Boolean);
  if(!chosen.length){report('Añade imágenes desde la biblioteca para armar este conjunto.');return;}
  showSet(chosen.map(file=>layer(file)),'1728x2304');
}

$('base').onchange=()=>void loadCatalog({reset:true});
$('load-game').onclick=()=>void loadCatalog({apply:true});
$('refresh-lab').onclick=()=>void loadCatalog({refresh:true});
$('load-set').onclick=()=>mount();
$('load-variant').onclick=()=>mount(true);
$('lab-folder').onchange=renderLibrary;
$('search-lab').oninput=renderLibrary;
$('size').onchange=()=>void draw();
$('guides').onchange=()=>canvas.parentElement.classList.toggle('guides',$('guides').checked);
$('save-draft').onclick=()=>{
  try{localStorage.setItem(draftKey,JSON.stringify({layers,size:$('size').value}));report('Borrador guardado en este navegador.');}
  catch{report('No se pudo guardar el borrador en este navegador.');}
};
$('restore-draft').onclick=()=>{
  try{
    const saved=JSON.parse(localStorage.getItem(draftKey));
    if(!saved||!Array.isArray(saved.layers)||!['512x640','480x640','1728x2304'].includes(saved.size))throw Error();
    showSet(saved.layers,saved.size);
  }catch{report('Todavía no hay un borrador válido guardado.');}
};
$('export').onclick=async()=>{
  if(!layers.some(item=>item.visible&&(!solo||item===solo))){report('Muestra alguna capa antes de exportar.');return;}
  if(!await draw()){report('Comprueba que las capas seleccionadas estén disponibles antes de exportar.');return;}
  canvas.toBlob(blob=>{
    if(!blob){report('No se pudo exportar el PNG.');return;}
    const url=URL.createObjectURL(blob),link=node('a');
    link.href=url;link.download='avatar-r-dream.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
};

const initial=await loadCatalog({reset:true});
if(initial){
  if(files.some(file=>folderName(file)===$('lab-folder').value&&category(fileName(file))===0))mount();
  else showSet(initial.layers.map(({file,tint,colorMatrix})=>layer(file,tint,colorMatrix)),initial.size);
}
