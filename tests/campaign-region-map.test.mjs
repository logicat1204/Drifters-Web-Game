import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CAMPAIGN_CHAPTERS} from '../js/campaign.mjs';
import {campaignEvents,CAMPAIGN_CHESTS} from '../js/campaign-events.mjs';
import {campaignRegionCoordinates} from '../js/campaign-region-map.js';

function checkPositions(chapter,events,chest){
  const positions=campaignRegionCoordinates(chapter,events,chest);
  assert.equal(positions.size,events.length+(chest?1:0));
  for(const [id,point] of positions){
    assert.equal(point?.length,2,id);
    assert.ok(point.every(value=>Number.isFinite(value)&&value>=10&&value<=90),id);
  }
  assert.equal(new Set([...positions.values()].map(point=>point.join(','))).size,positions.size);
  return positions;
}

test('every campaign region has valid event and chest coordinates in every season',()=>{
  for(const season of ['dry','rain','ngplus'])for(const chapter of CAMPAIGN_CHAPTERS){
    const events=campaignEvents(season).filter(event=>event.chapter===chapter.id);
    if(!events.length)continue;
    checkPositions(chapter,events,season==='dry'?CAMPAIGN_CHESTS.find(chest=>chest.chapter===chapter.id):null);
  }
});

test('Tsubaki draws all five events including Go Hojo and retains the reward chest',()=>{
  const chapter=CAMPAIGN_CHAPTERS.find(chapter=>chapter.id==='tsubaki');
  const events=campaignEvents().filter(event=>event.chapter===chapter.id);
  assert.equal(events.length,5);
  assert.equal(events[1].baseId,'go-hojo');
  const positions=checkPositions(chapter,events,CAMPAIGN_CHESTS.find(chest=>chest.chapter===chapter.id));
  assert.equal(positions.size,6);
});

test('a region can gain or lose events without outgrowing its authored layout',()=>{
  for(const count of [1,2,3,4,5,6,8]){
    checkPositions({id:'tsubaki'},Array.from({length:count},(_,index)=>({id:'event-'+index})),{id:'chest-tsubaki'});
  }
});
