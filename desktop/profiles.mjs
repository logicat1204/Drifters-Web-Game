import {randomBytes} from 'node:crypto';
import {fail,json,jsonBody} from '../server/accounts.mjs';
import {sameOrigin} from '../server/origin.mjs';
import {username} from '../server/store.mjs';
import {saveDigest} from '../server/cloud-save.mjs';
import {exportSave,restoreSave,importOnlineProgress} from './offline-save.mjs';
import {STARTER_CARS} from '../js/sim.mjs';

export class DesktopProfiles {
  constructor(store,{origin,offlineEdition=false,token,setToken,clearToken,fetcher=fetch}){
    Object.assign(this,{store,origin,offlineEdition,token,setToken,clearToken,fetcher});
    this.db=store.db;
    this.secret=randomBytes(32).toString('hex');
    this.db.exec(`CREATE TABLE IF NOT EXISTS desktop_links(
      user_id TEXT PRIMARY KEY REFERENCES users(id),account_id TEXT NOT NULL UNIQUE,
      revision INTEGER NOT NULL,digest TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS desktop_save_history(
        user_id TEXT NOT NULL REFERENCES users(id),source TEXT NOT NULL,created_at INTEGER NOT NULL,data TEXT NOT NULL);`);
  }
  allows(req){return req.headers['x-touge-desktop']===this.secret;}
  link(userId){return this.db.prepare('SELECT * FROM desktop_links WHERE user_id=?').get(userId);}
  start(){if(this.offlineEdition)return;this.timer=setInterval(()=>void this.sync(),8000);this.timer.unref();}
  close(){clearInterval(this.timer);clearTimeout(this.queuedSync);}
  scheduleSync(){
    if(!this.origin||!this.activeId||this.queuedSync)return;
    this.queuedSync=setTimeout(()=>{this.queuedSync=null;void this.sync();},250);
    this.queuedSync.unref();
  }
  async cloud(path,{session,method='GET',body,loadout}={}){
    if(!this.origin)throw fail('Configura la dirección del servidor online para usar esta función.',503);
    let response;
    try{
      response=await this.fetcher(this.origin+path,{method,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',
        signal:AbortSignal.timeout(45000),headers:{
          Origin:this.origin,
          ...(body===undefined?{}:{'Content-Type':'application/json'}),
          ...(loadout?{'X-Touge-Loadout':loadout}:{}),
          ...(session?{Cookie:'touge_session='+session.token,'X-CSRF-Token':session.csrf||''}:{})
        }});
    }catch{throw fail('El servidor online no está disponible. Tu partida está guardada en este equipo.',503);}
    let data;
    try{data=await response.json();}
    catch{throw fail('El servidor online no respondió. Tu partida está guardada en este equipo.',503);}
    if(!response.ok)throw fail(data.error||'No se pudo conectar con la cuenta online.',response.status);
    return {data,response};
  }
  async onlineSession(refresh=false){
    if(!this.origin)throw fail('Configura la dirección del servidor online para usar esta función.',503);
    const token=await this.token();
    if(!token)throw fail('Inicia sesión online para sincronizar o jugar por internet.',401);
    if(!refresh&&this.remoteSession?.token===token)return this.remoteSession;
    const {data}=await this.cloud('/api/session',{session:{token}});
    if(!data.user?.hasEmail)throw fail('Inicia sesión con el correo de tu cuenta online.',401);
    return this.remoteSession={token,csrf:data.csrf,user:data.user};
  }
  async sessionFor(user,refresh=false){
    if(!user?.onboarded)throw fail('Completa tu licencia local para jugar online.',403);
    const session=await this.onlineSession(refresh);
    if(this.link(user.id)?.account_id!==session.user.id)throw fail('Inicia sesión online con la cuenta vinculada a este perfil.',401);
    return session;
  }
  localLoadout(user){
    const starters=this.db.prepare('SELECT car_id FROM owned_cars WHERE user_id=? ORDER BY acquired_at,rowid').all(user.id);
    return Buffer.from(JSON.stringify({
      name:user.displayName,car:user.defaultCar,starter:starters.find(row=>STARTER_CARS.some(car=>car.id===row.car_id))?.car_id,
      build:user.garage[user.defaultCar]?.build,focus:user.focusType,focusEnabled:user.focusUnlocked.includes(user.focusType)
    })).toString('base64url');
  }
  async pullProgress(user,session){
    const {data}=await this.cloud('/api/online/progress',{session});
    if(importOnlineProgress(this.db,user.id,data))void this.sync();
    return this.store.user(user.id);
  }
  async proxyOnline(accounts,req,res,path){
    if(path==='/api/online'&&req.method==='GET'){
      json(res,200,{online:!!this.origin,publicUrl:this.origin});return true;
    }
    const method=path==='/api/ranked'?'POST':'GET';
    if(req.method!==method||!sameOrigin(req))throw fail('Operación online inválida.',403);
    const {user}=await accounts.require(req,true);
    const session=await this.sessionFor(user);
    const {data}=await this.cloud(path,{session,method,loadout:this.localLoadout(user),...(method==='POST'?{body:{}}:{})});
    if(path==='/api/ranked'){
      const local=await this.pullProgress(user,session);
      data.coins=local.coins;
      data.goldenKeys=this.store.goldenKeys(user.id);
    }
    json(res,200,data);
    return true;
  }
  async proxyPortrait(req,res,url){
    if(!this.origin)throw fail('Piloto inexistente.',404);
    const remote=await this.fetcher(this.origin+url.pathname+url.search,{method:req.method,redirect:'error',signal:AbortSignal.timeout(8000)});
    const type=remote.headers.get('content-type')||'';
    if(!remote.ok||!/^image\/(png|jpeg|webp|svg\+xml)$/.test(type))throw fail('Retrato no disponible.',404);
    const bytes=req.method==='HEAD'?undefined:Buffer.from(await remote.arrayBuffer());
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'private, max-age=60','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'"});
    res.end(bytes);
    return true;
  }
  async localPilot(value,{fresh=false}={}){
    const name=username(value.trim());
    const existing=this.db.prepare('SELECT id FROM users WHERE username=?').get(name);
    if(existing&&!fresh)return this.store.user(existing.id);
    const localName=existing?name.slice(0,16)+randomBytes(4).toString('hex'):name;
    return this.store.register(localName,randomBytes(24).toString('hex'));
  }
  async localSession(accounts,req,res,user){
    this.activeId=user.id;
    const existing=await accounts.session(req);
    const session=existing?.user.id===user.id?existing:this.store.createSession(user.id);
    if(this.offlineEdition&&existing?.token&&existing.token!==session.token)this.store.logout(existing.token);
    accounts.cookie(req,res,session.token,!this.offlineEdition);
    json(res,200,{user,csrf:session.csrf,desktop:true,offlineEdition:this.offlineEdition});
  }
  async connect(accounts,req,res,{mode,email,password,username:name,remember}){
    if(this.connecting)throw fail('Ya se está conectando una cuenta online.',409);
    this.connecting=true;
    try{
      const local=(await accounts.session(req))?.user;
      const route=mode==='register'?'/api/register':'/api/login';
      const {data,response}=await this.cloud(route,{method:'POST',body:{email,password,username:name,remember:remember===true}});
      const token=/^touge_session=([a-f0-9]{64})(?:;|$)/.exec(response.headers.getSetCookie()[0]||'')?.[1];
      if(!token||!data.user?.hasEmail)throw fail('Necesitas una cuenta online con correo.',403);
      const session={token,csrf:data.csrf,user:data.user};
      const bound=this.db.prepare('SELECT * FROM desktop_links WHERE account_id=?').get(data.user.id);
      if(local&&(bound&&bound.user_id!==local.id||this.link(local.id)?.account_id&&this.link(local.id).account_id!==data.user.id)){
        throw fail('Ese perfil local y esa cuenta ya tienen otro vínculo. Cambia de perfil para continuar.',409);
      }
      const {data:{save}}=await this.cloud('/api/cloud-save',{session});
      let pilot=local||(bound?this.store.user(bound.user_id):await this.localPilot(data.user.username,{fresh:true}));
      if(!bound){
        let revision=save?-1:0,digest='';
        if(save&&!local){
          await restoreSave(this.db,pilot.id,save.data);
          pilot=this.store.user(pilot.id);
          revision=save.revision;
          digest=saveDigest(await exportSave(this.db,pilot.id));
        }
        this.db.prepare('INSERT INTO desktop_links VALUES(?,?,?,?)').run(pilot.id,data.user.id,revision,digest);
      }else if(save&&save.revision!==bound.revision&&bound.revision>=0){
        if(saveDigest(await exportSave(this.db,pilot.id))===bound.digest){
          await restoreSave(this.db,pilot.id,save.data);
          pilot=this.store.user(pilot.id);
          this.db.prepare('UPDATE desktop_links SET revision=?,digest=? WHERE user_id=?')
            .run(save.revision,saveDigest(await exportSave(this.db,pilot.id)),pilot.id);
        }else{
          this.db.prepare('UPDATE desktop_links SET revision=-1 WHERE user_id=?').run(pilot.id);
        }
      }
      await this.setToken(token,remember===true);
      this.remoteSession=session;
      this.lastError='';
      this.checked=null;
      await this.localSession(accounts,req,res,pilot);
    }finally{this.connecting=false;}
    void this.sync();
  }
  async status(user){
    if(!user)return {configured:!!this.origin,linked:false};
    if(this.activeId!==user.id){this.activeId=user.id;this.lastError='';}
    const link=this.link(user.id);
    const token=link&&await this.token();
    const signedIn=!!token&&(this.remoteSession?.token!==token||this.remoteSession.user.id===link.account_id);
    return {configured:!!this.origin,linked:!!link,signedIn,conflict:link?.revision===-1,
      saved:!!link?.digest,error:this.lastError||''};
  }
  async sync(){
    if(this.syncing||this.connecting||!this.activeId)return;
    const link=this.link(this.activeId),changes=this.db.prepare('SELECT total_changes() AS count').get().count;
    if(!link||link.revision===-1||this.checked?.id===link.user_id&&this.checked.changes===changes)return;
    this.syncing=true;
    try{
      const session=await this.onlineSession();
      if(session.user.id!==link.account_id)throw fail('Inicia sesión en la cuenta vinculada a esta partida.',401);
      if(this.checked?.id!==link.user_id&&this.store.user(link.user_id).onboarded){
        await this.pullProgress({id:link.user_id},session);
      }
      const data=await exportSave(this.db,link.user_id),digest=saveDigest(data);
      if(digest!==link.digest){
        const {data:result}=await this.cloud('/api/cloud-save',{session,method:'PUT',body:{revision:link.revision,data}});
        this.db.prepare('UPDATE desktop_links SET revision=?,digest=? WHERE user_id=?').run(result.revision,result.digest,link.user_id);
      }
      this.checked={id:link.user_id,changes};
      this.lastError='';
    }catch(error){
      if(error.status===409)this.db.prepare('UPDATE desktop_links SET revision=-1 WHERE user_id=?').run(link.user_id);
      if(error.status===401){this.remoteSession=null;this.checked={id:link.user_id,changes};}
      this.lastError=error.message;
    }finally{this.syncing=false;}
  }
  async resolve(user,choice){
    if(this.connecting||this.syncing)throw fail('Espera a que termine el guardado.',409);
    const link=this.link(user.id);
    if(link?.revision!==-1||!['local','cloud'].includes(choice))throw fail('No hay un conflicto pendiente.');
    this.connecting=true;
    try{
      const session=await this.onlineSession();
      if(session.user.id!==link.account_id)throw fail('Inicia sesión en la cuenta vinculada.',401);
      const {data:{save}}=await this.cloud('/api/cloud-save',{session});
      if(!save)throw fail('El guardado de la nube ya no está disponible.',404);
      const local=await exportSave(this.db,user.id);
      const archive=this.db.prepare('INSERT INTO desktop_save_history VALUES(?,?,?,?)');
      let revision=save.revision,digest;
      if(choice==='cloud'){
        archive.run(user.id,'local',Date.now(),local);
        await restoreSave(this.db,user.id,save.data);
        digest=saveDigest(await exportSave(this.db,user.id));
      }else{
        archive.run(user.id,'cloud',Date.now(),save.data);
        const result=await this.cloud('/api/cloud-save',{session,method:'PUT',body:{revision,data:local}});
        ({revision,digest}=result.data);
      }
      this.db.prepare('UPDATE desktop_links SET revision=?,digest=? WHERE user_id=?').run(revision,digest,user.id);
      this.lastError='';
      this.checked=null;
    }finally{this.connecting=false;}
  }
  async signOut(){
    const session=this.remoteSession;
    this.disconnectOnline?.(this.activeId);
    this.activeId=null;
    this.remoteSession=null;
    this.checked=null;
    this.lastError='';
    await this.clearToken();
    if(session)void this.cloud('/api/logout',{session,method:'POST',body:{}}).catch(()=>{});
  }
  async handle(accounts,req,res,path){
    if(this.offlineEdition){
      if(path==='/api/desktop/profiles'&&req.method==='GET'){
        const profiles=this.db.prepare(`SELECT users.id,users.username,profiles.display_name AS name,profiles.default_car AS car,
          profiles.onboarded, wallets.balance AS coins FROM users JOIN profiles ON profiles.user_id=users.id
          JOIN wallets ON wallets.user_id=users.id ORDER BY profiles.onboarded DESC,users.username COLLATE NOCASE`).all();
        json(res,200,{profiles});return true;
      }
      if(path==='/api/desktop/profiles'&&req.method==='POST'&&sameOrigin(req)){
        const {id,name}=await jsonBody(req);
        let pilot;
        if(typeof id==='string'){
          pilot=this.store.user(id);
          if(!pilot)throw fail('Perfil local inexistente.',404);
        }else{
          const handle=username(typeof name==='string'?name.trim():'');
          if(!this.store.available(handle))throw fail('Ese nombre de usuario ya está ocupado.',409);
          pilot=await this.localPilot(handle,{fresh:true});
        }
        await this.localSession(accounts,req,res,pilot);return true;
      }
      throw fail('Próximamente…',404);
    }
    if(path==='/api/desktop/status'&&req.method==='GET'){
      const session=await accounts.session(req);
      json(res,200,await this.status(session?.user));return true;
    }
    if(req.method!=='POST'||!sameOrigin(req))throw fail('Operación local inválida.',403);
    const data=await jsonBody(req);
    if(path==='/api/desktop/offline'){
      const pilot=await this.localPilot(typeof data.username==='string'?data.username:'');
      await this.localSession(accounts,req,res,pilot);return true;
    }
    if(path==='/api/desktop/connect'){await this.connect(accounts,req,res,data);return true;}
    const {user}=await accounts.require(req);
    if(path==='/api/desktop/online'){
      const session=await this.sessionFor(user,true);
      // Cloud receipts supplement the SQLite profile and can also arrive after a reconnect.
      void this.pullProgress(user,session).catch(()=>{});
      json(res,200,{ready:true});
      return true;
    }
    if(path==='/api/desktop/progress'){
      json(res,200,{user:await this.pullProgress(user,await this.sessionFor(user))});return true;
    }
    if(path==='/api/desktop/disconnect'){await this.signOut();json(res,200,{ok:true});return true;}
    if(path==='/api/desktop/resolve'){await this.resolve(user,data.choice);json(res,200,{ok:true});return true;}
    throw fail('Operación local inválida.',404);
  }
}
