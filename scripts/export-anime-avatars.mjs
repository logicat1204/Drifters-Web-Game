// Export generated production atlases into registered paper-doll layers.
// This only crops, scales and registers the original artwork; no art is redrawn.
import sharpFactory from 'sharp';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
const root=new URL('../assets/avatars/v4/',import.meta.url);
const sharp=input=>sharpFactory(input instanceof URL?fileURLToPath(input):input);
const clear=()=>sharp({create:{width:512,height:640,channels:4,background:'#00000000'}});
async function bounds(buffer){
 const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 let left=info.width,top=info.height,right=0,bottom=0;
 for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[(y*info.width+x)*4+3]>30){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 return {left,top,width:right-left+1,height:bottom-top+1};
}
async function tile(file,col,row,cols,rows){const {width,height}=await sharp(file).metadata(),left=Math.round(width*col/cols),top=Math.round(height*row/rows);return sharp(file).extract({left,top,width:Math.round(width*(col+1)/cols)-left,height:Math.round(height*(row+1)/rows)-top}).png().toBuffer();}
async function clothesTile(file,base,col,row){const {width,height}=await sharp(file).metadata(),cuts=base==='female'?[0,390,840,1150,height]:[0,431,893,1174,height],left=Math.round(width*col/2);return sharp(file).extract({left,top:cuts[row],width:Math.round(width*(col+1)/2)-left,height:cuts[row+1]-cuts[row]}).png().toBuffer();}
async function place(file,name,buffer,box,trim=true){
 if(trim)buffer=await sharp(buffer).extract(await bounds(buffer)).png().toBuffer();
 let [left,top,width,height]=box;buffer=await sharp(buffer).resize(width,height,{fit:'fill'}).png().toBuffer();
 if(top<0){buffer=await sharp(buffer).extract({left:0,top:-top,width,height:height+top}).png().toBuffer();height+=top;top=0;}
 // Artwork crossing the portrait boundary is intentionally cropped at the hips.
 if(top+height>640)buffer=await sharp(buffer).extract({left:0,top:0,width,height:640-top}).png().toBuffer();
 await clear().composite([{input:buffer,left,top}]).png().toFile(fileURLToPath(new URL('layers/'+file+'/'+name+'.png',root)));
}
for(const base of ['female','male']){
 await mkdir(new URL('layers/'+base+'/',root),{recursive:true});
 const female=base==='female',source=new URL('source/'+base+'/',root),image=new URL('base.png',source);
 const h=female?480:540;
 const head=await sharp(image).extract({left:101,top:0,width:920,height:h}).resize(512,Math.round(h*512/920)).png().toBuffer();
 await place(base,'head',head,[0,0,512,Math.round(h*512/920)],false);
 const bodyTop=female?400:440,bodyHeight=female?750:962,top=female?223:245;
 const body=await sharp(image).extract({left:101,top:bodyTop,width:920,height:bodyHeight}).png().toBuffer();
 await place(base,'body',body,[0,top,512,640-top],false);
 const hairNames=female?['wavy','long','bob','ponytail']:['spiked','swept','short','long'];
 const hairBoxes=female?[[139,2,236,318],[145,2,226,364],[140,4,232,236],[139,0,236,330]]:[[126,0,264,233],[132,3,252,240],[143,11,231,229],[130,1,254,324]];
 for(let i=0;i<4;i++)await place(base,'hair-'+hairNames[i],await tile(new URL('hair.png',source),i%2,Math.floor(i/2),2,2),hairBoxes[i]);
 if(female)await place(base,'hair-ponytail',await sharp(new URL('ponytail.png',source)).png().toBuffer(),[128,3,370,468]);
 const eyes=female?['almond','defined','soft']:['calm','sharp','round'],mouths=female?['natural','defined','smile']:['neutral','full','smile'];
 for(let i=0;i<3;i++){
  await place(base,'eyes-'+eyes[i],await tile(new URL('face.png',source),0,i,2,4),female?[196,109,122,39]:[193,124,126,38]);
  await place(base,'mouth-'+mouths[i],await tile(new URL('face.png',source),1,i,2,4),female?[237,174,39,14]:[234,198,45,15]);
 }
 await place(base,'makeup-'+(female?'blush':'warpaint'),await tile(new URL('face.png',source),female?0:1,3,2,4),female?[197,143,122,34]:[291,169,24,24]);
 const topBox=female?[83,226,346,388]:[30,244,452,381];
 for(const [col,row,name,box]of [[0,0,'jacket',topBox],[1,0,'hoodie',topBox],[0,1,'racer',female?[79,226,354,437]:[30,244,452,414]],[1,1,female?'dress':'rally',female?[126,246,260,394]:topBox]])await place(base,'outfit-'+name,await clothesTile(new URL('clothes.png',source),base,col,row),box);
 for(const [i,name]of (female?['jeans','cargo','skirt','shorts']:['jeans','cargo','chinos','formal']).entries())await place(base,'bottom-'+name,await clothesTile(new URL('clothes.png',source),base,i%2,2+Math.floor(i/2)),female?[127,521,258,191]:[100,533,312,210]);
 // Small geometric accessories use the game's existing vector accessory style.
 const ey=female?130:145;
 const glasses=`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="640"><defs><linearGradient id="m"><stop stop-color="#a9bac5"/><stop offset=".45" stop-color="#202a34"/><stop offset="1" stop-color="#738a9a"/></linearGradient></defs><g fill="#728b9d" fill-opacity=".12" stroke="url(#m)" stroke-width="2.3"><rect x="195" y="${ey-12}" width="54" height="29" rx="11"/><rect x="265" y="${ey-12}" width="54" height="29" rx="11"/><path fill="none" d="M249 ${ey-2}Q257 ${ey-7}265 ${ey-2}M195 ${ey-3}l-12-4m136 4 12-4"/></g></svg>`;
 await sharp(Buffer.from(glasses)).png().toFile(fileURLToPath(new URL('layers/'+base+'/accessory-glasses.png',root)));
 const earrings=`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="640"><g fill="#e2c898" stroke="#6d5843" stroke-width="1">${[187,326].map(x=>female?`<ellipse cx="${x}" cy="166" rx="5" ry="9" fill="none" stroke="#d1b178" stroke-width="2.5"/>`:`<circle cx="${x}" cy="183" r="3"/>`).join('')}</g></svg>`;
 await sharp(Buffer.from(earrings)).png().toFile(fileURLToPath(new URL('layers/'+base+'/accessory-'+(female?'earrings':'stud')+'.png',root)));
}
await writeFile(new URL('registration.json',root),JSON.stringify({schemaVersion:1,canvas:[512,640],rig:'portrait-v4',poseFamily:'relaxed-front',neckPivot:[256,244],notes:'Todas las capas comparten lienzo y registro. Ropa superior e inferior separadas; racer y dress ocupan ambas ranuras.'},null,2)+'\n');
console.log('Exported registered anime layers for both bases.');
