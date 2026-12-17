import {test} from 'node:test';import assert from 'node:assert/strict';
import {campaignEvents} from '../js/campaign-events.mjs';import {ALL_CARS} from '../js/sim.mjs';import {shopCars} from '../server/shop-cars.mjs';import {CampaignTargets} from '../server/campaign-targets.mjs';
test('Go Hojo precedes Shinji on Tsubaki in all campaign cycles and has his own NSX and configuration',()=>{for(const season of ['dry','rain','ngplus']){const events=campaignEvents(season).filter(e=>e.chapter==='tsubaki'),go=events.findIndex(e=>e.baseId==='go-hojo');assert.ok(go>0);assert.equal(events[go+1].baseId,'shinji-campaign');assert.equal(events[go].car,'nsx');assert.ok(new CampaignTargets().rival(events[go]).targetTimeSec>0);}});
test('the dealership orders each series by tier and price',()=>{
  for(const era of ['initial-d','mf-ghost']){
    const cars=shopCars.filter(car=>car.era===era);
    for(let index=1;index<cars.length;index++){
      const previous=cars[index-1],current=cars[index];
      assert.ok(previous.competitionTier<current.competitionTier||
        previous.competitionTier===current.competitionTier&&previous.price<=current.price);
    }
  }
  const cars=shopCars.filter(car=>car.era==='mf-ghost');
  const basic=cars[0],turbo=cars.find(car=>car.id==='gt86turbo');
  assert.equal(basic.id,'gt86');
  assert.equal(basic.competitionTier,3);
  assert.equal(turbo.competitionTier,4);
  assert.ok(turbo.price>basic.price&&turbo.max>basic.max&&turbo.accel>basic.accel);
  assert.equal(ALL_CARS.find(car=>car.id==='nsx').drive,'MR');
});
