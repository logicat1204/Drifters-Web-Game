import {readFile} from 'node:fs/promises';

export const loreFile=new URL('../assets/lore/config.json',import.meta.url);
export async function readLore(){
  try{
    const data=JSON.parse(await readFile(loreFile,'utf8'));
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Formato de EditorLore inválido.');
    return data;
  }
  catch(error){if(error.code==='ENOENT')return {};throw error;}
}

export function applyLoreStory(media,override,phase){
  if(!override?.pages?.length)return;
  const key=phase==='start'?'Start':'End';
  media['story'+key]=override.pages.map(page=>({...page,lore:true}));
  media['storySounds'+key]=override.pages.map(page=>page.sound?{url:page.sound}:null);
  media['narrative'+key]=override.music?{id:override.music,name:override.musicName||'Banda sonora',url:override.music,detail:'BANDA SONORA DEL NIVEL'}:null;
}
