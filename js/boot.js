import {language,localize,chooseLanguage,hasLanguage} from './i18n.js';
import {installNavigation} from './menu-navigation.js';

installNavigation();
if(window.gameWindow)window.addEventListener('keydown',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey)return;
  if(!(event.key==='F11'&&!event.altKey||event.key==='Enter'&&event.altKey))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(!event.repeat)window.gameWindow.fullscreen();
},true);

const session=await fetch('/api/session').then(response=>response.json()).catch(()=>null);
const picker=document.getElementById('language-picker');
picker.addEventListener('cancel',event=>{if(!hasLanguage())event.preventDefault();});
function pickLanguage(reload=false){
  return new Promise(resolve=>{
    picker.onclose=()=>resolve();
    for(const button of picker.querySelectorAll('button'))button.onclick=()=>{
      const changed=language()!==button.value;
      chooseLanguage(button.value);
      resolve();
      picker.close();
      if(reload&&changed){
        const url=new URL(location.href);
        url.searchParams.set('lang',language());
        location.replace(url.href);
      }
    };
    picker.showModal();
  });
}
if(session?.offlineEdition){
  document.body.classList.add('offline-edition');
  if(!hasLanguage())await pickLanguage();
}
document.getElementById('change-language').onclick=()=>void pickLanguage(true);
localize();
await import('./game.js');
