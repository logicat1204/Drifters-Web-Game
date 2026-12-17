export const ROUND_TRIP_TRACK='akina';
export const ROUND_TRIP_START=12;
export const ROUND_TRIP_RIVAL={
  id:'ren-akina',name:'REN',short:'REN',car:'180sx',code:'180SX',color:'#7aafd1',
  level:2,style:'Complete',gridPace:.972
};
export const TURN_LANE_EDGE=2.35;
export const TURN_TIMING_SECONDS=2;

// An arc and two merging lanes fit inside the arrival apron at either end.
export function turnaroundPath(origin){
  const reach=14,radius=5.5,points=[];
  const smooth=x=>x*x*(3-2*x);
  const append=(x,z)=>{
    const last=points.at(-1);
    points.push({x,z,s:last?last.s+Math.hypot(x-last.x,z-last.z):0});
  };
  for(let i=0;i<=24;i++)append(-radius*smooth(i/24),reach*i/24);
  for(let i=1;i<=32;i++){
    const a=Math.PI*i/32;
    append(-radius*Math.cos(a),reach+radius*Math.sin(a));
  }
  for(let i=1;i<=24;i++)append(radius*smooth(1-i/24),reach*(1-i/24));
  const length=points.at(-1).s,c=Math.cos(origin.heading),s=Math.sin(origin.heading);
  return {length,at(distance){
    const d=Math.max(0,Math.min(length,distance));
    const end=points.findIndex(p=>p.s>d);
    const i=end<0?points.length-2:end-1,a=points[i],b=points[i+1];
    const blend=(d-a.s)/(b.s-a.s);
    let x,z,dx,dz,ddx,ddz;
    if(i>=24&&i<56){
      const angle=Math.PI*(i-24+blend)/32;
      x=-radius*Math.cos(angle);z=reach+radius*Math.sin(angle);
      dx=radius*Math.sin(angle);dz=radius*Math.cos(angle);
      ddx=radius*Math.cos(angle);ddz=-radius*Math.sin(angle);
    }else{
      const outbound=i<24,sign=outbound?-1:1;
      const u=outbound?(i+blend)/24:1-(i-56+blend)/24;
      x=sign*radius*smooth(u);z=reach*u;
      dx=-6*radius*u*(1-u);dz=-sign*reach;
      ddx=sign*radius*(6-12*u);ddz=0;
    }
    const angle=Math.atan2(dx,dz);
    const heading=dz<0&&angle<0?angle+2*Math.PI:angle;
    const curve=(dz*ddx-dx*ddz)/Math.hypot(dx,dz)**3;
    return {x:origin.x+x*c+z*s,y:origin.y,z:origin.z-x*s+z*c,heading:origin.heading+heading,curve};
  }};
}

export function turningAround(race){
  const route=race?.track.roundTrip;
  return !!route&&race.s>=route.turnStart&&race.s<route.returnStart;
}
export function assistedTurn(race){
  return race?.turnControl!=='manual'&&turningAround(race);
}

// Fade the narrower lane and low-speed steering lock across the apron joins.
export function turnLaneAmount(track,s){
  const route=track?.roundTrip;
  if(!route)return 0;
  const t=Math.max(0,Math.min(1,(s-route.turnStart)/7,(route.returnStart-s)/7));
  return t*t*(3-2*t);
}

export function roundTripCamera(race,worldAt){
  const p=worldAt(race.track,race.s,race.lateral);
  const route=race.track.roundTrip,t=(race.s-route.turnStart)/(route.returnStart-route.turnStart);
  const anchor=route.apron,blend=Math.sin(Math.PI*t)**.85;
  const perfect=race.turnTiming?.hits===3;
  const chaseX=p.x-Math.sin(p.heading)*8,chaseZ=p.z-Math.cos(p.heading)*8;
  const outerX=anchor.x+Math.cos(anchor.heading)*18+Math.sin(anchor.heading)*16;
  const outerZ=anchor.z-Math.sin(anchor.heading)*18+Math.cos(anchor.heading)*16;
  return {
    eye:[chaseX+(outerX-chaseX)*blend,p.y+3.6+blend*5,chaseZ+(outerZ-chaseZ)*blend],
    target:[p.x,p.y+.85,p.z],fov:56+(perfect?7*blend:0)
  };
}
