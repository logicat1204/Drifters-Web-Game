import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {trialTime} from '../js/campaign-events.mjs';
import {routeDirection} from '../js/sim.mjs';

const root=fileURLToPath(new URL('../campaign_files/',import.meta.url));
const styles=new Map([['Grip','Grip'],['Balance','Complete'],['Complete','Complete'],['Skiller','Skiller']]);
const validTime=seconds=>typeof seconds==='number'&&seconds>=15&&seconds<=800;

export class CampaignTargets {
  constructor(directory=root){
    this.root=directory;
    this.warnings=new Map();
  }
  read(parts,filename){
    const file=path.join(this.root,...parts,filename);
    try{
      const value=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
      if(!value||Array.isArray(value)||typeof value!=='object')throw Error('se esperaba un objeto JSON');
      return value;
    }catch(error){
      if(error.code!=='ENOENT')this.warn(file,error.message);
      return {};
    }
  }
  warn(file,message){
    if(this.warnings.get(file)===message)return;
    this.warnings.set(file,message);
    console.warn(`${path.relative(this.root,file)} · ${message}`);
  }
  time(seconds,key,parts,filename){
    if(seconds==null)return null;
    if(validTime(seconds))return seconds;
    this.warn(path.join(this.root,...parts,filename),`${key} debe estar entre 15 y 800 segundos`);
    return null;
  }
  trial(stage,length){
    const parts=[stage.chapter,stage.baseId||stage.id];
    const season=stage.season||'dry';
    return this.time(this.read(parts,'trial.json').targetTimeSec?.[season],`targetTimeSec.${season}`,parts,'trial.json')??trialTime(stage,length);
  }
  rival(stage,driver=stage){
    const parts=[stage.chapter,stage.baseId||stage.id];
    if(stage.kind==='grid')parts.push(driver.id);
    const value=this.read(parts,'rival.json');
    const style=styles.get(value.style);
    if(value.style!=null&&!style)this.warn(path.join(this.root,...parts,'rival.json'),'style debe ser Grip, Balance o Skiller');
    const season=stage.season||'dry',key=`targetTimeSec.${season}`,seconds=value.targetTimeSec?.[season];
    const rival={...driver,style:style||driver.style};
    const direction=stage.direction||(routeDirection(stage.track)==='Bajada'?'downhill':'circuit');
    if(seconds&&typeof seconds==='object'&&!Array.isArray(seconds)&&stage.kind==='duel'&&direction!=='circuit'){
      if(direction==='downhill'||direction==='uphill'){
        const targetTimeSec=this.time(seconds[direction],key+'.'+direction,parts,'rival.json');
        return targetTimeSec===null?rival:{...rival,targetTimeSec};
      }
      const {downhill,uphill}=seconds;
      if(validTime(downhill)&&validTime(uphill)&&downhill+uphill<=800)
        return {...rival,targetTimeSec:downhill+uphill,targetLegTimesSec:{downhill,uphill}};
      this.warn(path.join(this.root,...parts,'rival.json'),`${key} requiere downhill y uphill válidos con una suma de hasta 800 segundos`);
      return rival;
    }
    const targetTimeSec=this.time(seconds,key,parts,'rival.json');
    return targetTimeSec===null?rival:{...rival,targetTimeSec};
  }
}
