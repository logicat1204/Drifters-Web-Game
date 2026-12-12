const {contextBridge,ipcRenderer}=require('electron');

// Expose the two window actions, never the IPC channel itself.
contextBridge.exposeInMainWorld('gameWindow',{
  fullscreen:automatic=>ipcRenderer.send('game:fullscreen',automatic===true),
  quit:()=>ipcRenderer.send('game:quit')
});
