import {readFileSync} from 'node:fs';

const file=new URL('../assets/time-attack.json',import.meta.url);
export const MEDALS=['bronze','silver','gold'];
export const MEDAL_REASON='time-attack-medal:';
export const medalReasons=track=>[track,track+':reverse'].flatMap(route=>MEDALS.map(medal=>MEDAL_REASON+route+':'+medal));

export function timeAttackCatalog(track){
  try{
    const {routes,rewards}=JSON.parse(readFileSync(file,'utf8'));
    const route=routes?.[track];
    if(!route||!MEDALS.every(medal=>Number.isSafeInteger(rewards?.[medal])&&rewards[medal]>0))return null;
    const targets={};
    for(const direction of ['forward','reverse']){
      targets[direction]={};
      for(const weather of ['dry','wet']){
        const times=route[direction]?.[weather];
        if(MEDALS.every(medal=>Number.isFinite(times?.[medal])&&times[medal]>=25&&times[medal]<=890)
          &&times.gold<times.silver&&times.silver<times.bronze){
          targets[direction][weather]=MEDALS.map(medal=>({medal,seconds:times[medal],coins:rewards[medal]}));
        }
      }
    }
    return targets;
  }catch{return null;}
}

export function medalEntries(run,targets){
  if(run.source!=='solo'||run.mode!=='time'||!run.completed||run.elapsed<25)return [];
  return (targets||[]).filter(target=>run.elapsed<=target.seconds).map(({medal,coins})=>{
    const reason=MEDAL_REASON+run.track+':'+medal;
    return {id:reason+':'+run.user_id,reason,coins,medal};
  });
}
