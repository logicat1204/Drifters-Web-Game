// Offline authoring step. Only the short, loop-ready WAVs go in the portable.
import {mkdir,readFile,writeFile,copyFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../assets/temporal/engine-audio/',import.meta.url));
const out=fileURLToPath(new URL('../assets/engines_v3/',import.meta.url));
const files={
 'bac-on-low':'BAC_Mono_onlow','bac-on-mid':'BAC_Mono_onmid','bac-on-high':'BAC_Mono_onhigh',
 'bac-off-low':'BAC_Mono_offlow','bac-off-mid':'BAC_Mono_offmid','bac-off-high':'BAC_Mono_offveryhigh',
 'pro-on-low':'procar/on_low','pro-on-mid':'procar/on_midhigh','pro-on-high':'procar/on_high',
 'pro-off-low':'procar/off_lower','pro-off-high':'procar/off_midhigh',
 '458-on-low':'458/mid_res_2','458-on-high':'458/power_2',
 '458-off-low':'458/off_midhigh','458-off-high':'458/off_higher',
 'cut':'limiter','458-cut':'458/limiter','drive':'trany_power_high','coast':'tw_offlow_4'
};

function loop(wav){
 const chunks={};
 for(let i=12;i+8<=wav.length;){
  const size=wav.readUInt32LE(i+4);
  chunks[wav.toString('ascii',i,i+4)]=wav.subarray(i+8,i+8+size);
  i+=8+size+(size&1);
 }
 const fmt=chunks['fmt '],data=chunks.data,hz=fmt.readUInt32LE(4);
 const pcm=fmt.readUInt16LE(0)===1&&fmt.readUInt16LE(14)===16;
 if(fmt.readUInt16LE(2)!==2||(!pcm&&!(fmt.readUInt16LE(0)===3&&fmt.readUInt16LE(14)===32)))throw Error('Expected stereo PCM16 or float32');
 const total=data.length/fmt.readUInt16LE(12),length=Math.min(total,hz*4);
 const start=Math.floor((total-length)/2),samples=new Float32Array(length*2);
 const fade=Math.min(Math.round(hz*.075),Math.floor(length*.09));
 for(let i=0;i<samples.length;i++){
  const j=start*2+i;
  samples[i]=pcm?data.readInt16LE(j*2)/32768:data.readFloatLE(j*4);
 }
 // Find a phase-compatible join across both channels. Blend the tail into
 // the head, then start playback *after* the overlap at each wrap.
 let frames=length-fade,best=-Infinity;
 for(let end=length-fade;end>=length-2*fade;end--){
  let dot=0,power=0;
  for(let i=0;i<fade*2;i+=16)for(let ch=0;ch<2;ch++){
   const a=samples[i+ch],b=samples[end*2+i+ch];
   dot+=a*b;power+=a*a+b*b;
  }
  const score=2*dot/(power+1e-10);
  if(score>best){best=score;frames=end;}
 }
 const result=Buffer.alloc(44+frames*4);
 result.write('RIFF');result.writeUInt32LE(result.length-8,4);result.write('WAVEfmt ',8);
 result.writeUInt32LE(16,16);result.writeUInt16LE(1,20);result.writeUInt16LE(2,22);
 result.writeUInt32LE(hz,24);result.writeUInt32LE(hz*4,28);result.writeUInt16LE(4,32);result.writeUInt16LE(16,34);
 result.write('data',36);result.writeUInt32LE(frames*4,40);
 for(let i=0;i<frames;i++){
  const k=i+fade,overlap=k-frames;
  const blend=overlap<0?0:.5-.5*Math.cos(Math.PI*overlap/(fade-1));
  for(let ch=0;ch<2;ch++){
   const v=samples[k*2+ch]*(1-blend)+(overlap<0?0:samples[overlap*2+ch]*blend);
   result.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*4+ch*2);
  }
 }
 return result;
}

await mkdir(out,{recursive:true});
const root=join(source,'public','audio');
const names=(await readdir(root,{recursive:true})).map(f=>f.replaceAll('\\','/'));
for(const [name,from] of Object.entries(files)){
 const matches=names.filter(f=>f.replace(/( \{[^}]+\})?\.wav$/,'')===from);
 if(matches.length!==1)throw Error('Missing or ambiguous recording '+from);
 await writeFile(join(out,name+'.wav'),loop(await readFile(join(root,matches[0]))));
}
await copyFile(join(source,'LICENSE'),join(out,'LICENSE.txt'));
console.log(Object.keys(files).length+' stereo loops prepared');
