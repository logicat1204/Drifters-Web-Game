import {recordings,recordingMix,drivetrainMix,tunnelAmount} from './engine-audio-v3.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Family voicing is an arcade interpretation, not an authentic recording of each model.
const ROTARY=new Set(['rx7','rx7fc','fc3s','rx7amemiya']),SIX=new Set(['nsx','r32','r32v2','r34','er34','supra','grsupra','gt3','gt3rs','cayman','z33','exige']),EIGHT=new Set(['r8','ferrari488','m6f13','amggtr']);
export function engineFamily(id){return ROTARY.has(id)?'rotary':EIGHT.has(id)?'exotic':SIX.has(id)?'six':'four';}
const ENGINE_ROOT='/assets/engines_v2_pack/engines_v2/';
const V3_ROOT='/assets/engines_v3/';
const BANK_KEYS={four:'i4',six:'i6',rotary:'rotary',exotic:'exotic'};
export function engineSampleMix(bank,rpm,throttle){
 if(bank.version===3)return recordingMix(bank,rpm,throttle);
 const points=bank.rpms||[...new Set(bank.loops.map(loop=>loop.rpm))].sort((a,b)=>a-b);
 // Extend the final band for high-revving cars rather than freezing their pitch at the bank's redline.
 const target=clamp(rpm,bank.idle_rpm,bank.redline_rpm*1.35),gas=clamp(throttle,0,1);
 const overrun=clamp((target-bank.idle_rpm)/(.3*(bank.redline_rpm-bank.idle_rpm)),0,1);
 const off=(1-gas)*overrun*overrun*(3-2*overrun);
 return bank.loops.map(loop=>{
  const index=points.indexOf(loop.rpm),lo=points[index-1],hi=points[index+1];
  const weight=target<=loop.rpm?(lo===undefined?1:clamp((target-lo)/(loop.rpm-lo),0,1)):
   (hi===undefined?1:clamp((hi-target)/(hi-loop.rpm),0,1));
  const state=loop.state==='on'?Math.sqrt(1-off)*(.5+.5*gas):Math.sqrt(off);
  return {gain:Math.sqrt(weight)*state*Math.pow(10,loop.gain_db/20)*.9,rate:clamp(target/loop.rpm,.5,2)};
 });
}
const profiles={four:{pitch:1.08,cutoff:3300,body:.27},rotary:{pitch:1.24,cutoff:4200,body:.13},six:{pitch:.83,cutoff:2700,body:.40},exotic:{pitch:.94,cutoff:3800,body:.50}};
export function drivingMix(r,input={},interior=false){
 const speed=clamp(Number(r?.speed)||0,0,110),rpm=clamp(((Number(r?.rpm)||1000)-900)/8500,0,1),throttle=clamp(Number(input.throttle)||0,0,1),wet=!!r?.wet;
 const slipAngle=clamp((Math.abs(Number(r?.slipAngle)||0)-.018)/.24,0,1);
 const scrub=clamp(((Number(r?.gripUsage)||0)-.45)/.8,0,1)*.45;
 const slip=clamp(Math.max(Number(r?.drift)||0,(Number(r?.understeer)||0)*.9,slipAngle,scrub),0,1);
 const braking=input.brake??r?.braking;
 const zone=clamp(Math.max(Number(r?.skill?.intensity)||0,r?.focus?.remaining>0 ? .65 : 0),0,1);
 return {
  rpm,load:.48+throttle*.52,
  tires:clamp((speed-5)/17,0,1)*Math.pow(slip,.75)*(wet ? .78 : 1),
  brake:braking ? clamp((speed-7)/32,0,1)*(1-slip*.25) : 0,
  wind:(speed/85)**2*(interior ? .45 : 1),
  rain:wet ? (interior ? .46 : 1) : 0,
  zone,interior
 };
}
export function musicDucking(mix,active){
 return active?clamp(.88-(mix?.tires||0)*.14-(mix?.brake||0)*.08-(mix?.zone||0)*.04,.62,.88):1;
}
export class DrivingAudio {
 constructor(ctx,output,initialCarId='ae86'){
  this.ctx=ctx;this.output=output;this.status='loading';this.voices=[];this.buffers=[];this.error=null;
  this.banks=new Map();this.bankLoads=new Map();this.bankErrors={};this.format='loading';this.initialCarId=initialCarId;
  this.master=ctx.createGain();this.master.gain.value=0;
  this.limiter=ctx.createDynamicsCompressor();this.limiter.threshold.value=-8;this.limiter.knee.value=6;this.limiter.ratio.value=6;this.limiter.attack.value=.004;this.limiter.release.value=.14;
  this.master.connect(this.limiter);this.limiter.connect(output);
  // Only engines feed these reflections. Keep music, weather and UI dry.
  this.reflections=ctx.createGain();this.reflections.gain.value=0;
  const walls=ctx.createBiquadFilter();walls.frequency.value=3600;
  this.reflections.connect(walls);
  for(const [seconds,level,pan] of [[.033,.4,-.65],[.057,.32,.65],[.113,.21,-.26],[.173,.13,.26]]){
   const delay=ctx.createDelay(.2),gain=ctx.createGain(),panner=ctx.createStereoPanner();
   delay.delayTime.value=seconds;gain.gain.value=level;panner.pan.value=pan;
   walls.connect(delay).connect(gain).connect(panner).connect(this.master);
  }
  const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),data=noise.getChannelData(0);let brown=0;for(let i=0;i<data.length;i++){brown=(brown+Math.random()*.08-.04)*.985;data[i]=brown*.55+(Math.random()*2-1)*.12;}
  this.noise=noise;
  const tireNoise=ctx.createBuffer(1,noise.length,ctx.sampleRate),tireData=tireNoise.getChannelData(0);
  let sum=0,peak=0;for(const value of data){sum+=value*value;peak=Math.max(peak,Math.abs(value));}
  const noiseScale=Math.min(.20/Math.max(.001,Math.sqrt(sum/data.length)),.8/Math.max(.001,peak));
  for(let i=0;i<data.length;i++)tireData[i]=data[i]*noiseScale;
  this.tires=this.noiseLayer('bandpass',1400,.65,tireNoise);this.brakes=this.noiseLayer('bandpass',900,1.3,tireNoise);this.rain=this.noiseLayer('lowpass',2200,.5);this.wind=this.noiseLayer('lowpass',400,.6);
  this.zone=this.noiseLayer('bandpass',2400,.8,tireNoise);
  this.tireTone=ctx.createOscillator();this.tireTone.type='sine';this.tireToneGain=ctx.createGain();this.tireToneGain.gain.value=0;
  this.tireTone.connect(this.tireToneGain);this.tireToneGain.connect(this.master);this.tireTone.start();
  this.player=this.voice(false);this.rivals=Array.from({length:3},()=>this.voice(true));
  for(const voice of this.voices)voice.panner.connect(this.reflections);
  this.mechanical={};this.lastGear=null;this.shiftUntil=0;
  this.ready=this.load();
 }
 noiseLayer(type,hz,q,buffer=this.noise){const source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter(),gain=this.ctx.createGain();source.buffer=buffer;source.loop=true;filter.type=type;filter.frequency.value=hz;filter.Q.value=q;gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(this.master);source.start();return {gain,filter};}
 voice(spatial){const ctx=this.ctx,gain=ctx.createGain(),filter=ctx.createBiquadFilter(),panner=ctx.createStereoPanner();gain.gain.value=0;filter.type='lowpass';filter.Q.value=.55;filter.frequency.value=3000;filter.connect(gain);gain.connect(panner);panner.connect(this.master);const body=ctx.createOscillator(),bodyGain=ctx.createGain();body.type='triangle';bodyGain.gain.value=.06;body.connect(bodyGain);bodyGain.connect(filter);body.start();const voice={gain,filter,panner,body,bodyGain,loops:[],spatial};this.voices.push(voice);return voice;}
 async json(url){const response=await fetch(url);if(!response.ok)throw Error('Banco de motor no disponible: '+response.status);return response.json();}
 async sample(file,normalize=true,root=ENGINE_ROOT){
  const response=await fetch(root+file);if(!response.ok)throw Error('Muestra de motor no disponible: '+response.status);
  const buffer=await this.ctx.decodeAudioData(await response.arrayBuffer());
  // These loops already contain complete combustion cycles; preserve their seamless boundaries.
  if(normalize){let sum=0,peak=0;for(let ch=0;ch<buffer.numberOfChannels;ch++)for(const value of buffer.getChannelData(ch)){sum+=value*value;peak=Math.max(peak,Math.abs(value));}
   const scale=Math.min(4,.17/Math.max(.001,Math.sqrt(sum/(buffer.length*buffer.numberOfChannels))),.75/Math.max(.001,peak));
   for(let ch=0;ch<buffer.numberOfChannels;ch++){const data=buffer.getChannelData(ch);for(let i=0;i<data.length;i++)data[i]*=scale;}}
  return buffer;
 }
 bankFor(family){
  if(this.bankLoads.has(family))return this.bankLoads.get(family);
  const loading=(async()=>{
   const key=BANK_KEYS[family],path=this.bankIndex?.[key];
   if(path!==key+'/bank.json')throw Error('Familia de motor no disponible');
   const manifest=await this.json(ENGINE_ROOT+path);
   if(!Number.isFinite(manifest.idle_rpm)||!Number.isFinite(manifest.redline_rpm)||manifest.redline_rpm<=manifest.idle_rpm||!Array.isArray(manifest.loops)||!manifest.loops.length||manifest.loops.length>16)throw Error('Banco de motor inválido');
   const validFile=file=>typeof file==='string'&&new RegExp('^'+key+'/[a-z0-9_-]+\\.wav$','i').test(file);
   if(manifest.loops.some(loop=>!validFile(loop.file)||!['on','off'].includes(loop.state)||!Number.isFinite(loop.rpm)||loop.rpm<=0||!Number.isFinite(loop.gain_db)||loop.gain_db>6||loop.gain_db< -40))throw Error('Muestra de motor inválida');
   let loops,version=2;
   if(recordings[family]){
    try{
     // Keep the existing idle recording below the first usable rev band.
     const idle=manifest.loops.find(l=>l.state==='on');
     const sources=[{...idle,reference:idle.rpm},...recordings[family]];
     loops=await Promise.all(sources.map(async (loop,i)=>({...loop,
      level:.9*Math.pow(10,loop.gain_db/20),
      buffer:await this.sample(loop.file,true,i===0?ENGINE_ROOT:V3_ROOT)
     })));
     version=3;
    }catch(error){this.bankErrors[family]=error.message;}
   }
   if(!loops)loops=await Promise.all(manifest.loops.map(async loop=>({...loop,buffer:await this.sample(loop.file)})));
   const popFiles=(manifest.pops||[]).filter(validFile).slice(0,4);
   const pops=await Promise.all(popFiles.map(file=>this.sample(file,false).catch(()=>null)));
   const bank={...manifest,version,family,loops,pops:pops.filter(Boolean),rpms:[...new Set(loops.map(loop=>loop.rpm))].sort((a,b)=>a-b)};
   this.banks.set(family,bank);return bank;
  })().catch(error=>{this.bankErrors[family]=error.message;throw error;});
  this.bankLoads.set(family,loading);return loading;
 }
 async prepare(ids){await this.ready;if(this.format==='v3')await Promise.allSettled([...new Set(ids.map(engineFamily))].map(family=>this.bankFor(family)));}
 async loadMechanical(){
  await Promise.all(['drive','coast','cut','458-cut'].map(async name=>{
   try{this.mechanical[name]=await this.sample(name+'.wav',true,V3_ROOT);}
   catch(error){this.bankErrors[name]=error.message;}
  }));
 }
 releaseVoice(voice){
  const t=this.ctx.currentTime;
  for(const {source,gain} of voice.loops){gain.gain.setTargetAtTime(0,t,.012);source.stop(t+.06);source.onended=()=>{source.disconnect();gain.disconnect();};}
  voice.loops=[];voice.bank=null;voice.lastThrottle=0;
  if(!voice.spatial){this.lastGear=null;this.shiftUntil=0;}
 }
 setVoiceBank(voice,bank){
  if(voice.bank===bank)return;
  this.releaseVoice(voice);voice.bank=bank;
  const add=(buffer,effect)=>{
   if(!buffer)return;
   const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
   source.buffer=buffer;source.loop=true;gain.gain.value=0;
   source.connect(gain);gain.connect(voice.filter);source.start();
   voice.loops.push({source,gain,effect});
  };
  for(const loop of bank.loops)add(loop.buffer);
  if(!voice.spatial){
   add(this.mechanical.drive,'drive');add(this.mechanical.coast,'coast');
   add((bank.family==='exotic'&&this.mechanical['458-cut'])||this.mechanical.cut,'cut');
  }
 }
 async load(){
  try{
   const manifest=await this.json(ENGINE_ROOT+'banks.json');if(manifest.version!==2)throw Error('Versión de motores inválida');this.bankIndex=manifest.families;
   await Promise.all([this.bankFor(engineFamily(this.initialCarId)),this.loadMechanical()]);this.format='v3';this.status='recordings';
  }catch(error){this.error=error.message;this.format='legacy';await this.loadLegacy();}
 }
 async loadLegacy(){
  try{const response=await fetch('/assets/audio/engines/bank.json');if(!response.ok)throw Error('Banco de audio no disponible');const bank=await response.json();
   this.buffers=await Promise.all(bank.loops.slice(0,4).map(async file=>{if(!/^\/assets\/audio\/engines\/[a-z0-9.-]+$/i.test(file))throw Error('Ruta de audio inválida');const response=await fetch(file);if(!response.ok)throw Error('Muestra no disponible');const b=await this.ctx.decodeAudioData(await response.arrayBuffer());
    // Gentle loop boundary crossfade and fixed headroom; no hard clipping or per-frame work.
    const result=this.ctx.createBuffer(b.numberOfChannels,b.length,b.sampleRate),fade=Math.min(Math.floor(b.sampleRate*.018),b.length>>3);let peak=0,sum=0;
    for(let ch=0;ch<b.numberOfChannels;ch++){const d=result.getChannelData(ch);d.set(b.getChannelData(ch));for(let i=0;i<fade;i++){const t=i/fade;d[d.length-fade+i]=d[d.length-fade+i]*(1-t)+d[i]*t;}for(const v of d){peak=Math.max(peak,Math.abs(v));sum+=v*v;}}
    const rms=Math.sqrt(sum/(b.length*b.numberOfChannels)),scale=Math.min(4,.17/Math.max(.001,rms),.75/Math.max(.001,peak));for(let ch=0;ch<result.numberOfChannels;ch++){const d=result.getChannelData(ch);for(let i=0;i<d.length;i++)d[i]*=scale;}return result;}));
   for(const voice of this.voices)for(const buffer of this.buffers){const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();source.buffer=buffer;source.loop=true;source.loopStart=.018;source.loopEnd=buffer.duration;gain.gain.value=0;source.connect(gain);gain.connect(voice.filter);source.start();voice.loops.push({source,gain});}this.status='recordings';
  }catch(error){this.status='fallback';this.error=error.message;}
 }
 tone(voice,id,rpm,volume,pan=0,interior=false,load=.7,race=null,distance=0){
  const ctx=this.ctx,t=ctx.currentTime,p=profiles[engineFamily(id)],x=clamp(rpm,0,1);
  voice.gain.gain.setTargetAtTime(volume,t,.07);
  voice.panner.pan.setTargetAtTime(clamp(pan,-.9,.9),t,.09);
  const cutoff=(interior ? .5 : 1)*(1000+p.cutoff*1.55*x)/(1+distance*.024);
  voice.filter.frequency.setTargetAtTime(cutoff,t,.09);
  voice.body.frequency.setTargetAtTime((35+x*105)*p.pitch,t,.07);
  if(this.format==='v3'){
   const family=engineFamily(id),bank=this.banks.get(family);
   if(!bank){
    if(voice.bank)this.releaseVoice(voice);
    voice.bodyGain.gain.setTargetAtTime(.12*load,t,.06);
    if(!this.bankLoads.has(family))void this.bankFor(family).catch(()=>{});
    return;
   }
   this.setVoiceBank(voice,bank);
   voice.bodyGain.gain.setTargetAtTime(p.body*.035*load,t,.12);
   const gas=clamp((load-.48)/.52,0,1),actualRpm=900+x*8500;
   let effects,shift=1;
   if(race){
    if(this.lastGear!=null&&race.gear!==this.lastGear)this.shiftUntil=t+.095;
    this.lastGear=race.gear;
    if(t<this.shiftUntil)shift=.46;
    effects=drivetrainMix(race,gas,interior,shift<1);
   }
   const layers=engineSampleMix(bank,actualRpm,gas);
   // Give the loaded engine and downhill overrun a little more presence.
   // Pitch still comes directly from the gearbox, including in replays.
   const grade=clamp((race?.grade||0)/.12,-1,1);
   const effort=Math.max(0,grade*(2*gas-1))*clamp(((race?.speed||0)-3)/9,0,1);
   const driveLevel=shift*(1-(effects?.cutAmount||0)*.35)*(1+.14*effort);
   voice.loops.forEach(({source,gain,effect},i)=>{
    const layer=effect?effects[effect]:layers[i];
    gain.gain.setTargetAtTime(layer.gain*(effect?1:driveLevel),t,(effect||shift<1) ? .016 : .038);
    source.playbackRate.setTargetAtTime(layer.rate,t,shift<1 ? .022 : .038);
   });
   if((voice.lastThrottle||0)>.6&&gas<.3&&actualRpm>bank.redline_rpm*.55&&t-(voice.lastPop??-1)>.65&&bank.pops.length&&volume>0){
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=bank.pops[Math.floor(Math.random()*bank.pops.length)];gain.gain.value=.12;source.connect(gain);gain.connect(voice.filter);source.start();source.onended=()=>{source.disconnect();gain.disconnect();};voice.lastPop=t;
   }
   voice.lastThrottle=gas;return;
  }
  voice.bodyGain.gain.setTargetAtTime((this.buffers.length?p.body*.10:.18)*load,t,.12);
  const weights=[clamp(1-x*2.5,0,1),Math.max(0,1-Math.abs(x-.48)*2.1),clamp((x-.40)/.60,0,1)],total=Math.max(1,Math.hypot(...weights));
  voice.loops.forEach(({source,gain},i)=>{gain.gain.setTargetAtTime((i===3?p.body:weights[i]/total*.72)*load,t,.11);source.playbackRate.setTargetAtTime(p.pitch*([.85,.85,.8,.65][i]+x*[.7,.48,.45,.7][i]),t,.075);});
 }
 update(r,active,settings,input={},tunnels){
  if(!active||!r){if(this.wasActive)this.silence();return;}
  const t=this.ctx.currentTime;
  if(!this.wasActive)this.master.gain.setTargetAtTime(1,t,.045);
  this.wasActive=true;
  const mix=drivingMix(r,input,Number(settings.camera)===3),engine=clamp((Number(settings.engineVolume)||0)/100,0,1),tires=clamp((Number(settings.tireVolume??35)||0)/100,0,1),weather=clamp((Number(settings.weatherVolume??35)||0)/100,0,1);
  mix.tunnel=tunnelAmount(r,tunnels);
  this.reflections.gain.setTargetAtTime(mix.tunnel*(mix.interior ? .38 : .75),t,.065);
  this.tone(this.player,r.car.id,mix.rpm,engine*(mix.interior ? .76 : .92),0,mix.interior,mix.load,r);
  this.tires.gain.gain.setTargetAtTime(tires*mix.tires*.60,t,.09);this.tires.filter.frequency.setTargetAtTime((mix.interior?.88:1)*(1050+mix.rpm*850),t,.12);
  this.tireTone.frequency.setTargetAtTime(750+mix.tires*450+mix.rpm*200,t,.12);
  this.tireToneGain.gain.setTargetAtTime(tires*mix.tires*mix.tires*.055,t,.1);
  this.brakes.gain.gain.setTargetAtTime(tires*mix.brake*.38,t,.08);this.rain.gain.gain.setTargetAtTime(weather*mix.rain*.22,t,.3);this.wind.gain.gain.setTargetAtTime(engine*mix.wind*.15,t,.15);
  this.zone.gain.gain.setTargetAtTime(engine*mix.zone*.14,t,.14);
  const others=r.online||r.grid||r.eventKind==='grid'?r.netOpponents||[]:r.mode==='time'||r.eventKind==='trial'?[]:
   [{s:r.rivalS,lateral:r.rivalLateral,speed:r.rivalSpeed,carId:r.rival?.car,rpm:r.opponent?.rpm,braking:r.opponent?.braking}];
  const opponents=others.filter(o=>Math.abs(o.s-r.s)<100).sort((a,b)=>Math.abs(a.s-r.s)-Math.abs(b.s-r.s));
  this.rivals.forEach((voice,i)=>{
   const o=opponents[i];
   if(!o){voice.gain.gain.setTargetAtTime(0,t,.12);if(voice.bank)this.releaseVoice(voice);return;}
   const lateral=(o.lateral||0)-(r.lateral||0),distance=Math.hypot(o.s-r.s,lateral);
   const rpm=o.rpm||r.grid?.find?.(driver=>'grid-'+driver.rival?.id===o.id)?.rpm;
   const revs=rpm?clamp((rpm-900)/8500,0,1):clamp((o.speed||0)/75,0,1);
   const level=engine*(mix.interior ? .22 : .36)/(1+(distance/15)**2);
   this.tone(voice,o.carId||'ae86',revs,level,lateral/(4+distance*.12),mix.interior,o.braking ? .48 : .87,null,distance);
  });
  this.mix=mix;
 }
 silence(){this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.04);if(this.format==='v3')for(const voice of this.voices)this.releaseVoice(voice);this.wasActive=false;}
 get diagnostics(){
  return {status:this.status,error:this.error,format:this.format,families:[...this.banks.keys()],bankErrors:{...this.bankErrors},
   playerFamily:this.player.bank?.family||null,playerBank:this.player.bank?.version||null,voices:this.voices.length,
   loops:this.voices.reduce((n,v)=>n+v.loops.length,0),
   buffers:this.buffers.length+Object.keys(this.mechanical).length+[...this.banks.values()].reduce((n,b)=>n+b.loops.length+b.pops.length,0),
   level:this.master.gain.value,mix:this.mix||null};
 }
}
