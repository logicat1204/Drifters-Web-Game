const clothes={
  male:[
    ['boutique-01','Top negro y violeta','Black and violet top',700],
    ['boutique-02','Top acanalado granate','Burgundy ribbed top',750],
    ['boutique-03','Camiseta entallada esmeralda','Fitted emerald tank',800],
    ['boutique-04','Mono naranja y marfil','Orange and ivory racing suit',950],
    ['boutique-05','Mono de piloto escarlata','Scarlet racing suit',1000],
    ['boutique-06','Mono de piloto plata','Silver racing suit',1050],
    ['boutique-07','Esmoquin azul noche','Midnight tuxedo',1200],
    ['boutique-08','Traje gris de tres piezas','Charcoal three-piece suit',1100],
    ['boutique-09','Chaqueta de gala marfil','Ivory dinner jacket',1100],
    ['boutique-10','Traje de terciopelo granate','Burgundy velvet suit',1250],
  ],
  female:[
    ['boutique-01','Bañador negro y escarlata','Black and scarlet swim top',950,true],
    ['boutique-02','Bikini retro turquesa','Retro turquoise bikini top',1000,true],
    ['boutique-03','Bikini deportivo cobalto','Cobalt sport bikini top',1050,true],
    ['boutique-04','Bañador coral','Coral swim top',1000,true],
    ['boutique-05','Bustier negro de encaje','Black lace bustier',1200,true],
    ['boutique-06','Corpiño satinado rubí','Ruby satin bodice',1250,true],
    ['boutique-07','Corpiño marfil','Ivory bodice',1350,true],
    ['boutique-08','Traje de piloto magenta','Magenta racing suit',1150,true],
    ['boutique-09','Traje blanco y naranja','White and orange racing suit',1250],
    ['boutique-10','Traje violeta y plata','Violet and silver racing suit',1450],
  ],
};

export const STUDIO_SHOP=Object.entries(clothes).flatMap(([base,items])=>
  items.map(([key,name,nameEn,price,fullArms])=>({
    id:`studio.${base}.outfit.${key}`,key,name,nameEn,price,slot:'outfit',bases:[base],
    rig:`studio-${base}-v1`,rarity:price>=1100?'legendary':'rare',starter:false,studio:true,
    ...(fullArms?{fullArms:true}:{})
  }))
);
