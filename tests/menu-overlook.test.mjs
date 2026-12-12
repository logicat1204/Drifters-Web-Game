import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chooseOverlook,buildOverlookDecor} from '../js/menu-overlook.mjs';
import {parseStaticSceneModel} from '../js/static-scene-model.mjs';

const sequence=(...values)=>()=>values.shift();

test('the overlook picks stable arrangements with clear, cloudy and rainy visits',()=>{
  const clear=chooseOverlook(null,sequence(.11,.1,.1,.1));
  const cloudy=chooseOverlook(clear,sequence(.70,.1,.4,.8));
  const rainy=chooseOverlook(cloudy,sequence(.95,.9,.7,.4));
  assert.deepEqual([clear.weather.id,cloudy.weather.id,rainy.weather.id],['clear','cloudy','rain']);
  assert.deepEqual([clear.fixture,cloudy.fixture,rainy.fixture],['vending','trail-map','planters']);
  assert.deepEqual([clear.roadside,cloudy.roadside,rainy.roadside],['cones','crates','barrier']);
  assert.ok(rainy.weather.far<cloudy.weather.far);
  for(const layout of [clear,cloudy,rainy]){
    let triangles=0;
    const geometry={box(x,y,z,w,h,d){
      assert.ok([x,y,z,w,h,d].every(Number.isFinite));
      assert.ok(z+d/2<-2&&y+h/2<2);
      triangles+=12;
    },quad(){triangles+=2;},cone(_x,_y,_z,_radius,_height,_color,sides){triangles+=sides;}};
    buildOverlookDecor(geometry,layout);
    assert.ok(triangles>150&&triangles<1000);
  }
});

test('the scenery loader keeps the dimensions, materials and transforms of a static prop',()=>{
  const file=new URL('../assets/touge_city_assets_part4/models/vending_machine_lit.glb',import.meta.url);
  const buffer=Uint8Array.from(readFileSync(file)).buffer;
  const prop=parseStaticSceneModel(buffer,{assetUrl:file,worldScale:2,offset:[3,0,-5]});
  assert.equal(prop.triangles,60);
  assert.equal(prop.batches.length,5);
  assert.equal(prop.batches.reduce((sum,batch)=>sum+batch.count,0),180);
  assert.ok(prop.batches.every(batch=>batch.data.every(Number.isFinite)));
  assert.ok(Math.abs(prop.batches.flatMap(batch=>Array.from(batch.data).filter((_,i)=>i%8===1)).reduce((min,y)=>Math.min(min,y),Infinity)-.005)<1e-6);
  assert.throws(()=>parseStaticSceneModel(new ArrayBuffer(4)),/GLB inválido/);
});
