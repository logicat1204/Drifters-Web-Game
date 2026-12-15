import {recordRouteName} from './sim.mjs';
import {t} from './i18n.js';
const $=id=>document.getElementById(id);
function element(tag,text,className){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(className)node.className=className;
  return node;
}
const tiers={common:'Común',rare:'Rara',special:'Especial',legendary:'Legendaria'};
function newReceipt(){
  if(crypto.randomUUID)return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
function cardTile(card,open,quantity){
  const tile=element('button',null,'collection-card');
  tile.type='button';
  tile.dataset.tier=card.tier;
  tile.dataset.cardId=card.id;
  tile.onclick=open;
  const image=element('img');image.src=card.image;image.alt='';image.loading='lazy';
  tile.append(element('small',tiers[card.tier]+(quantity>1?' · ×'+quantity:'')),element('strong',card.title),image);
  return tile;
}

export class Collectibles {
  constructor(account,{screen,preview,view,cars,tracks,chestCue}){
    Object.assign(this,{account,screen,preview,view,cars,tracks,chestCue});
    this.receipts=new Map();
    for(const button of document.querySelectorAll('[data-collection-tab]'))button.onclick=()=>this.show(button.dataset.collectionTab);
    for(const input of [$('collection-angle'),$('collection-zoom')])input.oninput=()=>this.updateView();
    $('profile-favorite-card').onclick=()=>this.licenseCard();
    $('shop-buy-chest').onclick=()=>this.buyChest();
    $('card-detail-dialog').addEventListener('cancel',event=>{if(this.selling)event.preventDefault();});
    $('card-detail-dialog').addEventListener('close',()=>{
      if(this.detailOpener?.isConnected)return;
      const grid=$('collection-card-items');
      (grid.querySelector('[data-card-id="'+this.detailOpener?.dataset.cardId+'"]')||grid.querySelector('button')||
        document.querySelector('[data-collection-tab="cards"]'))?.focus();
    });
  }
  pendingReceipt(key){
    let receipt=this.receipts.get(key);
    try{receipt??=localStorage.getItem(key);}catch{}
    receipt??=newReceipt();
    this.receipts.set(key,receipt);
    try{localStorage.setItem(key,receipt);}catch{}
    return receipt;
  }
  clearReceipt(key){
    this.receipts.delete(key);
    try{localStorage.removeItem(key);}catch{}
  }
  async open(){
    if(!this.account.require())return;
    this.screen('collection');
    this.show('cars');
  }
  show(tab){
    this.tab=tab;
    $('collection').dataset.tab=tab;
    for(const button of document.querySelectorAll('[data-collection-tab]'))button.setAttribute('aria-pressed',String(button.dataset.collectionTab===tab));
    $('collection-cars').classList.toggle('hidden',tab!=='cars');
    $('collection-cards').classList.toggle('hidden',tab!=='cards');
    if(tab==='cars'){this.renderCars();return;}
    this.loadCards();
  }
  renderCars(){
    const owned=this.cars.filter(car=>this.account.user.cars.includes(car.id));
    const selected=owned.find(car=>car.id===this.selected)||owned[0];
    const roster=$('collection-car-items'),focused=roster.contains(document.activeElement);
    this.selected=selected?.id;
    $('collection-car-name').textContent=selected?selected.brand+' '+selected.name:'Tu garaje está vacío.';
    roster.replaceChildren(...owned.map(car=>{
      const button=element('button',car.code,'dealer-car');button.setAttribute('aria-pressed',String(car===selected));
      button.onclick=()=>{this.selected=car.id;this.renderCars();};
      return button;
    }));
    if(focused)roster.querySelector('[aria-pressed=true]')?.focus();
    if(selected)this.preview(selected);
    this.updateView();
  }
  updateView(){this.view(Number($('collection-angle').value)*Math.PI/180,Number($('collection-zoom').value)/100);}
  async loadCards(){
    $('collection-status').textContent='Cargando colección…';
    try{
      this.renderCards(await this.account.request('/api/collectibles'));
    }catch(error){$('collection-status').textContent=error.message;}
  }
  renderCards(data){
    const grid=$('collection-card-items');
    grid.replaceChildren(...data.owned.flatMap(({id,quantity})=>{
      const card=data.catalog.find(item=>item.id===id);
      return card?[this.tile(card,data,quantity)]:[];
    }));
    $('collection-status').textContent=grid.childElementCount?'':'Consigue tus primeras cartas en la Miscelánea.';
  }
  tile(card,inventory,quantity){
    return cardTile(card,event=>this.showCard(card,event.currentTarget,inventory),quantity);
  }
  showCard(card,opener,inventory){
    const dialog=$('card-detail-dialog'),image=$('card-detail-image');
    this.detailOpener=opener;
    dialog.dataset.tier=card.tier;
    $('card-detail-tier').textContent=tiers[card.tier];
    $('card-detail-title').textContent=card.title;
    image.src=card.image;
    $('card-detail-description').textContent=card.description;
    $('card-detail-status').textContent='';
    this.renderSale(card,inventory);
    dialog.showModal();
    dialog.scrollTop=0;
  }
  renderSale(card,inventory){
    const actions=$('card-detail-actions');
    actions.replaceChildren();
    const quantity=inventory?.owned.find(item=>item.id===card.id)?.quantity;
    if(!quantity)return;
    const price=card.salePrice.toLocaleString('es');
    const sell=element('button','Vender','secondary-button card-sell');
    actions.append(element('span',quantity+' '+(quantity===1?'unidad':'unidades')+' · ◈ '+price+' por unidad'),sell);
    sell.onclick=()=>{
      $('card-detail-status').textContent='';
      const warning=quantity===1&&inventory.favorite===card.id?
        'Esta carta se quitará de tu licencia al vender la última unidad.':'La venta retira una unidad de tu colección.';
      const cancel=element('button','Cancelar','secondary-button');
      const confirm=element('button','Confirmar venta · ◈ '+price,'secondary-button card-sell');
      actions.replaceChildren(element('p',warning,'card-sale-warning'),cancel,confirm);
      cancel.onclick=()=>{this.renderSale(card,inventory);actions.querySelector('button').focus();};
      confirm.onclick=()=>this.sellCard(card,inventory,confirm,cancel);
      cancel.focus();
    };
  }
  async sellCard(card,inventory,confirm,cancel){
    if(this.selling||!this.account.require())return;
    const userId=this.account.user.id,key='touge-card-sale:'+userId+':'+card.id;
    const status=$('card-detail-status'),close=$('card-detail-close');
    this.selling=confirm.disabled=cancel.disabled=close.disabled=true;
    try{
      const receipt=this.pendingReceipt(key);
      const result=await this.account.request('/api/collectibles/sell',{method:'POST',body:JSON.stringify({id:card.id,receipt})});
      this.clearReceipt(key);
      if(this.account.user?.id!==userId)return;
      this.account.accept(result);
      const next={...inventory,owned:result.owned,favorite:result.favorite};
      this.renderCards(next);
      this.renderSale(card,next);
      status.textContent='Venta confirmada · +'+result.coins.toLocaleString('es')+' monedas. Saldo: ◈ '+result.user.coins.toLocaleString('es');
    }catch(error){
      if(error.status>=400&&error.status<500&&error.status!==429)this.clearReceipt(key);
      status.textContent=error.message;
      if(error.status===409){
        this.renderSale(card);
        void this.loadCards();
      }
    }finally{
      this.selling=confirm.disabled=cancel.disabled=close.disabled=false;
      if(!confirm.isConnected)close.focus();
    }
  }
  async licenseCard(){
    const dialog=$('pilot-card-dialog'),title=$('pilot-card-title'),content=$('pilot-card-content');
    title.textContent='Carta favorita';content.textContent='Cargando colección…';
    if(!dialog.open)dialog.showModal();
    try{
      const data=await this.account.request('/api/collectibles');
      if(!dialog.open)return;
      const select=element('select');select.setAttribute('aria-label','Carta favorita');
      select.append(new Option('Sin carta favorita',''),...data.owned.flatMap(({id})=>{
        const card=data.catalog.find(item=>item.id===id);
        return card?[new Option(card.title,id)]:[];
      }));
      select.value=data.favorite||'';
      const status=element('p'),preview=element('div');
      status.setAttribute('role','status');
      const redraw=()=>{const current=data.catalog.find(card=>card.id===select.value);preview.replaceChildren(...(current?[this.tile(current)]:[]));};
      select.onchange=redraw;redraw();
      const save=element('button','Guardar carta favorita','secondary-button');
      save.onclick=async()=>{
        save.disabled=true;
        try{await this.account.request('/api/collectibles/favorite',{method:'PATCH',body:JSON.stringify({id:select.value||null})});status.textContent='Carta favorita guardada.';}
        catch(error){status.textContent=error.message;}
        finally{save.disabled=false;}
      };
      if(data.owned.length)content.replaceChildren(select,preview,save,status);
      else content.textContent='Consigue cartas en la Miscelánea para mostrar una en tu licencia.';
    }catch(error){content.textContent=error.message;}
  }
  async publicLicense(userId){
    const dialog=$('pilot-card-dialog'),title=$('pilot-card-title'),content=$('pilot-card-content');
    title.textContent='Licencia de piloto';content.textContent='Cargando licencia…';
    if(!dialog.open)dialog.showModal();
    try{
      const license=await this.account.request('/api/users/'+encodeURIComponent(userId)+'/license');
      if(!dialog.open)return;
      title.textContent=license.displayName;
      const list=element('ul',null,'pilot-records');
      for(const record of license.records){
        const track=recordRouteName(record.track,t);
        const car=this.cars.find(car=>car.id===record.car)?.code||record.car;
        const time=Math.floor(record.time/60)+':'+(record.time%60).toFixed(3).padStart(6,'0');
        list.append(element('li',[track,car,time,record.night?'noche':'día',record.wet?'lluvia':'seco',record.manual?'MT':'AT',record.source==='online'?'online':'solo'].join(' · ')));
      }
      content.replaceChildren(license.favorite?this.tile(license.favorite):element('p','Sin carta favorita.'),element('h3','Récords'),list);
      if(!list.childElementCount)list.append(element('li','Aún no hay récords verificados.'));
    }catch(error){content.textContent=error.message;}
  }
  async buyChest(){
    const button=$('shop-buy-chest'),status=$('shop-status');
    if(button.disabled||!this.account.require())return;
    const userId=this.account.user.id,storageKey='touge-card-chest:'+userId;
    const receipt=this.pendingReceipt(storageKey);
    button.disabled=true;
    status.textContent='Comprando cofre…';
    try{
      const result=await this.account.request('/api/shop/card-chest',{method:'POST',body:JSON.stringify({receipt})});
      this.clearReceipt(storageKey);
      if(this.account.user?.id!==userId)return;
      this.account.accept(result);
      this.revealChest(result.cards);
      status.textContent='';
    }catch(error){
      if(error.status>=400&&error.status<500&&error.status!==429)this.clearReceipt(storageKey);
      status.textContent=error.message;
    }
    finally{button.disabled=false;}
  }
  revealChest(cards){
    const dialog=$('card-chest-dialog'),title=$('card-chest-title');
    const opening=$('card-chest-opening'),results=$('card-chest-results'),skip=$('card-chest-skip');
    const tiles=cards.map((card,index)=>{
      const tile=this.tile(card);
      tile.querySelector('img').loading='eager';
      tile.style.setProperty('--reveal-delay',index*130+'ms');
      return tile;
    });
    results.replaceChildren(...(tiles.length?tiles:[element('p','Estas cartas ya no figuran en el catálogo.')]));
    results.hidden=true;
    opening.hidden=false;
    title.textContent='Abriendo cofre';
    const reveal=()=>{
      if(!dialog.open||skip.onclick!==skipReveal||opening.hidden)return;
      const focusResults=document.activeElement===skip;
      opening.hidden=true;
      results.hidden=false;
      title.textContent='Cartas obtenidas';
      if(focusResults)(tiles[0]||dialog.querySelector('.close-button')).focus();
    };
    dialog.showModal();
    dialog.scrollTop=0;
    const animations=opening.getAnimations({subtree:true});
    const stopCue=animations.length?this.chestCue?.():null;
    dialog.addEventListener('close',()=>stopCue?.(),{once:true});
    const skipReveal=()=>{stopCue?.();reveal();};
    skip.onclick=skipReveal;
    Promise.allSettled(animations.map(animation=>animation.finished)).then(reveal);
  }
}
