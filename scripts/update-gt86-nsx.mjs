// Targeted additions to the existing, authored low-poly cars. No Blender needed.
import {readFile,writeFile,mkdir,copyFile,access} from 'node:fs/promises';
import {parseVehicleModel} from '../js/vehicle-model.mjs';
import {GlbWriter} from './lib/avatar-glb.mjs';
const dir='assets/cars/original/',archive=dir;

if(process.argv.includes('--refresh-base'))await copyFile(dir+'gt86.glb',archive+'.gt86-base.glb');
try{await access(archive+'.gt86-base.glb');}catch{await copyFile(dir+'gt86.glb',archive+'.gt86-base.glb');}
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
async function make(id,source,turbo=false){
 const bytes=await readFile(source),parsed=parseVehicleModel(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),writer=new GlbWriter(),j=writer.json,rig=structuredClone(parsed.rig);rig.id=id;
 const sx=id==='nsx'?1.81/rig.size[1]:1,sy=id==='nsx'?1.17/rig.size[2]:1,sz=id==='nsx'?4.43/rig.size[0]:1;
 rig.size=rig.size.map((v,i)=>v*[sz,sx,sy][i]);for(const key of ['front','rear'])rig[key]*=sz;rig.track*=sx;rig.wheelY*=sy;rig.radius*=sy;rig.wheelY=rig.radius+.006;if(id==='nsx'){rig.front=2.53/2+.025;rig.rear=rig.front-2.53;}rig.label=id==='nsx'?'NSX NA1':turbo?'86 GT TURBO':'86 GT ZN6';
 j.materials=[];const materials=new Map();
 function mat(semantic,color,emissive=0){const name=({'-2':'paint','-3':'glass','-4':'metal','-5':'rubber','-6':'trim','-7':'rim','-8':'hood'})[semantic]||(emissive?(color[0]>.6&&color[1]<.4?'tail_lamp':'front_lamp'):'detail');const key=[name,...color].join();if(!materials.has(key)){materials.set(key,j.materials.length);j.materials.push({name:name==='detail'?'detail'+j.materials.length:name,pbrMetallicRoughness:{baseColorFactor:[...color.slice(0,3).map(linear),color[3]??1],metallicFactor:semantic===-4||semantic===-7?.55:.08,roughnessFactor:.48},...(semantic===-3?{alphaMode:'BLEND',doubleSided:true}:{})});}return materials.get(key);}
 for(const [lod,original]of parsed.parts.entries()){
  const groups=new Map();
  function add(part,triangles,color=[.07,.08,.10,1],semantic=-6,normal=null){let g=groups.get(part);if(!g){g=new Map();groups.set(part,g);}const material=mat(semantic,color),a=g.get(material)||[];for(const triangle of triangles){const [p,q,r]=triangle,u=q.map((v,i)=>v-p[i]),v=r.map((v,i)=>v-p[i]),n=normal||[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n)||1;for(const point of triangle)a.push(...point,...n.map(v=>v/length),0,0);}g.set(material,a);}
  function quad(part,a,b,c,d,color,semantic){add(part,[[a,b,c],[a,c,d]],color,semantic);}
  function box(part,x,y,z,w,h,d,color,semantic){const p=[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]].map(([a,b,c])=>[x+a*w/2,y+b*h/2,z+c*d/2]);for(const f of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])quad(part,...f.map(i=>p[i]),color,semantic);}
  for(const [part,data]of Object.entries(original)){const g=new Map();groups.set(part,g);for(let i=0;i<data.data.length;i+=42){const c=Array.from(data.data.slice(i+6,i+9));c.push(data.data[i+13]);const dark=turbo&&(part==='hood'||part==='cabin'&&data.data[i+1]>1.12&&data.data[i+4]>.4),semantic=dark?-6:data.data[i+12],material=mat(semantic,dark?[.055,.06,.075,1]:c,data.data[i+9]),array=g.get(material)||[];for(let v=0;v<3;v++){const k=i+v*14;array.push(data.data[k]*sx,data.data[k+1]*sy,data.data[k+2]*sz,data.data[k+3]/sx,data.data[k+4]/sy,data.data[k+5]/sz,data.data[k+10],data.data[k+11]);}g.set(material,array);}}
  if(id!=='nsx'){
   const z=2.155;
   for(const side of [-1,1]){const housing=[[side*.35,.565,2.205],[side*.83,.57,2.205],[side*.79,.735,2.205],[side*.40,.69,2.205]],lens=[[side*.405,.61,2.222],[side*.77,.615,2.222],[side*.74,.695,2.222],[side*.43,.665,2.222]];if(side<0){housing.reverse();lens.reverse();}quad('body',...housing,[.035,.04,.05,1],-6);quad('body',...lens,[.89,.94,.97,1],-1);}
   quad('body',[-.57,.25,z],[.57,.25,z],[.44,.60,z],[-.44,.60,z],[.035,.04,.047,1],-6);
   for(const side of [-1,1]){quad('body',[side*.67,.25,z+.003],[side*.84,.30,z+.003],[side*.78,.57,z+.003],[side*.61,.46,z+.003],[.06,.065,.075,1],-6);box('body',side*.728,.36,z+.012,.095,.075,.018,[.79,.86,.89,1],-1);box('body',side*.86,.255,.05,.055,.085,2.36,[.11,.12,.14,1],-6);}
   if(lod===0){for(const side of [-1,1])for(const [digit,offset]of [[8,.19],[6,-.07]]){const segments={a:[0,.16,.16,.035],b:[.08,.08,.035,.16],c:[.08,-.08,.035,.16],d:[0,-.16,.16,.035],e:[-.08,-.08,.035,.16],f:[-.08,.08,.035,.16],g:[0,0,.16,.035]};for(const key of digit===8?'abcdefg':'acdefg'){const [u,v,w,h]=segments[key],x=side*.887,z=offset+u;const points=[[x,.72+v-h/2,z-w/2],[x,.72+v-h/2,z+w/2],[x,.72+v+h/2,z+w/2],[x,.72+v+h/2,z-w/2]];if(side>0)points.reverse();quad('badges',...points,[.98,.98,.96,1],-1);}}}
   if(turbo){groups.delete('spoiler_stock');groups.delete('spoiler_gt');for(const part of ['spoiler_stock','spoiler_gt']){for(const side of [-1,1])box(part,side*.53,1.02,-1.76,.045,.39,.07,[.08,.09,.11,1],-6);box(part,0,1.24,-1.80,1.62,.055,.28,[.07,.08,.10,1],-6);for(const side of [-1,1])box(part,side*.81,1.24,-1.80,.035,.18,.36,[.08,.09,.10,1],-6);}}
  }else{for(const side of [-1,1]){box('body',side*.895,.57,-.40,.025,.31,.43,[.055,.06,.07,1],-6);box('body',side*.47,.29,2.23,.15,.075,.02,[.9,.77,.28,1],-1);}}
  for(const [part,group]of groups){const primitives=[];for(const [material,vertices]of group){if(!vertices.length)continue;const count=vertices.length/8,position=new Float32Array(count*3),normal=new Float32Array(count*3),uv=new Float32Array(count*2);for(let i=0;i<count;i++){position.set(vertices.slice(i*8,i*8+3),i*3);const n=vertices.slice(i*8+3,i*8+6),l=Math.hypot(...n)||1;normal.set(n.map(v=>v/l),i*3);uv.set(vertices.slice(i*8+6,i*8+8),i*2);}primitives.push({attributes:{POSITION:writer.attribute(position,'VEC3'),NORMAL:writer.attribute(normal,'VEC3'),TEXCOORD_0:writer.attribute(uv,'VEC2')},material,mode:4});}
   if(!primitives.length)continue;const mesh=j.meshes.length;j.meshes.push({name:part,primitives});const pivot=original[part]?.pivot||[0,0,0],node=j.nodes.length;j.nodes.push({name:`LOD${lod}_${part}`,mesh,translation:pivot.map((v,i)=>v*[sx,sy,sz][i]),extras:{part,lod}});j.scenes[0].nodes.push(node);
  }
 }
 j.scenes[0].extras={vehicleRig:JSON.stringify(rig),source:'Authored arcade car with targeted fascia, livery and aerodynamic details'};
 const result=writer.finish();parseVehicleModel(result.buffer.slice(result.byteOffset,result.byteOffset+result.byteLength));await writeFile(dir+id+'.glb',result);const check=parseVehicleModel(result.buffer.slice(result.byteOffset,result.byteOffset+result.byteLength));await writeFile(dir+id+'-build.json',JSON.stringify({id,rig,reference:'User-supplied car references; original stylized geometry',parts:check.parts.flatMap((parts,lod)=>Object.entries(parts).map(([part,p])=>({part,lod,triangles:p.count/3})))},null,2)+'\n');console.log(id,result.length+' bytes');
}
await make('gt86',archive+'.gt86-base.glb');await make('gt86turbo',archive+'.gt86-base.glb',true);await make('nsx',dir+'mr2.glb');
