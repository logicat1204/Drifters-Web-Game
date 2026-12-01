import {Mesh,MeshBasicMaterial,Raycaster,Vector3,DoubleSide} from 'three';
import {MeshBVH,acceleratedRaycast} from 'three-mesh-bvh';
const point=(fit,i)=>new Vector3().fromArray(fit.position,i*3);
export function clothingMask(fit,geometries,alphas){
 const meshes=geometries.map(({geometry,material})=>{geometry.boundsTree=new MeshBVH(geometry,{maxLeafSize:12});const mesh=new Mesh(geometry,new MeshBasicMaterial({side:DoubleSide}));mesh.raycast=acceleratedRaycast;mesh.userData.alpha=alphas[material];return mesh;}),ray=new Raycaster();ray.firstHitOnly=true;
 function covered(p){
  let center=new Vector3(0,p.y,.01);
  if(p.y<.95||Math.abs(p.x)>.13){const sign=Math.sign(p.x)||1,names=p.y<.95?['leftUpperLeg','leftLowerLeg','leftFoot']:['leftUpperArm','leftLowerArm','leftHand'];let distance=Infinity;for(let i=0;i<2;i++){const a=new Vector3(...fit.landmarks[names[i]]),b=new Vector3(...fit.landmarks[names[i+1]]);a.x=Math.abs(a.x)*sign;b.x=Math.abs(b.x)*sign;const ab=b.clone().sub(a),t=Math.max(0,Math.min(1,p.clone().sub(a).dot(ab)/ab.lengthSq())),q=a.addScaledVector(ab,t),d=q.distanceToSquared(p);if(d<distance){distance=d;center=q;}}}
  const outward=p.clone().sub(center);if(outward.lengthSq()<1e-9)return false;outward.normalize();const start=p.clone().addScaledVector(outward,.18);start.x*=-1;start.z*=-1;const direction=outward.clone().negate();direction.x*=-1;direction.z*=-1;ray.set(start,direction);ray.far=.24;const hit=ray.intersectObjects(meshes,false)[0];if(!hit)return false;
  const alpha=hit.object.userData.alpha;if(!alpha||!hit.uv)return true;if(alpha.factor<.95)return false;
  if(alpha.pixels){const u=((hit.uv.x%1)+1)%1,v=((hit.uv.y%1)+1)%1,x=Math.min(alpha.width-1,Math.floor(u*alpha.width)),y=Math.min(alpha.height-1,Math.floor(v*alpha.height));if(alpha.pixels[(y*alpha.width+x)*4+3]<244)return false;}
  return true;
 }
 const primitives={};for(const part of fit.parts){const bytes=Buffer.alloc(Math.ceil(part.index.length/3/8));for(let t=0;t<part.index.length;t+=3){const a=point(fit,part.index[t]),b=point(fit,part.index[t+1]),c=point(fit,part.index[t+2]),center=a.clone().add(b).add(c).multiplyScalar(1/3);if(covered(center)&&[a,b,c].every(covered))bytes[(t/3)>>3]|=1<<((t/3)%8);}primitives[part.primitive]=bytes.toString('base64');}
 for(const mesh of meshes)mesh.material.dispose();return {modelRevision:fit.sourceHash.slice(0,8),primitives};
}
