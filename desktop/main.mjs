import {app,BrowserWindow,Menu,dialog,ipcMain,session} from 'electron';
import {mkdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {DesktopProfiles} from './profiles.mjs';
import {attachDesktopOnline} from './online-bridge.mjs';

const metadata=JSON.parse(readFileSync(path.join(app.getAppPath(),'package.json'),'utf8'));
app.setName(metadata.productName);
// Keep the existing SQLite saves, settings and Electron partitions after the rename.
const dir=path.resolve(process.env.TOUGE_USER_DATA_DIR||path.join(app.getPath('appData'),'TOUGE After Hours'));
mkdirSync(dir,{recursive:true});
app.setPath('userData',dir);
if(process.platform==='win32'){
  app.setAppUserModelId('R-Dream');
  app.commandLine.appendSwitch('force_high_performance_gpu');
}
let window,profiles,server,bridge;

function onlineOrigin(){
  const root=app.isPackaged?path.dirname(process.execPath):app.getAppPath();
  try{
    const value=process.env.TOUGE_ONLINE_URL||JSON.parse(readFileSync(path.join(root,'servidor-online.json'),'utf8')).url;
    if(!value)return null;
    const url=new URL(value);
    if(url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
    if(url.protocol==='https:'||!app.isPackaged&&url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname))return url.origin;
  }catch{}
  return null;
}

if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(window?.isMinimized())window.restore();window?.focus();});
  app.whenReady().then(start).catch(error=>{
    console.error(error);
    dialog.showErrorBox(app.name,error.message);
    app.quit();
  });
}

async function start(){
  const offlineEdition=metadata.offlineEdition===true||
    (!app.isPackaged&&process.argv.includes('--offline'));
  const cloudOrigin=offlineEdition?null:onlineOrigin();
  process.env.TOUGE_DESKTOP='1';
  delete process.env.PUBLIC_URL;
  process.env.DB_BACKEND='sqlite';
  process.env.DB_PATH=path.join(app.getPath('userData'),'touge.sqlite');
  const game=await import('../server.mjs');
  server=game.server;
  const browserSession=session.fromPartition(offlineEdition?'persist:touge-offline':'persist:touge-game');
  const name='touge_session';
  profiles=new DesktopProfiles(game.store,{
    origin:cloudOrigin,offlineEdition,
    token:async()=>cloudOrigin?(await browserSession.cookies.get({url:cloudOrigin,name}))[0]?.value:null,
    setToken:async(value,remember)=>{
      await browserSession.cookies.set({url:cloudOrigin,name,value,path:'/',httpOnly:true,secure:cloudOrigin.startsWith('https:'),sameSite:'lax',
        ...(remember?{expirationDate:Date.now()/1000+30*86400}:{})});
      await browserSession.cookies.flushStore();
    },
    clearToken:()=>cloudOrigin&&browserSession.cookies.remove(cloudOrigin,name)
  });
  game.accounts.desktop=profiles;
  if(!offlineEdition)bridge=attachDesktopOnline(server,game.accounts,profiles);
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    // Isolated smoke tests can run alongside a player's open game.
    const isolated=process.env.TOUGE_USER_DATA_DIR&&process.env.TOUGE_TEST_EPHEMERAL_PORT==='1';
    server.listen(isolated?0:41734,'127.0.0.1',()=>{server.off('error',reject);resolve();});
  });
  const localUrl='http://127.0.0.1:'+server.address().port;
  if(offlineEdition)await browserSession.cookies.remove(localUrl,name);
  const socketUrl=localUrl.replace('http:','ws:');
  browserSession.webRequest.onBeforeSendHeaders((details,callback)=>{
    const origin=new URL(details.url).origin;
    const requestHeaders=details.requestHeaders;
    if(origin===localUrl||origin===socketUrl)requestHeaders['X-Touge-Desktop']=profiles.secret;
    callback({requestHeaders});
  });
  window=new BrowserWindow({width:1366,height:850,minWidth:640,minHeight:460,backgroundColor:'#0c141c',title:app.name,
    icon:path.join(app.getAppPath(),'assets','branding','r-dream.png'),
    webPreferences:{session:browserSession,nodeIntegration:false,contextIsolation:true,sandbox:true,
      preload:path.join(app.getAppPath(),'desktop','preload.cjs')}});
  const allowed=url=>{try{return new URL(url).origin===localUrl;}catch{return false;}};
  // HTML fullscreen consumes Escape before the race receives it. Keep the
  // window in native fullscreen instead, including automatic entry on login.
  function fullscreen(automatic=false){
    const active=window.isFullScreen();
    if(!automatic||!active)window.setFullScreen(!active);
  }
  const fromGame=event=>!window.isDestroyed()&&event.sender===window.webContents&&
    event.senderFrame===window.webContents.mainFrame&&allowed(event.senderFrame.url);
  ipcMain.on('game:fullscreen',(event,automatic)=>{if(fromGame(event))fullscreen(automatic===true);});
  ipcMain.on('game:quit',event=>{if(fromGame(event))window.close();});
  for(const event of ['will-navigate','will-redirect','will-frame-navigate']){
    window.webContents.on(event,(request,url)=>{if(!allowed(typeof url==='string'?url:request.url))request.preventDefault();});
  }
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  Menu.setApplicationMenu(offlineEdition?null:Menu.buildFromTemplate([
    {label:'Juego',submenu:[{role:'quit',label:'Salir'}]},
    {label:'Pantalla',submenu:[{label:'Pantalla completa (F11)',click:()=>fullscreen()}]}
  ]));
  profiles.start();
  try{await window.loadURL(localUrl);}
  catch(error){if(!window.isDestroyed())throw error;}
}

app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{profiles?.close();bridge?.close();server?.close();});
