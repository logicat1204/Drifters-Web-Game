import {cp,mkdir,mkdtemp,readdir,readFile,rename,writeFile} from 'node:fs/promises';
import {createWriteStream,existsSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {createInterface} from 'node:readline/promises';
import yazl from 'yazl';
import {prepareEnglishAssets} from '../scripts/prepare-english-assets.mjs';
import {brandWindowsExecutable} from './windows-icon.mjs';

if(process.platform!=='win32'||process.arch!=='x64')throw Error('Genera el portable desde Windows con Node.js x64.');
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const project=require('../package.json');
const args=process.argv.slice(2),offline=args.includes('--offline');
const [option,...extra]=args.filter(arg=>arg!=='--offline');
if(extra.length)throw Error('Indica una sola versión, por ejemplo 1.0.1.');
let version=option??project.version;
if(option==='--prompt-version'){
  const prompt=createInterface({input:process.stdin,output:process.stdout});
  try{
    const input=await prompt.question(`Version del portable (ej. 1.0.1, Enter = ${project.version}): `);
    version=input.trim()||project.version;
  }finally{prompt.close();}
}
if(!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-z\d]+(?:[.-][a-z\d]+)*)?$/i.test(version)||version.length>32){
  throw Error('Escribe una versión como 1.0.1 o 1.0.1-beta.1.');
}
const configPath=path.join(root,'servidor-online.json');
const onlineUrl=offline?'':process.env.TOUGE_ONLINE_URL||(existsSync(configPath)?JSON.parse(await readFile(configPath,'utf8')).url:'');
if(onlineUrl){
  const url=new URL(onlineUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Indica solo el origen HTTPS del servidor online.');
}
const runtime=require('electron');
const release=path.join(root,'release');
await mkdir(release,{recursive:true});
const output=await mkdtemp(path.join(release,'windows-'));
const folder=`${project.productName}-${version}${offline?'-Offline':''}-win-x64`;
const target=path.join(output,folder);
const resources=path.join(target,'resources','app');
await cp(path.dirname(runtime),target,{recursive:true});
const executable=path.join(target,project.productName+'.exe');
await rename(path.join(target,'electron.exe'),executable);
await brandWindowsExecutable(executable,path.join(root,'assets','branding','r-dream.png'),version,project.productName);
await mkdir(resources,{recursive:true});

for(const entry of ['server.mjs','index.html','style.css','js','server','assets','campaign_files','songs']){
  await cp(path.join(root,entry),path.join(resources,entry),{recursive:true,
    filter:file=>file!==path.join(root,'assets','temporal','engine-audio')});
}
if(offline)await prepareEnglishAssets(resources);
await mkdir(path.join(resources,'desktop'),{recursive:true});
for(const entry of ['main.mjs','preload.cjs','profiles.mjs','offline-save.mjs','online-bridge.mjs']){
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
  name:project.name,productName:project.productName,version,description:project.description,main:project.main,type:project.type,...(offline?{offlineEdition:true}:{})
},null,2)+'\n');
if(!offline)await writeFile(path.join(target,'servidor-online.json'),JSON.stringify({url:onlineUrl||''},null,2)+'\n');
const archive=path.join(output,folder+'.zip');
const zip=new yazl.ZipFile();
const finished=pipeline(zip.outputStream,createWriteStream(archive,{flags:'wx'}));
zip.on('error',error=>zip.outputStream.destroy(error));
for(const file of await readdir(target,{withFileTypes:true,recursive:true})){
  const filename=path.join(file.parentPath,file.name);
  const relative=path.relative(output,filename).split(path.sep).join('/');
  if(file.isFile())zip.addFile(filename,relative,{compressionLevel:1});
  else if(offline&&file.isDirectory()&&file.name.endsWith('_en'))zip.addEmptyDirectory(relative+'/');
}
zip.end();
await finished;
console.log(archive);
