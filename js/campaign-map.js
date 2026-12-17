import {defaultWorldPosition} from './lore-data.mjs';

export function navigateTimeline(event,buttons){
 const step={ArrowLeft:-1,ArrowRight:1}[event.key],index=buttons.indexOf(event.target);
 if(index<0||!step&&event.key!=='Home'&&event.key!=='End')return;
 event.preventDefault();
 const next=event.key==='Home'?buttons[0]:event.key==='End'?buttons.at(-1):buttons[index+step];
 next?.focus({preventScroll:true});
}
// Keep the rise and fall of the route while laying out stops in story order.
const positions={akina:[22,26],akagi:[43,18],iroha:[70,14],usui:[14,46],tsukuba:[81,40],tsubaki:[27,68],odawara:[57,65],ashinoko:[39,84],manazuru:[76,84]};
export function decorateCampaignMap(nav,selected,chapters=[],map=null,custom={}){
 const currentPositions=Object.fromEntries(chapters.map((chapter,index)=>{
  const resolved={...chapter,map:chapter.map||{y:positions[chapter.id]?.[1]}};
  return [chapter.id,custom[chapter.id]||defaultWorldPosition(resolved,index,chapters.length)];
 }));
 nav.classList.add('campaign-atlas');
 for(const button of nav.querySelectorAll('[data-chapter]')){const [x,y]=currentPositions[button.dataset.chapter];button.style.left=x+'%';button.style.top=y+'%';}
 const connections=Object.values(currentPositions).map(([x,y])=>`${x*10},${y*6}`).join(' ');
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 1000 600');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');svg.classList.add('atlas-terrain');
 svg.innerHTML=`<defs><pattern id="atlas-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#fff" stroke-opacity=".045"/></pattern><linearGradient id="atlas-land" x2="1" y2="1"><stop stop-color="#37424b"/><stop offset="1" stop-color="#151f29"/></linearGradient></defs><rect width="1000" height="600" fill="#0a1019"/><path d="M0 0H1000V365L933 351 885 395 843 386 819 429 741 442 725 510 665 518 609 493 553 516 493 557 456 538 436 587 384 578 358 536 302 519 263 539 225 497 162 510 127 452 69 473 0 440Z" fill="url(#atlas-land)" stroke="#8aa0ad" stroke-opacity=".3"/><rect width="1000" height="600" fill="url(#atlas-grid)"/><g fill="none" stroke="#b9c7d4" stroke-opacity=".09"><path d="M0 110Q180 5 354 108T720 70T1000 90M0 135Q180 30 354 133T720 95T1000 115M0 160Q180 55 354 158T720 120T1000 140M0 185Q180 80 354 183T720 145T1000 165M0 210Q180 105 354 208T720 170T1000 190M0 235Q180 130 354 233T720 195T1000 215M0 260Q180 155 354 258T720 220T1000 240M0 285Q180 180 354 283T720 245T1000 265M0 310Q180 205 354 308T720 270T1000 290"/></g><polyline points="${connections}" fill="none" stroke="#8daecf" stroke-width="2" stroke-dasharray="5 7" opacity=".5"/><g fill="#b9c7d4" font-family="monospace" font-size="12" letter-spacing="5" opacity=".45"><text x="180" y="65">GUNMA</text><text x="630" y="40">TOCHIGI</text><text x="800" y="195">IBARAKI</text><text x="180" y="350">KANAGAWA</text><text x="640" y="570">SAGAMI BAY</text></g>`;
 if(map){const image=document.createElement('img');image.className='atlas-terrain';image.src=map;image.alt='';nav.prepend(image);}else nav.prepend(svg);const legend=document.createElement('span');legend.className='atlas-legend';legend.textContent='● DISPONIBLE    ◉ TU DESTINO    ✓ COMPLETADO';nav.append(legend);
 nav.dataset.destination=selected;
 nav.onkeydown=event=>navigateTimeline(event,[...nav.querySelectorAll("[data-chapter]")]);
}
