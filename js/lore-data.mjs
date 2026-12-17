export const GUIDE_DEFAULTS={
  garage:{image:'/assets/lore/garage.webp',es:'Desde aquí puedes seleccionar el auto que quieras conducir. Para mejorarlo, haz clic en Mejorar o selecciona el botón y presiona Enter.',en:'Choose the car you want to drive here. To upgrade it, click Upgrade or select the button and press Enter.'},
  shop:{image:'/assets/lore/shop.webp',es:'Aquí puedes comprar nuevos vehículos, cosméticos y tarjetas coleccionables. También puedes vender tus tarjetas. ¡Con un poco de suerte, puede ser un buen negocio!',en:'Buy new cars, cosmetics and collectible cards here. You can sell your cards too. With a little luck, it could be good business!'},
  campaign:{image:'/assets/lore/campaign.webp',es:'Supera los eventos y desafíos que plantean tus rivales y conviértete en el mejor piloto de todo Japón.',en:'Take on your rivals’ events and challenges and become the best driver in Japan.'}
};

export const LORE_FONTS={
  sans:'Arial, sans-serif',display:'Impact, sans-serif',serif:'Georgia, serif',
  mono:'Consolas, monospace',rounded:'Trebuchet MS, sans-serif',classic:'Times New Roman, serif'
};

export const loreStoryKey=(stage,locale,phase)=>[stage.season||'dry',stage.baseId||stage.id,locale,phase].join(':');
export const defaultWorldPosition=(chapter,index,length)=>[
  length===1?50:12+76*index/(length-1),
  Math.max(16,Math.min(80,chapter.map?.y??50))
];
