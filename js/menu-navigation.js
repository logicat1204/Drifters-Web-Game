const controls='button,input:not([type=hidden]),select,textarea,summary,a[href],[tabindex]';
const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
const entry={
  menu:'#main-menu-actions .selected',play:'[data-play-mode]',home:'.track-card.active',
  garage:'#car-picker .active',workshop:'[data-workshop-tab][aria-selected=true]',
  shop:'#shop-sections button,#dealer-items [aria-pressed=true],#shop-buy-chest',
  campaign:'#campaign-world-list button,#campaign-map-destinations .selected,#campaign-stages .selected',
  collection:'[data-collection-tab][aria-pressed=true]',settings:'[data-settings-tab][aria-pressed=true]',
  replay:'#replay-pause'
};

function visible(el){
  return el&&el.tabIndex>=0&&!el.matches(':disabled')&&!el.closest('[inert],[hidden],.hidden')&&
    el.getClientRects().length&&getComputedStyle(el).visibility==='visible';
}

function scope(){
  const screen=document.body.dataset.screen;
  if(screen==='race')return null;
  // Native dialogs sit above the game's own overlays, including during startup.
  const dialog=document.activeElement?.closest('dialog[open]')||document.querySelector('dialog[open]');
  if(dialog)return dialog;
  if(!screen||screen==='title')return null;
  if(!document.getElementById('comic-overlay').classList.contains('hidden'))return document.getElementById('comic-overlay');
  const overlay=document.querySelector('[aria-modal=true]:not(.hidden),#auth-gate:not(.hidden):not([inert])');
  if(overlay)return overlay;
  if(screen==='replay')return document.getElementById('replay-controls');
  return document.body;
}

function focus(el){
  if(!el)return;
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
}

function preferred(root){
  const screen=document.body.dataset.screen;
  const selector=root===document.body?entry[screen]:null;
  const pick=query=>[...root.querySelectorAll(query)].find(visible);
  return (selector&&pick(selector))||pick('.screen:not(.hidden) button,button[autofocus]')||pick(controls);
}

// Rank in physical screen coordinates so responsive rows, grids and columns
// work without manually maintaining a different focus graph per resolution.
function neighbor(items,current,[dx,dy]){
  const a=current.getBoundingClientRect();
  let best,score=Infinity;
  for(const el of items){
    if(el===current)continue;
    const b=el.getBoundingClientRect();
    const x=(b.left+b.right-a.left-a.right)/2,y=(b.top+b.bottom-a.top-a.bottom)/2;
    const along=x*dx+y*dy;
    if(along<1)continue;
    const cross=Math.abs(x*dy-y*dx);
    const gap=dx?Math.max(0,a.top-b.bottom,b.top-a.bottom):Math.max(0,a.left-b.right,b.left-a.right);
    // Stay on the current row or column of a carousel/grid before crossing
    // to a nearby small control such as a scroll arrow above a track card.
    const sameLine=el.parentElement===current.parentElement&&cross<2;
    const distance=along+cross*.35+gap*3+(sameLine?0:240);
    if(distance<score){score=distance;best=el;}
  }
  return best;
}

export function installNavigation(){
  // Only observe the focused control and its ancestors. Shop cards, garage
  // cars and bindings are rebuilt on selection; HUD text changes every frame.
  let current,container,index;
  const observer=new MutationObserver(()=>{
    if(visible(current))return;
    observer.disconnect();
    const root=scope();
    if(!root||document.activeElement!==document.body&&document.activeElement!==current)return;
    const replacement=container?.children[index];
    focus(root.contains(replacement)&&visible(replacement)?replacement:preferred(root));
  });
  document.addEventListener('focusin',event=>{
    observer.disconnect();
    current=event.target;
    if(!current.matches(controls)||current.tabIndex<0||document.body.dataset.screen==='race')return;
    container=current.parentElement;
    index=[...container.children].indexOf(current);
    for(let el=current;el;el=el.parentElement)
      observer.observe(el,{attributes:true,attributeFilter:['class','hidden','disabled','inert','open'],childList:true});
  });
  // The initial language picker opens before the game module is loaded.
  document.addEventListener('keydown',event=>{
    const {key,target}=event;
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    const direction=directions[key];
    if(!direction&&!['Tab','Home','End','Enter'].includes(key))return;
    const root=scope();
    if(!root)return;
    const screen=document.body.dataset.screen;
    const active=root.contains(target)&&visible(target);
    if(key==='Enter'){
      if(!active&&target===document.body){
        event.preventDefault();
        focus(preferred(root));
      }else if(active&&target.matches('select')&&typeof target.showPicker==='function'){
        if(!event.repeat){
          try{target.showPicker();event.preventDefault();}catch{}
        }else event.preventDefault();
      }else if(target.matches('input[type=checkbox],input[type=radio]')){
        event.preventDefault();
        if(!event.repeat)target.click();
      }
      return;
    }
    if(key!=='Tab'&&active){
      // A closed select is a menu stop. Once open, the browser owns its list.
      if(target.matches('textarea,input:not([readonly],[type=range],[type=checkbox],[type=radio],[type=file],[type=color])')||
        target.matches('input[type=range]')&&!direction?.[1])return;
      if(screen==='replay'&&direction?.[0])return;
      if(target.closest('#main-menu-actions')&&!direction?.[0])return;
    }
    const items=[...root.querySelectorAll(controls)].filter(visible);
    if(!items.length)return;
    event.preventDefault();
    const i=items.indexOf(target);
    if(key==='Tab'){
      const next=i<0?(event.shiftKey?items.length-1:0):(i+(event.shiftKey?-1:1)+items.length)%items.length;
      focus(items[next]);
    }else if(key==='Home'||key==='End')focus(key==='Home'?items[0]:items.at(-1));
    else if(i<0)focus(preferred(root));
    else focus(neighbor(items,target,direction));
  });
}

export function focusScreen(){
  const root=scope();
  if(root===document.body&&!visible(document.activeElement))focus(preferred(root));
}
