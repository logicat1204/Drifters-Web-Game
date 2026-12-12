import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CAMPAIGN_CHAPTERS,CAMPAIGN_SEASONS} from '../js/campaign.mjs';
import {campaignEvents} from '../js/campaign-events.mjs';
import {CAMPAIGN_WORLDS} from '../js/campaign-worlds.mjs';

export async function prepareEnglishAssets(root){
  const folders=new Set(['assets/cards_en']);
  const story=folder=>{
    folders.add(path.join('campaign_files',folder,'story_start_en'));
    folders.add(path.join('campaign_files',folder,'story_end_en'));
  };
  for(const chapter of CAMPAIGN_CHAPTERS){
    for(const name of ['cover_en','event_map_en'])folders.add(path.join('campaign_files',chapter.id,'_chapter',name));
  }
  for(const world of CAMPAIGN_WORLDS)folders.add(path.join('assets','campaing_miniworld',world.id+'_en'));
  for(const {id} of CAMPAIGN_SEASONS){
    const suffix=id==='dry'?[]:[id];
    for(const stage of campaignEvents(id))story(path.join(stage.chapter,stage.baseId||stage.id,...suffix));
    for(const chapter of CAMPAIGN_CHAPTERS)story(path.join(chapter.id,'_chapter',...suffix));
    for(const world of CAMPAIGN_WORLDS)story(path.join('_worlds',world.id,...suffix));
  }
  await Promise.all([...folders].map(folder=>mkdir(path.join(root,folder),{recursive:true})));
  return folders.size;
}

const script=fileURLToPath(import.meta.url);
if(process.argv[1]&&path.resolve(process.argv[1])===script){
  const count=await prepareEnglishAssets(path.resolve(path.dirname(script),'..'));
  console.log(`${count} carpetas de recursos en inglés preparadas.`);
}
