const weather=[
  {id:'clear',day:.9,fog:[.39,.48,.58],near:240,far:1800},
  {id:'cloudy',day:.73,fog:[.45,.53,.59],near:120,far:920},
  {id:'rain',day:.63,fog:[.38,.46,.54],near:60,far:640}
];
const fixtures=['vending','trail-map','planters'];
const roadside=['cones','crates','barrier','open'];

export function chooseOverlook(previous,random=Math.random){
  const next=random(),available=fixtures.filter(item=>item!==previous?.fixture);
  return {
    weather:weather[next<.55?0:next<.80?1:2],
    fixture:available[Math.floor(random()*available.length)],
    roadside:roadside[Math.floor(random()*roadside.length)],
    accent:random()<.5?'#a83842':'#2d777e'
  };
}

function bench(g,x,z){
  for(const side of [-.76,.76]){
    g.box(x+side,.22,z,.10,.44,.42,'#373f45');
    g.box(x+side,.63,z-.19,.065,.47,.065,'#373f45');
  }
  for(const offset of [-.17,0,.17])g.box(x,.45,z+offset,1.86,.067,.13,'#775749');
  for(const height of [.63,.80])g.box(x,height,z-.23,1.86,.13,.065,'#865e4c');
}

function recyclingBin(g,x,z,color){
  g.box(x,.36,z,.42,.68,.38,color);
  g.box(x,.72,z,.45,.10,.41,'#37464e');
  g.box(x,.62,z+.196,.23,.085,.015,'#172027');
  g.box(x,.47,z+.198,.18,.11,.015,'#899f9c');
}

function vending(g,x,z,color){
  g.box(x,.075,z,.96,.15,.62,'#313a43');
  g.box(x,.96,z,1.03,1.71,.64,color);
  g.box(x-.12,1.23,z+.324,.73,.87,.016,'#c2dfde');
  const drinks=['#bd6455','#5b9390','#ceaa6a','#adc6be','#687eae'];
  for(let row=0;row<3;row++){
    const y=1.03+row*.23;
    g.box(x-.12,y-.095,z+.339,.69,.034,.02,'#687a84');
    for(let col=0;col<5;col++){
      const drinkX=x-.37+col*.125;
      g.box(drinkX,y,z+.347,.064,.135,.025,drinks[(col+row*2)%drinks.length]);
      g.box(drinkX,y+.073,z+.347,.039,.025,.02,'#4c6262');
    }
  }
  g.box(x,.42,z+.329,.57,.16,.025,'#26323d');
  g.box(x+.33,.92,z+.327,.14,.35,.016,'#cad1cf');
  g.box(x+.33,1.02,z+.339,.09,.063,.014,'#385d5b');
  g.box(x+.33,.89,z+.338,.06,.022,.018,'#52626b');
}

function trailMap(g,x,z){
  for(const side of [-.66,.66])g.box(x+side,.81,z,.10,1.62,.11,'#3d494b');
  g.box(x,1.18,z,1.5,.79,.13,'#4c574f');
  g.box(x,1.17,z+.071,1.31,.64,.018,'#b7c4ae');
  g.box(x,1.44,z+.085,1.29,.095,.018,'#4e746e');
  for(const [offset,y,width,color] of [[-.27,1.26,.39,'#76997c'],[.24,1.10,.47,'#84a88d'],[-.17,1.00,.52,'#67958a']]){
    g.box(x+offset,y,z+.086,width,.09,.012,color);
  }
  const route=[[-.44,1.05],[-.22,1.18],[.04,1.12],[.27,1.27],[.44,1.20]];
  for(let i=1;i<route.length;i++){
    const [a,b]=[route[i-1],route[i]],width=.014;
    g.quad([x+a[0],a[1]-width,z+.099],[x+b[0],b[1]-width,z+.099],
      [x+b[0],b[1]+width,z+.099],[x+a[0],a[1]+width,z+.099],'#c78d53');
  }
  g.box(x,1.60,z,1.65,.08,.40,'#35434b');
}

function planters(g,x,z){
  for(const [offset,width] of [[-.62,.9],[.56,1.12]]){
    g.box(x+offset,.24,z,width,.48,.52,'#596b65');
    g.box(x+offset,.44,z,width+.07,.09,.58,'#78877d');
    for(let i=0;i<5;i++)g.cone(x+offset+(i-2)*.15,.43,z+Math.sin(i*2)*.13,.20,.27+(i%3)*.09,
      ['#556e52','#7b8555','#4e6355'][i%3],7);
  }
}

function cone(g,x,z){
  g.box(x,.035,z,.39,.07,.39,'#353b41');
  const radius=[.175,.111,.086,.025],height=[.06,.29,.38,.59];
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,b=(i+1)*Math.PI/4;
    const point=(level,angle)=>[x+Math.cos(angle)*radius[level],height[level],z+Math.sin(angle)*radius[level]];
    for(let level=0;level<3;level++)g.quad(point(level,a),point(level+1,a),point(level+1,b),point(level,b),
      level===1?'#dedbc3':'#c76138');
  }
}

function crate(g,x,y,z,color){
  g.box(x,y+.17,z,.55,.34,.41,color);
  for(const offset of [-.12,.12])g.box(x,y+.18+offset,z+.211,.47,.035,.025,'#aaa08b');
  g.box(x,y+.22,z+.225,.18,.055,.013,'#302d2c');
}

export function buildOverlookDecor(g,layout){
  bench(g,-.45,-5.95);
  recyclingBin(g,1.0,-5.83,'#4f6d6f');
  recyclingBin(g,1.47,-5.83,'#617271');
  // Every temporary group is behind the parked player's car and below the horizon.
  if(layout.fixture==='vending'){
    vending(g,-3.45,-4.75,layout.accent);
    recyclingBin(g,-2.59,-4.80,'#384952');
  }else if(layout.fixture==='trail-map')trailMap(g,-3.05,-4.62);
  else planters(g,-3.05,-4.62);

  if(layout.roadside==='cones'){
    for(const [x,z] of [[-.98,-2.86],[.65,-3.16],[2.4,-3.41]])cone(g,x,z);
  }else if(layout.roadside==='crates'){
    crate(g,.55,0,-3.85,'#806452');crate(g,.55,.34,-3.85,'#667176');crate(g,1.16,0,-3.99,'#726751');
  }else if(layout.roadside==='barrier'){
    for(const x of [.35,2.0]){
      g.box(x,.065,-3.74,.35,.13,.35,'#3f444a');
      g.box(x,.48,-3.74,.08,.83,.08,'#59616a');
    }
    g.box(1.175,.62,-3.73,1.8,.18,.08,'#494f55');
    for(let i=0;i<5;i++)g.box(.51+i*.33,.62,-3.676,.19,.16,.016,'#b8a35e');
    cone(g,2.42,-3.34);
  }
}
