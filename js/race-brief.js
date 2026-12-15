import {t} from './i18n.js';
import {campaignConditions} from './campaign.mjs';

const $=id=>document.getElementById(id);
function text(tag,value){
  const el=document.createElement(tag);
  el.textContent=value;
  return el;
}
const cycle=(n,delta,count)=>(n+delta+count)%count;

// Keep changes local until confirmation. The course, car and campaign rules
// are still validated by the existing race launch path.
export function openRaceBrief({track,map,car,stage,songs,current,launch,elevationChange=0}){
  const dialog=$('race-brief'),go=$('brief-go'),rows=$('brief-rows');
  if(dialog.open)return;
  $('brief-adjust').hidden=!!stage;
  $('brief-mode').textContent=stage?t('CAMPAÑA')+'   /   '+t(stage.name):'TIME ATTACK';
  $('brief-course').textContent=track.name;
  $('brief-car').textContent=car.brand+' '+car.code+' · '+car.name;
  const distanceLabel=(track.length/1000).toFixed(2)+' KM',distanceBadge=text('span',distanceLabel);
  $('brief-map').replaceChildren(map.cloneNode(true),distanceBadge);
  const entry=$('brief-entry'),conditions=$('brief-conditions');
  entry.replaceChildren();conditions.replaceChildren();rows.replaceChildren();
  if(stage){
    const {night,wet,fog}=campaignConditions(stage);
    conditions.textContent=[t(night?'Noche':'Día'),t(wet?'Lluvia':'Asfalto seco'),fog&&t('Niebla')].filter(Boolean).join('  /  ');
  }
  if(stage?.kind==='duel'){
    const photo=document.createElement('img');
    photo.src=stage.media.driverPortrait||stage.media.portrait;photo.alt='';
    const info=document.createElement('div');
    info.append(text('small',t('Rival')),text('strong',stage.name),text('span',stage.carInfo.brand+' '+stage.carInfo.code));
    entry.append(photo,info);
  }else if(stage?.kind==='grid'){
    entry.append(text('small',t('Rivales')),text('strong',stage.rivals.map(driver=>driver.name).join(' · ')));
  }else if(stage){
    const cs=Math.round(stage.targetTime*100);
    entry.append(text('small',t('Tiempo objetivo')),text('strong',Math.floor(cs/6000)+':'+(cs%6000/100).toFixed(2).padStart(5,'0')));
  }else{
    entry.append(text('small',track.region+' / JAPAN'),text('strong',t(track.subtitle)));
  }

  const fields=[];
  const dots=[];
  const path=$('brief-map').querySelector('path');
  const arrow=document.createElementNS('http://www.w3.org/2000/svg','polygon');
  arrow.setAttribute('points','3.1,0 -2.3,-2 -1.3,0 -2.3,2');
  arrow.setAttribute('class','route-arrow');
  function orient(reverse){
    if(!dots.length)return;
    dots.forEach((dot,i)=>dot.setAttribute('fill',Boolean(i)===reverse?'#effaff':'#ffca63'));
    const change=reverse?-elevationChange:elevationChange;
    distanceBadge.textContent=distanceLabel+(change?'  /  '+(change>0?'+':'−')+Math.abs(change)+' M':'');
    const length=path.getTotalLength(),s=length*(reverse ? .8 : .2);
    const p=path.getPointAtLength(s),a=path.getPointAtLength(s-1),b=path.getPointAtLength(s+1);
    const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+(reverse?180:0);
    arrow.setAttribute('transform','translate('+p.x+' '+p.y+') rotate('+angle+')');
  }
  function selector(title,options,index){
    const row=document.createElement('div'),caption=text('small',''),value=text('strong','');
    const label=document.createElement('div');
    label.setAttribute('aria-live','polite');
    label.append(caption,value);
    const field={
      index,
      move(delta){
        field.index=cycle(field.index,delta,options.length);
        const selected=options[field.index];
        caption.textContent=t(title)+'   /   '+(selected.default?t('Canción predeterminada'):(field.index+1)+' · '+options.length);
        value.textContent=selected.name;
        value.title=selected.name;
        if(title==='Sentido')orient(field.index===1);
      }
    };
    const arrow=delta=>{
      const button=text('button',delta<0?'‹':'›');
      button.type='button';button.disabled=options.length<2;
      button.setAttribute('aria-label',t(title)+' · '+t(delta<0?'Anterior':'Siguiente'));
      button.onclick=event=>{
        field.move(delta);highlight(fields.indexOf(field));
        if(event.detail)go.focus({preventScroll:true});
      };
      return button;
    };
    row.append(arrow(-1),label,arrow(1));
    fields.push(field);rows.append(row);field.move(0);
    return field;
  }
  const selectors=[];
  if(!stage){
    for(const [id,name] of [['time-direction','Sentido'],['daytime','Hora del día'],['time-weather','Clima']]){
      const select=$(id);
      const field=selector(name,[...select.options].map(o=>({name:o.textContent})),select.selectedIndex);
      selectors.push({select,field});
    }
  }
  const music=selector('Música',songs.map((song,i)=>({name:t(song.name),default:!!stage&&i===0})),Math.max(0,songs.findIndex(song=>song.id===current.id)));
  let active=0;
  function highlight(index){
    active=index;
    [...rows.children].forEach((row,i)=>row.classList.toggle('adjusting',i===active));
  }
  highlight(0);
  $('brief-close').onclick=()=>dialog.close();
  go.onclick=()=>{
    if(!dialog.open)return;
    dialog.close();
    for(const {select,field} of selectors){
      select.selectedIndex=field.index;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    launch(songs[music.index]);
  };
  dialog.onkeydown=event=>{
    if(event.ctrlKey||event.altKey||event.metaKey||event.isComposing)return;
    const key=event.key.toLowerCase();
    if(!['q','e','arrowup','arrowdown','arrowleft','arrowright'].includes(key))return;
    event.preventDefault();
    if(key==='q'||key==='e'){
      highlight(fields.indexOf(music));music.move(key==='q'?-1:1);
    }else if(key==='arrowup'||key==='arrowdown'){
      highlight(cycle(active,key==='arrowup'?-1:1,fields.length));
    }else fields[active].move(key==='arrowleft'?-1:1);
    go.focus({preventScroll:true});
  };
  dialog.showModal();
  for(const distance of [0,path.getTotalLength()]){
    const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
    const {x,y}=path.getPointAtLength(distance);
    dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('r','1.65');
    dots.push(dot);dot.setAttribute('stroke','#0b1521');dot.setAttribute('stroke-width','.54');
    path.parentElement.append(dot);
  }
  path.parentElement.append(arrow);
  orient(!stage&&selectors[0].field.index===1);
  go.focus({preventScroll:true});
  dialog.scrollTop=0;
}
