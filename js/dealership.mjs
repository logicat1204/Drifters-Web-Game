const mfGhostRivalCars=new Set(['m6f13','gt3','amggtr']);
const mfGhostCars=new Set(['alfa4c','exige','gt3rs','r8','civic','ferrari488','grsupra','a110','cayman','gt86','gt86turbo',...mfGhostRivalCars]);

export const carEra=car=>mfGhostCars.has(car.id)?'mf-ghost':'initial-d';

export function shopCar(car){
  const era=carEra(car);
  return {...car,era,kind:'car'};
}
