import {cp,mkdir,mkdtemp,readdir,readFile,rename,writeFile} from 'node:fs/promises';
import {createWriteStream,existsSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import yazl from 'yazl';

if(process.platform!=='win32'||process.arch!=='x64')throw Error('Genera el portable desde Windows con Node.js x64.');
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const runtime=require('electron');
const release=path.join(root,'release');
await mkdir(release,{recursive:true});
const output=await mkdtemp(path.join(release,'windows-'));
const project=require('../package.json');
const folder=`TOUGE-After-Hours-${project.version}-win-x64`;
const target=path.join(output,folder);
const resources=path.join(target,'resources','app');
await cp(path.dirname(runtime),target,{recursive:true});
await rename(path.join(target,'electron.exe'),path.join(target,'TOUGE After Hours.exe'));
await mkdir(resources,{recursive:true});

for(const entry of ['server.mjs','index.html','style.css','js','server','assets','campaign_files','songs']){
  await cp(path.join(root,entry),path.join(resources,entry),{recursive:true});
}
await mkdir(path.join(resources,'desktop'),{recursive:true});
for(const entry of ['main.mjs','profiles.mjs','offline-save.mjs']){
  await cp(path.join(root,'desktop',entry),path.join(resources,'desktop',entry));
}
const lock=JSON.parse(await readFile(path.join(root,'package-lock.json'),'utf8'));
for(const [name,info] of Object.entries(lock.packages)){
  const source=path.join(root,name);
  if(!name.startsWith('node_modules/')||info.dev)continue;
  if(!existsSync(source)){
    if(info.optional)continue;
    throw Error('Falta una dependencia de producción: '+name);
  }
  await cp(source,path.join(resources,name),{recursive:true,
    filter:file=>!path.relative(source,file).split(path.sep).includes('node_modules')});
}
await writeFile(path.join(resources,'package.json'),JSON.stringify({
  name:project.name,version:project.version,description:project.description,main:project.main,type:project.type
},null,2)+'\n');
const archive=path.join(output,folder+'.zip');
const zip=new yazl.ZipFile();
const finished=pipeline(zip.outputStream,createWriteStream(archive,{flags:'wx'}));
zip.on('error',error=>zip.outputStream.destroy(error));
for(const file of await readdir(target,{withFileTypes:true,recursive:true})){
  if(!file.isFile())continue;
  const filename=path.join(file.parentPath,file.name);
  zip.addFile(filename,path.relative(output,filename).split(path.sep).join('/'),{compressionLevel:1});
}
zip.end();
await finished;
console.log(archive);
