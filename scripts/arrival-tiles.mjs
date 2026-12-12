// Vector artwork baked into the spare cells of the environment atlas.
// A Japanese font is only required on the machine rebuilding the atlas.
const svg=body=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" font-family="Yu Gothic, Noto Sans CJK JP, sans-serif" font-weight="700" text-anchor="middle">${body}</svg>`);
function boards(rows){
 return svg(rows.map(([jp,en,bg,fg],i)=>`<g transform="translate(0 ${192*i})">
  <rect width="768" height="192" fill="${bg}"/>
  <rect x="12" y="10" width="744" height="172" rx="9" fill="none" stroke="${fg}" stroke-width="5"/>
  <text x="384" y="106" font-size="86" fill="${fg}">${jp}</text>
  <text x="384" y="160" font-family="Arial" font-size="39" letter-spacing="4" fill="${fg}">${en}</text></g>`).join(''));
}
function windows(){
 const row=Array.from({length:8},(_,i)=>`<g transform="translate(${i*96})">
  <rect width="90" height="768" fill="url(#light)"/>
  <path stroke="#795039" stroke-width="5" d="M30 0V768 M60 0V768 M0 190H90 M0 360H90 M0 510H90"/>
  <rect y="590" width="90" height="178" fill="#75472f"/>
  <path d="M10 750V600H80V750Z" fill="#593726"/></g>`).join('');
 return svg(`<defs><linearGradient id="light" x2="0" y2="1"><stop stop-color="#ffdf91"/><stop offset=".62" stop-color="#fff1c7"/><stop offset="1" stop-color="#c78746"/></linearGradient></defs>
 <rect width="768" height="768" fill="#382721"/>${row}
 <path stroke="#35221c" stroke-width="21" d="M0 15H768 M0 170H768 M0 580H768 M0 756H768 M193 0V768 M383 0V768 M575 0V768"/>`);
}
export function arrivalTiles(){
 const blue='#14569f',ink='#233335',white='#fffbed';
 return [
  {name:'arrival_boards',input:boards([
   ['道 の 駅','ROADSIDE STATION','#214f4d',white],
   ['峠 の 茶 屋','MOUNTAIN TEA HOUSE','#802a1f',white],
   ['展 望 台','SKY LOUNGE','#24445c',white],
   ['海 岸 通 り','SEASIDE AVENUE',blue,white]
  ])},
  {name:'arrival_windows',input:windows()},
  {name:'arrival_signs',input:boards([
   ['←　市 街 地　→','CITY CENTER',blue,white],
   ['P　駐 車 場','PARKING',blue,white],
   ['観 光 案 内 所','INFORMATION',white,ink],
   ['温 泉 旅 館','HOT SPRING INN','#722735',white]
  ])}
 ];
}
