import {arrivalTiles} from './arrival-tiles.mjs';
// The track renderer shares one 8x8 atlas between all regions.
export const tracksidePacks={
 2:['house_japanese_a','house_japanese_b','curve_mirror','roadside_shrine','sign_falling_rocks','sign_slippery','storage_shed','bus_stop_sign','power_pylon','tree_pine','tree_maple','boulder_c','wooden_fence'],
 3:['race_start_gate','race_finish_gate','flag_pole_checkered','event_tent','person_marshal','person_cheer','person_flag','car_parked_blue','car_parked_white','car_parked_silver','mailbox_japan','fire_hydrant','konbini','ramen_shop','street_sign_blue','barrier_fence_banner'],
 4:['vending_machine_lit','chochin_string_6','neon_sign_hotel','neon_sign_ramen'],
 5:['toolbox_small','oil_barrel']
};
const textures={
 2:['plaster_wall','roof_tile','curve_mirror','sign_falling_rocks','sign_slippery','wall_mossy','wood_planks','sprite_bamboo','sprite_fern','sprite_ginkgo','sprite_hydrangea','sprite_maple_red','sprite_sakura','sprite_susuki','slope_lattice'],
 3:['banner_checker','banner_stripes','flag_checker','konbini_sign','noren_red','sign_blue_direction'],
 4:['chochin_lantern','neon_hotel','neon_ramen']
};
// Opaque vector artwork keeps the lettering legible on a shallow, wide panel.
function banner(){
 const path='M0 40V0H27L33 6V19L27 25H21L34 40H21L9 25V40ZM9 8V17H24V8Z M37 16H51V24H37Z M57 40V0H83L90 7V33L83 40ZM66 8V32H81V8Z M96 40V0H123L129 6V19L123 25H117L130 40H117L105 25V40ZM105 8V17H120V8Z M135 0H165V8H144V16H162V24H144V32H165V40H135Z M169 40L181 0H197L208 40H198L196 32H181L179 40ZM183 24H194L189 7Z M213 40V0H224L234 19L244 0H255V40H246V15L236 33H232L222 15V40Z';
 return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="80">
 <rect width="640" height="80" fill="#101f31"/>
 <path fill="#ef493c" d="M0 0H150L100 80H0Z M481 80L531 0H640V80Z"/>
 <path fill="#ffb432" d="M116 80L166 0H178L128 80Z M455 80L505 0H517L467 80Z"/>
 <path fill="white" fill-rule="evenodd" transform="translate(174 16) scale(1.2) skewX(-12)" d="${path}"/>
 </svg>`);
}
// A seamless canopy mask. The shader projects it in world space on the pavement.
function canopy(){
 let seed=75;
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 let leaves='';
 for(let i=0;i<44;i++){
  const x=rand()*240,y=rand()*240;
  for(let j=0;j<70;j++){
   const a=rand()*6.283,r=rand()*30,cx=(x+Math.cos(a)*r+240)%240,cy=(y+Math.sin(a)*r+240)%240;
   const rx=2+rand()*5,ry=1+rand()*3;
   for(const dx of [0,cx<8?240:-240])for(const dy of [0,cy<8?240:-240]){
    if(cx+dx < -8||cy+dy < -8)continue;
    leaves+='<ellipse cx="'+(cx+dx)+'" cy="'+(cy+dy)+'" rx="'+rx+'" ry="'+ry+'"/>';
   }
  }
 }
 return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="white"/><g opacity=".82">'+leaves+'</g></svg>');
}
export function tracksideTiles(){
 const tiles=[];
 for(const [pack,names] of Object.entries(textures))for(const name of names){
  const input=new URL('../assets/touge_city_assets_part'+pack+'/textures/'+name+'.png',import.meta.url);
  tiles.push({name,input});
 }
 return [...tiles,{name:'race_logo',input:banner()},{name:'canopy',input:canopy()},...arrivalTiles()];
}
