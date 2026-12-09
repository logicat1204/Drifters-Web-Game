import {app,BrowserWindow,Menu,dialog,session} from 'electron';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {DesktopProfiles} from './profiles.mjs';

app.setName('TOUGE After Hours');
if(process.env.TOUGE_USER_DATA_DIR){
  const dir=path.resolve(process.env.TOUGE_USER_DATA_DIR);
  mkdirSync(dir,{recursive:true});
  app.setPath('userData',dir);
}
const cloudOrigin=new URL(process.env.TOUGE_ONLINE_URL||'https://drifters-web-game.onrender.com').origin;
let window,profiles,server,localUrl;

if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(window?.isMinimized())window.restore();window?.focus();});
  app.whenReady().then(start).catch(error=>{
    console.error(error);
    dialog.showErrorBox('TOUGE After Hours',error.message);
    app.quit();
  });
}

async function start(){
  if(!cloudOrigin.startsWith('https://'))throw Error('El servidor online debe usar HTTPS.');
  process.env.TOUGE_DESKTOP='1';
  process.env.DB_BACKEND='sqlite';
  process.env.DB_PATH=path.join(app.getPath('userData'),'touge.sqlite');
  const game=await import('../server.mjs');
  server=game.server;
  const browserSession=session.fromPartition('persist:touge-game');
  const name='touge_session';
  profiles=new DesktopProfiles(game.store,{
    origin:cloudOrigin,
    token:async()=>(await browserSession.cookies.get({url:cloudOrigin,name}))[0]?.value,
    setToken:async(value,remember)=>{
      await browserSession.cookies.set({url:cloudOrigin,name,value,path:'/',httpOnly:true,secure:true,sameSite:'lax',
        ...(remember?{expirationDate:Date.now()/1000+30*86400}:{})});
      await browserSession.cookies.flushStore();
    },
    clearToken:()=>browserSession.cookies.remove(cloudOrigin,name),
    openOnline:()=>void window.loadURL(cloudOrigin+'/?desktop-online=1').catch(()=>dialog.showErrorBox('Juego online','No se pudo abrir el servidor. Vuelve a tu partida local desde el menú Juego.'))
  });
  game.accounts.desktop=profiles;
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(41734,'127.0.0.1',()=>{server.off('error',reject);resolve();});
  });
  localUrl='http://127.0.0.1:'+server.address().port;
  browserSession.webRequest.onBeforeSendHeaders({urls:[localUrl+'/*']},(details,callback)=>{
    callback({requestHeaders:{...details.requestHeaders,'X-Touge-Desktop':profiles.secret}});
  });
  window=new BrowserWindow({width:1366,height:850,minWidth:640,minHeight:460,backgroundColor:'#0c141c',
    webPreferences:{session:browserSession,nodeIntegration:false,contextIsolation:true,sandbox:true}});
  const allowed=url=>{try{return [localUrl,cloudOrigin].includes(new URL(url).origin);}catch{return false;}};
  for(const event of ['will-navigate','will-redirect','will-frame-navigate']){
    window.webContents.on(event,(request,url)=>{if(!allowed(typeof url==='string'?url:request.url))request.preventDefault();});
  }
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Juego',submenu:[{label:'Volver a la partida local',click:()=>void window.loadURL(localUrl)},{type:'separator'},{role:'quit',label:'Salir'}]},
    {label:'Pantalla',submenu:[{role:'togglefullscreen',label:'Pantalla completa'}]}
  ]));
  profiles.start();
  try{await window.loadURL(localUrl);}
  catch(error){if(!window.isDestroyed())throw error;}
}

app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{profiles?.close();server?.close();});
