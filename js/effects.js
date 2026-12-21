import {focusType} from './focus.mjs';
// Optical rim, inverted highlights and a faint trailing film are cached once.
// The windshield reuses the same sprites at all resolutions.
function makeDrop(index) {
  const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=80;
  const c=canvas.getContext('2d');
  c.translate(32,42);c.rotate((index-1.5)*.17);c.scale(1,1+index*.12);
  const glass=c.createRadialGradient(0,-5,1,0,0,24);
  for(const [stop,color] of [[0,'#7795b117'],[.57,'#c4dbee0c'],[.79,'#1f334851'],[.91,'#0c192887'],[1,'#deeafa24']])glass.addColorStop(stop,color);
  c.beginPath();c.moveTo(0,-23);
  c.bezierCurveTo(10,-23,22,-10,22,2);
  c.bezierCurveTo(22,26,-20,30,-22,4);
  c.bezierCurveTo(-24,-7,-15,-21,0,-23);c.fillStyle=glass;c.fill();
  c.clip();
  const glint=c.createRadialGradient(-5,16,0,-5,16,16);
  glint.addColorStop(0,'#ffffffeb');glint.addColorStop(.45,'#cce6ff94');glint.addColorStop(1,'#bbddff00');
  c.fillStyle=glint;c.fillRect(-24,-24,48,48);
  c.lineCap='round';c.strokeStyle='#eef8ffb5';c.lineWidth=2;
  c.beginPath();c.arc(0,0,19,3.77,4.67);c.stroke();
  c.fillStyle='white';c.beginPath();c.arc(9,-12,2.3,0,Math.PI*2);c.fill();
  return canvas;
}

export function rainSamples(count){
  let seed=7193;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  return Array.from({length:count},()=>({x:random(),y:random(),rate:random(),size:random(),phase:random()}));
}
export class CornerEffects {
  constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d');this.time=0;this.reduced=window.matchMedia('(prefers-reduced-motion: reduce)');}
  drawRain(c,vehicleSpeed,w,h,cabin,time,mirror,detail=1,exposure=1,night=false){
    if(exposure<=0)return;
    const speed=Math.min(1,Math.max(0,vehicleSpeed)/64),scale=Math.max(.59,Math.min(1.48,h/700));
    const t=this.reduced.matches?0:time,wind=.32+Math.sin(t*.51)*.09;
    this.samples??=rainSamples(720);
    this.drops??=[0,1,2,3].map(makeDrop);
    c.save();
    const intensity=c.globalAlpha*exposure;
    if(cabin){
      c.beginPath();
      c.moveTo(w*.14,h*.14);c.lineTo(w*.81,h*.14);
      c.lineTo(w*.89,h*.63);c.lineTo(w*.08,h*.63);c.closePath();c.clip();
      if(mirror){
        c.beginPath();c.rect(0,0,w,h);c.rect(mirror.x-3,mirror.y-3,mirror.width+6,mirror.height+6);
        c.clip('evenodd');
      }
    }
    // Advance each streak in its own column with independent longitudinal phase.
    // At speed its direction fans out from the vanishing point.
    const density=Math.min(1,Math.sqrt(w*h/900000))*(.48+detail*.26);
    let start=0;
    for(let layer=0;layer<3;layer++){
      const count=Math.ceil([293,132,46][layer]*density);
      const rate=[.56,1.12,1.84][layer];
      c.globalAlpha=intensity*(night?.72:1)*(cabin?.82:1)*[.135,.21,.25][layer];
      c.strokeStyle='#e5f2ff';c.lineWidth=[.57,.81,1.05][layer]*scale;
      c.beginPath();
      for(let i=start;i<start+count;i++){
        const s=this.samples[i],phase=(s.y+t*rate*(.77+s.rate*.58))%1;
        const y=(phase*1.2-.1)*h;
        const x=((s.x+wind*phase*.46+t*.017)%1*1.18-.09)*w;
        const l=[9,19,34][layer]*scale*(.45+s.size)*(1+speed*.48);
        const dx=(wind+(x/w-.5)*speed*1.65)*l;
        const dy=(1+(y/h-.45)*speed*1.32)*l;
        c.moveTo(x,y);c.lineTo(x+dx,y+dy);
      }
      c.stroke();start+=count;
    }
    const count=Math.ceil((cabin?174:118)*density);
    const sweep=Math.sin(t*3.8)*.88;
    for(let i=0;i<count;i++){
      const s=this.samples[500+i],life=(s.phase+t*(.15+s.rate*.27))%1;
      const size=(1.1+Math.pow(s.size,3)*9.5)*scale;
      const run=life*life*(.005+.071*s.size*s.size);
      const x=(cabin?.1+s.x*.78:s.x)+(s.x-.5)*speed*run*.94;
      const y=(cabin?.14+s.y*.49:s.y)+run*(1-speed*.53);
      const center=Math.hypot((x-.5)*1.6,y-.46);
      let strength=intensity*Math.min(1,life*8,(1-life)*5)*Math.min(1,center*2.1);
      if(cabin){
        const dx=x-(x<.51?.335:.663),dy=.66-y;
        if(Math.hypot(dx*1.65,dy)<.34&&Math.abs(Math.atan2(dx*1.65,dy)-sweep)<.48)strength*=.08;
      }else if(center<.21||Math.abs(x-.5)<.137&&y>.47&&y<.78)continue;
      c.globalAlpha=strength*(night?.66:.91);
      if(size>6&&run>.018){
        c.strokeStyle='#e1eeff36';c.lineWidth=size*.26;c.beginPath();c.moveTo(x*w,y*h);
        c.quadraticCurveTo(x*w-2,y*h-run*h*.35,x*w+1,y*h-run*h*.64);c.stroke();
      }
      c.drawImage(this.drops[i%4],x*w-size,y*h-size*1.31,size*2,size*2.5);
    }
    c.restore();
  }
  clearFrame(wet){
    const canvas=this.canvas;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const dpr=Math.min(window.devicePixelRatio||1,1.5,wet?Math.sqrt(900000/Math.max(1,w*h)):1.5);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    this.ctx.setTransform(dpr,0,0,dpr,0,0);this.ctx.clearRect(0,0,w,h);
    return {w,h};
  }
  drawOverlookRain(time){
    this.canvas.classList.remove('hidden');
    const {w,h}=this.clearFrame(true),c=this.ctx;
    c.save();c.globalAlpha=.66;
    this.drawRain(c,0,w,h,false,time,null);
    c.restore();
  }
  draw(r,visible,dt,motion=true,cabin=false,weatherTime=this.time,mirror=null,detail=1,exposure=1){
    this.canvas.classList.toggle('hidden',!visible);if(!visible||!r)return;
    const {w,h}=this.clearFrame(r.wet),c=this.ctx;
    this.time+=dt;
    const focused=r.focus?.remaining>0,theme=focusType(r),power=Math.max(r.skill.intensity,focused?.9:0);
    if(r.wet)this.drawRain(c,r.speed,w,h,cabin,weatherTime,mirror,detail,exposure,r.night);
    if(power<.025||this.reduced.matches||!motion)return;
    // Keep the vanishing point and braking references unobstructed; no flashes.
    const glow=c.createRadialGradient(w*.5,h*.43,w*.27,w*.5,h*.43,w*.72);
    glow.addColorStop(0,'#3855c000');glow.addColorStop(.55,focused?theme.aura+'28':`rgba(82,95,225,${power*.16})`);glow.addColorStop(1,focused?theme.aura+'70':`rgba(95,161,245,${power*.36})`);c.fillStyle=glow;c.fillRect(0,0,w,h);
    c.save();c.globalCompositeOperation='screen';
    for(let i=0;i<36;i++){
      const a=i*2.39996,phase=(this.time*(.65+power)+i*.173)%1,rad=.32+phase*.30;
      const x=w*.5+Math.cos(a)*w*rad,y=h*.43+Math.sin(a)*h*rad;
      if(x>w*.20&&x<w*.80&&y>h*.12&&y<h*.80)continue;
      c.strokeStyle=focused?(i%3?theme.color:theme.aura):i%3?'#7ee0ff':'#b795ff';c.globalAlpha=power*(1-phase)*.65;c.lineWidth=(1+power)*Math.min(1.5,w/1000);c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(a)*w*(.02+power*.045),y+Math.sin(a)*h*(.02+power*.045));c.stroke();
    }
    if(focused&&theme.id==='drift'){
      c.globalAlpha=.40;c.strokeStyle=theme.color;c.fillStyle=theme.aura+'20';c.lineWidth=1.5;
      for(const side of [-1,1])for(let feather=0;feather<6;feather++){
        const rootX=w*.5+side*w*.06,rootY=h*.76,tipX=w*.5+side*w*(.19+feather*.023),tipY=h*(.57+feather*.025)+Math.sin(this.time*2)*h*.007;
        c.beginPath();c.moveTo(rootX,rootY);c.quadraticCurveTo(w*.5+side*w*.22,h*.73,tipX,tipY);c.quadraticCurveTo(w*.5+side*w*.13,h*.77,rootX,rootY);c.fill();c.stroke();
      }
    }
    c.restore();
  }
}
