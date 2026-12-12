import {readFile,writeFile} from 'node:fs/promises';
import {Data,NtExecutable,NtExecutableResource,Resource} from 'resedit';
import sharp from 'sharp';

export async function brandWindowsExecutable(filename,png,version,productName){
  const sizes=[16,24,32,48,64,128,256];
  const icons=await Promise.all(sizes.map(async size=>{
    const image=await sharp(png).resize(size,size,{fit:'contain',background:'#00000000'}).ensureAlpha().png().toBuffer();
    return Data.RawIconItem.from(image,size,size,32);
  }));
  const executable=NtExecutable.from(await readFile(filename),{ignoreCert:true});
  const resources=NtExecutableResource.from(executable);
  const groups=Resource.IconGroupEntry.fromEntries(resources.entries);
  if(!groups.length)throw Error('El ejecutable de Electron carece de un grupo de iconos de Windows.');
  for(const {id,lang} of groups)Resource.IconGroupEntry.replaceIconsForResource(resources.entries,id,lang,icons);

  const versions=Resource.VersionInfo.fromEntries(resources.entries);
  const fileVersion=version.split('-')[0];
  if(fileVersion.split('.').some(part=>Number(part)>65535))throw Error('Los números de versión de Windows deben ser menores que 65536.');
  for(const info of versions){
    const languages=info.getAllLanguagesForStringValues();
    info.setFileVersion(fileVersion);
    info.setProductVersion(fileVersion);
    for(const language of languages)info.setStringValues(language,{
      FileDescription:productName,ProductName:productName,InternalName:productName,OriginalFilename:productName+'.exe',ProductVersion:version
    });
    info.outputToResourceEntries(resources.entries);
  }
  resources.outputResource(executable);
  await writeFile(filename,Buffer.from(executable.generate()));
}
