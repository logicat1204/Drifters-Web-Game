import {ALL_CARS,STARTER_CARS} from '../js/sim.mjs';
import {FOCUS_TYPES} from '../js/focus.mjs';
import {stockBuild,validateBuild} from '../js/tuning.mjs';

export function readLocalLoadout(header){
  if(typeof header!=='string'||header.length>2048)throw Error('Configuración de carrera inválida.');
  const data=JSON.parse(Buffer.from(header,'base64url'));
  const displayName=typeof data.name==='string'?data.name.normalize('NFKC').replace(/[\p{Cc}\p{Cf}<>]/gu,'').trim().slice(0,20):'';
  if(!displayName||!ALL_CARS.some(car=>car.id===data.car))throw Error('Configuración de carrera inválida.');
  const starter=STARTER_CARS.find(car=>car.id===data.starter)?.id||STARTER_CARS[0].id;
  const focus=Object.hasOwn(FOCUS_TYPES,data.focus)?data.focus:'balance';
  return {displayName,car:data.car,starter,build:validateBuild(data.build),focus,focusEnabled:data.focusEnabled===true};
}

export function onlinePilot(identity,account,ranked=false){
  const local=identity?.localLoadout;
  if(!local||!account?.hasEmail)return account;
  if(ranked&&account.onboarded)return account;
  const defaultCar=ranked?local.starter:local.car;
  return {...account,onboarded:true,displayName:local.displayName,defaultCar,
    garage:{[defaultCar]:{build:ranked?stockBuild():local.build}},
    focusType:ranked?'balance':local.focus,focusUnlocked:!ranked&&local.focusEnabled?[local.focus]:[]};
}
