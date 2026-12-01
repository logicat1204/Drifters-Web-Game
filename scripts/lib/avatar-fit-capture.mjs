import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
export async function femaleFitSnapshot(refresh=false){
 const hash=createHash('sha256').update(await readFile('assets/avatars/3d/models/female-v1.vrm')).digest('hex'),file='data/avatar-wardrobe/female-fit-v1.json';
 if(!refresh)try{const data=JSON.parse(await readFile(file,'utf8'));if(data.sourceHash===hash&&data.parts)return data;}catch{}
 process.env.DB_BACKEND='sqlite';process.env.DB_PATH=':memory:';const {server,store}=await import('../../server.mjs');await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}),page=await browser.newPage();
 try{
  await page.goto(`http://127.0.0.1:${server.address().port}/tests/avatar-3d-fixture.html`);await page.waitForFunction(()=>window.ready);
  const snapshot=await page.evaluate(async()=>{
   const {Vector3}=await import('three');await viewer.setAppearance(defaults('female'));viewer.applyPose('relaxed');
   const skin=[],debug=[];viewer.vrm.scene.traverse(m=>{if(m.isMesh)debug.push([m.name,m.isSkinnedMesh,(Array.isArray(m.material)?m.material:[m.material]).map(x=>x.name)]);if(m.isSkinnedMesh&&(Array.isArray(m.material)?m.material:[m.material]).some(x=>/Body_00_SKIN/.test(x.name)))skin.push(m);});
   if(!skin.length)throw Error('La base no tiene una malla de cuerpo utilizable: '+JSON.stringify(debug.slice(0,20)));
   const bones=skin[0].skeleton.bones,names=bones.map(b=>b.name),rigInverse=viewer.vrm.scene.matrixWorld.clone().invert(),boneMatrices=bones.map(b=>rigInverse.clone().multiply(b.matrixWorld).toArray()),position=[],weights=[],joints=[],index=[],parts=[],seen=new Map();
   for(const mesh of skin){const local=new Map();for(const i of mesh.geometry.index.array){if(local.has(i))continue;const p=mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld),key=p.toArray().map(n=>n.toFixed(6)).join(',')+':'+[0,1,2,3].map(k=>mesh.geometry.attributes.skinIndex.getComponent(i,k)).join(',');let id=seen.get(key);if(id===undefined){id=position.length/3;seen.set(key,id);position.push(...p.toArray().map(n=>+n.toFixed(7)));for(let k=0;k<4;k++){const bone=mesh.skeleton.bones[mesh.geometry.attributes.skinIndex.getComponent(i,k)];joints.push(names.indexOf(bone.name));weights.push(mesh.geometry.attributes.skinWeight.getComponent(i,k));}}local.set(i,id);}const triangles=Array.from(mesh.geometry.index.array,i=>local.get(i));index.push(...triangles);parts.push({primitive:mesh.userData.avatarPrimitive,index:triangles});}
   const landmarks=Object.fromEntries(['hips','spine','chest','upperChest','neck','head','leftUpperArm','leftLowerArm','leftHand','rightUpperArm','leftUpperLeg','leftLowerLeg','leftFoot','leftToes'].map(name=>[name,viewer.vrm.humanoid.getRawBoneNode(name)?.getWorldPosition(new Vector3()).toArray()]));
   return {names,boneMatrices,position,weights,joints,index,landmarks,parts};
  });snapshot.sourceHash=hash;await mkdir('data/avatar-wardrobe',{recursive:true});await writeFile(file,JSON.stringify(snapshot));return snapshot;
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));store.close();}
}
