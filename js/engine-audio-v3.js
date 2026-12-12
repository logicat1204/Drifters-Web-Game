// Timbre changes at "rpm". Pitch follows the recording's tone at "reference".
// The BAC recordings all have their strongest orders near 113/227 Hz.
const layer=(file,state,rpm,reference,gain_db)=>({file:file+'.wav',state,rpm,reference,gain_db});
export const recordings={
 four:[
  layer('bac-on-low','on',2300,3400,-5),layer('bac-on-mid','on',4600,3400,-3),layer('bac-on-high','on',7400,3400,-1),
  layer('bac-off-low','off',2100,3400,-12),layer('bac-off-mid','off',4400,3400,-10),layer('bac-off-high','off',7300,3400,-8)
 ],
 six:[
  layer('pro-on-low','on',3000,4200,-5),layer('pro-on-mid','on',6100,7200,-2),layer('pro-on-high','on',8100,8240,-1),
  layer('pro-off-low','off',3200,4200,-11),layer('pro-off-high','off',7600,7600,-8)
 ],
 exotic:[
  layer('458-on-low','on',3500,5850,-4),layer('458-on-high','on',7700,7680,-1),
  layer('458-off-low','off',4200,7000,-11),layer('458-off-high','off',7900,7950,-8)
 ]
};

export function recordingMix(bank,rpm,throttle){
 const gas=Math.max(0,Math.min(1,throttle));
 const overrun=(1-gas)*Math.max(0,Math.min(1,(rpm-1100)/1500));
 const on=overrun===1?0:Math.cos(overrun*Math.PI/2)*(.52+.48*gas);
 const off=Math.sin(overrun*Math.PI/2);
 // Independent, sorted banks. The 458 has no acceleration sample at 7900,
 // so hold its final on-load layer even above the last off-load anchor.
 return bank.loops.map((loop,i,all)=>{
  const prev=all[i-1],next=all[i+1];
  let blend=1;
  if(rpm<loop.rpm&&prev?.state===loop.state)blend=(rpm-prev.rpm)/(loop.rpm-prev.rpm);
  if(rpm>loop.rpm&&next?.state===loop.state)blend=(next.rpm-rpm)/(next.rpm-loop.rpm);
  const weight=Math.sin(Math.max(0,blend)*Math.PI/2);
  const gain=weight*(loop.state==='on'?on:off)*loop.level;
  // Ease the extremes instead of pinning the pitch at a fixed playback rate.
  const ratio=rpm/loop.reference;
  const rate=ratio<.65 ? .65*(ratio/.65)**.58 : ratio>1.8 ? 1.8*(ratio/1.8)**.56 : ratio;
  return {gain,rate};
 });
}

export function drivetrainMix(r,throttle,interior,shifting){
 const motion=Math.min(1,Math.max(0,(r.speed||0)/12));
 const rpm=r.rpm||1000;
 const gear=Math.max(1,r.gear||1);
 const level=motion*(interior ? .27 : .14)*(shifting ? .32 : 1);
 // The simulation cuts power in manual at 1000 + 7000 rpm.
 const cut=Math.max(0,Math.min(1,(rpm-7820)/180))*throttle;
 const pitch=Math.min(1.8,.52+.000092*rpm+.043*(gear-1));
 return {
  drive:{gain:level*Math.sqrt(throttle),rate:pitch},
  coast:{gain:level*.6*Math.sqrt(1-throttle),rate:pitch*.68},
  cut:{gain:cut*.72,rate:1},cutAmount:cut
 };
}

export function tunnelAmount(r,tunnels=[]){
 if(!r||!tunnels.length)return 0;
 const s=r.track?.closed?r.s%r.track.length:r.s;
 for(const t of tunnels)if(s>=t.start&&s<=t.end)return Math.min(1,(s-t.start)/14,(t.end-s)/14);
 return 0;
}
