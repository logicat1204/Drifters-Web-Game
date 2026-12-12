import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {WebSocket} from 'ws';
import {Store} from '../server/store.mjs';
import {Accounts} from '../server/accounts.mjs';
import {DesktopProfiles} from '../desktop/profiles.mjs';
import {attachDesktopOnline} from '../desktop/online-bridge.mjs';
import {attachOnline} from '../server/online.mjs';

async function fixture(t,desktopOptions){
  const store=new Store(':memory:'),accounts=new Accounts(store);
  if(desktopOptions)accounts.desktop=new DesktopProfiles(store,desktopOptions);
  let online;
  const server=createServer(async(req,res)=>{
    if(accounts.desktop&&!accounts.desktop.allows(req)){res.writeHead(403).end();return;}
    if(!await accounts.handle(req,res,new URL(req.url,'http://localhost'),online))res.writeHead(404).end();
  });
  const bridge=desktopOptions?attachDesktopOnline(server,accounts,accounts.desktop):null;
  if(!bridge)online=attachOnline(server,{accounts,store});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{bridge?.close();for(const ws of online?.wss.clients||[])ws.terminate();await new Promise(resolve=>server.close(resolve));store.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='',csrf='';
  async function request(name,method='GET',data,expected=200){
    const response=await fetch(origin+'/api/'+name,{method,body:data===undefined?undefined:JSON.stringify(data),
      headers:{Origin:origin,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json',
        ...(accounts.desktop?{'X-Touge-Desktop':accounts.desktop.secret}:{})}});
    const json=await response.json();
    assert.equal(response.status,expected,JSON.stringify(json));
    const session=response.headers.getSetCookie()[0];
    if(session)cookie=session.split(';')[0];
    if(json.csrf)csrf=json.csrf;
    return json;
  }
  const socket=()=>new WebSocket(origin.replace('http','ws')+'/online',{origin,
    headers:{Cookie:cookie,...(accounts.desktop?{'X-Touge-Desktop':accounts.desktop.secret}:{})}});
  return {origin,store,accounts,request,socket};
}

test('desktop plays offline, links cloud, syncs after saving and restores the same private progress',async t=>{
  const remote=await fixture(t);
  function connection(){
    let token,remembered,online=true;
    return {options:{
      origin:remote.origin,token:()=>token,setToken:(value,remember)=>{token=value;remembered=remember;},
      clearToken:()=>{token=null;},
      fetcher:(...args)=>online?fetch(...args):Promise.reject(Error('offline'))
    },connected:()=>remembered,network:state=>{online=state;}};
  }
  const first=connection(),pc=await fixture(t,first.options);
  const secret=pc.accounts.desktop;
  assert.equal((await fetch(pc.origin+'/api/desktop/status')).status,403);
  const {user}=await pc.request('desktop/offline','POST',{username:'LocalPista'});
  assert.equal(user.hasEmail,false);
  await pc.request('profile','PATCH',{complete:true,defaultCar:'rx7'});
  await pc.request('desktop/online','POST',{},401);

  const auth={mode:'register',username:'CloudPista',email:'pilot@example.test',password:'CloudTest123',remember:true};
  const linked=await pc.request('desktop/connect','POST',auth);
  assert.equal(linked.user.id,user.id);
  assert.equal(first.connected(),true);
  // The initial backup is asynchronous. Let it settle before testing the next write.
  while(secret.syncing)await new Promise(resolve=>setTimeout(resolve,10));
  const link=secret.link(user.id);
  assert.ok(link.revision>0);
  assert.equal(remote.store.user(link.account_id).coins,0);
  assert.equal((await pc.request('desktop/online','POST',{})).ready,true);
  assert.equal(remote.store.user(link.account_id).onboarded,false);
  const ws=pc.socket();
  ws.on('error',()=>{});
  try{
    const room=await new Promise((resolve,reject)=>{
      ws.on('error',reject);
      ws.on('message',raw=>{
        const message=JSON.parse(raw);
        if(message.type==='hello')ws.send(JSON.stringify({type:'create',public:true}));
        if(message.type==='room')resolve(message);
        if(message.type==='error')reject(Error(message.message));
      });
    });
    assert.equal(room.players[0].car,'rx7');
    assert.equal(room.players[0].name,'LocalPista');
    assert.equal((await pc.request('rooms')).rooms[0].code,room.code);
    await pc.request('profile','PATCH',{displayName:'Piloto local'});
    const updated=new Promise((resolve,reject)=>{
      ws.once('message',raw=>{
        const message=JSON.parse(raw);
        if(message.type==='room')resolve(message);
        else reject(Error(message.message||message.type));
      });
    });
    ws.send(JSON.stringify({type:'profile'}));
    assert.equal((await updated).players[0].name,'Piloto local');
  }finally{ws.terminate();}

  first.network(false);
  pc.store.db.prepare('UPDATE wallets SET balance=4000 WHERE user_id=?').run(user.id);
  await secret.sync();
  assert.equal(pc.store.user(user.id).coins,4000);
  assert.equal((await pc.request('desktop/status')).saved,true);
  first.network(true);
  await secret.sync();
  assert.ok(secret.link(user.id).revision>link.revision);
  assert.equal(remote.store.user(link.account_id).coins,0);

  const second=connection(),other=await fixture(t,second.options);
  const restored=await other.request('desktop/connect','POST',{...auth,mode:'login',remember:false});
  assert.equal(second.connected(),false);
  assert.notEqual(restored.user.id,user.id);
  assert.equal(restored.user.coins,4000);
  assert.deepEqual(restored.user.cars,['rx7']);
  while(other.accounts.desktop.syncing)await new Promise(resolve=>setTimeout(resolve,10));
  other.store.db.prepare('UPDATE wallets SET balance=4150 WHERE user_id=?').run(restored.user.id);
  await other.accounts.desktop.sync();
  pc.store.db.prepare('UPDATE wallets SET balance=4200 WHERE user_id=?').run(user.id);
  await secret.sync();
  assert.equal((await pc.request('desktop/status')).conflict,true);
  assert.equal(pc.store.user(user.id).coins,4200);
  await pc.request('desktop/resolve','POST',{choice:'cloud'});
  assert.equal(pc.store.user(user.id).coins,4150);
  assert.equal(pc.store.db.prepare('SELECT COUNT(*) AS count FROM desktop_save_history').get().count,1);
  remote.store.creditOnline(link.account_id,60,'online-direct','test-race');
  assert.equal((await pc.request('desktop/progress','POST',{})).user.coins,4210);
  assert.equal((await pc.request('desktop/progress','POST',{})).user.coins,4210);
  await pc.request('desktop/disconnect','POST',{});
  assert.equal((await pc.request('session')).user.id,user.id);
  await pc.request('desktop/online','POST',{},401);
});
