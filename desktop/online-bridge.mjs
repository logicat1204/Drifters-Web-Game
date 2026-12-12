import {WebSocket,WebSocketServer} from 'ws';
import {sameOrigin} from '../server/origin.mjs';

const MAX_BACKLOG=256*1024;

function forward(from,to,{map,after}={}){
  from.on('message',(data,binary)=>{
    if(to.readyState!==WebSocket.OPEN)return;
    if(to.bufferedAmount>MAX_BACKLOG){to.terminate();return;}
    to.send(!binary&&map?map(data):data,{binary});
    after?.(data);
  });
  from.on('close',(code,reason)=>{
    if(to.readyState!==WebSocket.OPEN)return;
    if(code===1005)to.close();
    else to.close(code===1006||code===1015?1011:code,reason);
  });
  from.on('error',()=>to.terminate());
}

export function attachDesktopOnline(server,accounts,profiles){
  const local=new WebSocketServer({noServer:true,maxPayload:4600,perMessageDeflate:false});
  const connections=new Map();
  profiles.disconnectOnline=id=>{for(const [ws,userId] of connections)if(userId===id)ws.terminate();};
  server.on('upgrade',async(req,socket,head)=>{
    const reject=status=>{if(!socket.destroyed)socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);};
    if(req.url!=='/online')return reject('404 Not Found');
    if(!profiles.allows(req)||!sameOrigin(req))return reject('403 Forbidden');
    socket.on('error',()=>{});
    let session,user;
    try{
      ({user}=await accounts.require(req,true));
      session=await profiles.sessionFor(user);
    }catch(error){return reject(error.status===401?'401 Unauthorized':error.status===403?'403 Forbidden':'503 Service Unavailable');}
    if(socket.destroyed)return;
    const target=new URL('/online',profiles.origin);
    target.protocol=target.protocol==='https:'?'wss:':'ws:';
    const upstream=new WebSocket(target,{origin:profiles.origin,handshakeTimeout:6500,perMessageDeflate:false,
      headers:{Cookie:'touge_session='+session.token,'X-Touge-Loadout':profiles.localLoadout(user)},maxPayload:256*1024});
    upstream.on('error',()=>reject('502 Bad Gateway'));
    socket.once('close',()=>upstream.terminate());
    upstream.once('open',()=>{
      if(socket.destroyed){upstream.terminate();return;}
      local.handleUpgrade(req,socket,head,ws=>{
        connections.set(ws,user.id);
        ws.once('close',()=>connections.delete(ws));
        forward(ws,upstream,{map:data=>{
          if(!/^\{"type":"(?:profile|create|join|ranked-queue)"/.test(data.toString('utf8',0,24)))return data;
          try{
            const message=JSON.parse(data);
            const pilot=profiles.store.user(user.id);
            if(pilot?.onboarded)message.localLoadout=profiles.localLoadout(pilot);
            return JSON.stringify(message);
          }catch{return data;}
        }});
        forward(upstream,ws,{after:data=>{
          if(!data.toString('utf8',0,17).startsWith('{"type":"results"'))return;
          const collect=()=>void profiles.pullProgress(user,session).catch(()=>{});
          collect();
          setTimeout(collect,3000).unref();
        }});
      });
    });
  });
  return {close(){for(const ws of local.clients)ws.terminate();local.close();}};
}
