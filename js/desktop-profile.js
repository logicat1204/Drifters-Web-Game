import {ALL_CARS} from './sim.mjs';
import {t} from './i18n.js';
const $=id=>document.getElementById(id);

export class DesktopProfile {
  constructor(account){
    this.account=account;
    $('desktop-offline-open').onclick=()=>$('desktop-offline-dialog').showModal();
    $('desktop-offline-form').onsubmit=event=>{
      event.preventDefault();
      void this.submit('offline',{username:$('desktop-offline-name').value});
    };
    $('desktop-link-open').onclick=()=>this.openLink();
    $('desktop-cloud-disconnect').onclick=()=>void this.submit('disconnect',{});
    $('desktop-cloud-mode').onchange=()=>this.renderLinkMode();
    $('desktop-connect-form').onsubmit=event=>{
      event.preventDefault();
      void this.submit('connect',{
        mode:$('desktop-cloud-mode').value,email:$('desktop-cloud-email').value,
        username:$('desktop-cloud-name').value,password:$('desktop-cloud-password').value,
        remember:$('desktop-cloud-remember').checked
      });
    };
    for(const button of document.querySelectorAll('[data-save-choice]')){
      button.onclick=()=>{
        const cloud=button.dataset.saveChoice==='cloud';
        if(!window.confirm(cloud?'¿Usar la partida de la nube en este equipo? Se archivará la partida local.':'¿Subir la partida de este equipo? Se archivará la versión de la nube en este equipo.'))return;
        void this.submit('resolve',{choice:button.dataset.saveChoice});
      };
    }
  }
  update(){
    const {desktop,user}=this.account;
    if(this.account.offlineEdition){
      const button=$('desktop-link-open');
      button.textContent=t('Cambiar perfil');
      button.classList.toggle('hidden',!user?.onboarded);
      button.onclick=()=>void this.openProfiles();
      $('account-logout').textContent=t('Cambiar perfil');
      $('account-logout').onclick=()=>void this.openProfiles();
      document.body.classList.add('offline-edition');
      const online=document.querySelector('[data-play-mode="online"]');
      online.querySelector('small').textContent=t('Próximamente…');
      return;
    }
    $('desktop-offline-open').classList.toggle('hidden',!desktop);
    $('desktop-link-open').classList.toggle('hidden',!desktop||!user?.onboarded);
    if(!desktop||!user){
      clearInterval(this.timer);
      this.timer=null;
      return;
    }
    if(!this.timer)this.timer=setInterval(()=>void this.refresh(),5000);
    void this.refresh();
  }
  async openProfiles(){
    const dialog=$('local-profiles'),form=$('local-profile-form'),status=$('local-profile-status'),list=$('local-profile-list');
    const canClose=!!this.account.user;
    $('local-profile-back').classList.toggle('hidden',!canClose);
    $('local-profile-back').onclick=()=>dialog.close();
    dialog.oncancel=event=>{if(!canClose||this.busy)event.preventDefault();};
    $('local-profile-new').onclick=()=>{form.classList.remove('hidden');$('local-profile-name').focus();};
    form.onsubmit=event=>{event.preventDefault();void this.selectProfile({name:$('local-profile-name').value});};
    form.reset();form.classList.add('hidden');list.replaceChildren();status.textContent=t('Cargando perfiles…');
    if(!dialog.open)dialog.showModal();
    try{
      const {profiles}=await this.account.request('/api/desktop/profiles');
      for(const pilot of profiles){
        const button=document.createElement('button'),name=document.createElement('strong'),details=document.createElement('small');
        button.type='button';button.className='secondary-button';name.translate=false;name.textContent=pilot.name;
        details.textContent=pilot.onboarded?`${ALL_CARS.find(car=>car.id===pilot.car)?.code||''} · ◈ ${pilot.coins}`:t('Licencia pendiente');
        button.append(name,details);button.onclick=()=>void this.selectProfile({id:pilot.id});list.append(button);
      }
      status.textContent=profiles.length?'':t('Crea un perfil para empezar.');
      if(dialog.open&&form.classList.contains('hidden')&&document.activeElement===$('local-profile-new'))
        list.querySelector('button')?.focus();
    }catch(error){status.textContent=t(error.message);}
  }
  async selectProfile(data){
    if(this.busy)return;
    const dialog=$('local-profiles');
    this.busy=true;dialog.inert=true;
    try{
      const session=await this.account.request('/api/desktop/profiles',{method:'POST',body:JSON.stringify(data)});
      dialog.close();this.account.close(true);this.account.accept(session);
    }catch(error){$('local-profile-status').textContent=t(error.message);}
    finally{dialog.inert=false;this.busy=false;}
  }
  async refresh(){
    const id=this.account.user?.id;
    if(!id)return;
    try{
      const state=await this.account.request('/api/desktop/status');
      if(id!==this.account.user?.id)return;
      this.state=state;
      $('desktop-conflict').classList.toggle('hidden',!state.conflict);
      $('desktop-cloud-disconnect').classList.toggle('hidden',!state.signedIn);
      $('desktop-sync-status').textContent=state.conflict?'Hay dos versiones de la partida. Elige cuál seguir usando.':
        !state.configured?'Falta configurar la dirección del servidor online.':
        state.error||(state.linked?(state.signedIn?(state.saved?'Partida respaldada en la nube.':'Esperando el primer respaldo…'):'Inicia sesión online para reanudar el respaldo.'):'Inicia sesión o crea una cuenta para respaldar esta partida y jugar online.');
    }catch{}
  }
  renderLinkMode(){
    const registering=$('desktop-cloud-mode').value==='register',field=$('desktop-cloud-name');
    $('desktop-cloud-name-row').classList.toggle('hidden',!registering);
    field.required=registering;
    field.disabled=!registering;
    $('desktop-cloud-password').autocomplete=registering?'new-password':'current-password';
  }
  openLink(){
    const dialog=$('desktop-cloud-dialog');
    $('desktop-cloud-name').value=this.account.user?.username||'';
    $('desktop-cloud-password').value='';
    $('desktop-connect-status').textContent='';
    this.renderLinkMode();
    if(!dialog.open)dialog.showModal();
    void this.refresh();
  }
  async submit(kind,body){
    if(this.busy)return;
    this.busy=true;
    const offline=kind==='offline',dialog=$(offline?'desktop-offline-dialog':'desktop-cloud-dialog');
    const status=$(offline?'desktop-offline-status':'desktop-connect-status');
    status.textContent=offline?'Abriendo perfil…':'Guardando cambios…';
    const form=dialog.querySelector('form');
    form.inert=true;
    try{
      const result=await this.account.request('/api/desktop/'+kind,{method:'POST',body:JSON.stringify(body)});
      if(result.user)this.account.accept(result);
      if(kind==='resolve'){
        // The restored snapshot can change the loadout and even the onboarding state.
        location.reload();
        return;
      }
      dialog.close();
      void this.refresh();
    }catch(error){status.textContent=error.message;}
    finally{form.inert=false;this.busy=false;$('desktop-cloud-password').value='';}
  }
  async openOnline(onReady){
    try{
      await this.account.request('/api/desktop/online',{method:'POST',body:'{}'});
      onReady();
    }catch(error){
      this.account.callbacks.onError?.(error.message);
    }
  }
}
