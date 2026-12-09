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
  async refresh(){
    const id=this.account.user?.id;
    if(!id)return;
    try{
      const state=await this.account.request('/api/desktop/status');
      if(id!==this.account.user?.id)return;
      this.state=state;
      $('desktop-conflict').classList.toggle('hidden',!state.conflict);
      $('desktop-link-open').textContent=state.linked?'Guardado en la nube':'Vincular cuenta online';
      $('desktop-sync-status').textContent=state.conflict?'Hay dos versiones de la partida. Elige cuál seguir usando.':
        state.error||(state.linked?(state.signedIn?(state.saved?'Partida respaldada en la nube.':'Esperando el primer respaldo…'):'Inicia sesión online para reanudar el respaldo.'):'Vincula una cuenta para respaldar tu partida y jugar online.');
    }catch{}
  }
  renderLinkMode(){
    const registering=$('desktop-cloud-mode').value==='register',field=$('desktop-cloud-name');
    $('desktop-cloud-name-row').classList.toggle('hidden',!registering);
    field.required=registering;
    field.disabled=!registering;
    $('desktop-cloud-password').autocomplete=registering?'new-password':'current-password';
  }
  openLink(enterOnline=false){
    this.enterOnline=enterOnline;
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
      if(kind==='connect'&&this.enterOnline)await this.openOnline();
    }catch(error){status.textContent=error.message;}
    finally{form.inert=false;this.busy=false;$('desktop-cloud-password').value='';}
  }
  async openOnline(){
    try{
      await this.account.request('/api/desktop/online',{method:'POST',body:'{}'});
    }catch(error){
      this.openLink(true);
      $('desktop-connect-status').textContent=error.message;
    }
  }
}
