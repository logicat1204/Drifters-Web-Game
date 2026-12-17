// Competition class and the actual price in the dealership.
const catalog={
  ae86:[1,750],na6ce:[1,900], '180sx':[1,1000,'balanced'],rx7:[1,1100],r32:[1,1200],
  silvia:[1,1300],mr2:[1,1400],s14:[1,1500,'balanced'],ae86coupe:[1,1600],
  nb8c:[2,2800],eg6:[2,2900],zzw30:[2,3000,'agile'],sxe10:[2,3100,'balanced'],
  ek9:[2,3200],sileighty:[2,3300],dc2:[2,3400,'balanced'],evo3:[2,3500,'power'],
  s15:[2,3600],z33:[2,3700],er34:[2,3800],s2000:[2,3900],supra:[2,4100],
  ek9spoon:[3,7500,'agile'],ae86carbon:[3,7700,'agile'],evo5:[3,7800],fc3s:[3,7900],
  r32v2:[3,8000],evo6:[3,8100,'power'],evo7:[3,8200],rx7amemiya:[3,8300],
  r34:[3,8500],nsx:[3,8700,'balanced'],gt86:[3,7600,'agile'],civic:[3,7900],alfa4c:[3,8200],
  a110:[4,13100],exige:[4,13300,'balanced'],gt3:[4,13500],grsupra:[4,13600,'power'],
  m6f13:[4,13800],amggtr:[4,14000,'power'],cayman:[4,14200],r8:[4,14500,'power'],
  gt86turbo:[4,14800,'agile'],ferrari488:[4,15500],gt3rs:[4,16000]
};
const stockStatOverrides={r32:[91,88,91]};

export function balanceCar(car){
  const [competitionTier,price,profile=car.profile]=catalog[car.id];
  const points=[0,270,290,310,330][competitionTier];
  const scale=[17,1.2,75];
  const strengths=[car.accel/scale[0],car.grip/scale[1],car.max/scale[2]];
  const total=strengths.reduce((sum,value)=>sum+value,0);
  const shares=strengths.map(value=>value*points/total);
  const rounded=shares.map(Math.floor);
  const remainders=rounded.map((value,index)=>({index,remainder:shares[index]-value})).sort((a,b)=>b.remainder-a.remainder);
  const remaining=points-rounded.reduce((sum,value)=>sum+value,0);
  for(const {index} of remainders.slice(0,remaining))rounded[index]++;
  const stats=stockStatOverrides[car.id]||rounded;
  const rivalSetup={accel:car.accel,grip:car.grip,max:car.max,profile:car.profile};
  return {...car,rivalSetup,competitionTier,price,profile,stats,accel:stats[0]*scale[0]/100,grip:stats[1]*scale[1]/100,max:stats[2]*scale[2]/100};
}
