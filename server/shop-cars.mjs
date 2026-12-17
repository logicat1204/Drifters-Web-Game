import {ALL_CARS} from '../js/sim.mjs';
import {campaignEvent,eventAvailable,eventCleared} from '../js/campaign-events.mjs';
import {shopCar} from '../js/dealership.mjs';

export const shopCars=ALL_CARS.map(shopCar).sort((a,b)=>a.competitionTier-b.competitionTier||a.price-b.price||a.id.localeCompare(b.id));
export const mfGhostDealerOpen=cleared=>eventAvailable(campaignEvent('trial-odawara'),cleared);

export function shopCarLock(car,cleared){
  const completed=id=>eventCleared(campaignEvent(id),cleared);
  if(car.era==='mf-ghost'){
    if(!mfGhostDealerOpen(cleared))return 'Desbloquea el mundo MF Ghost en campaña para comprar este auto.';
    if(['gt3rs','ferrari488'].includes(car.id)&&!completed('kanata-final'))return 'Completa Manazuru para comprar este auto.';
    if(car.competitionTier===4&&!completed('akaba'))return 'Completa Ashinoko para comprar este auto.';
  }else if(car.competitionTier===3&&!completed('godhand-campaign')){
    return 'Completa Tsukuba para comprar este auto.';
  }else if(car.competitionTier===2&&!completed('mako-campaign')){
    return 'Completa Usui para comprar este auto.';
  }
  return null;
}

export function assertShopEra(car,cleared){
  const lock=shopCarLock(car,cleared);
  if(lock)throw Object.assign(Error(lock),{status:409});
}
