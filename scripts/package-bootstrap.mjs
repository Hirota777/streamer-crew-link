import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
const runtime=path.join(root,'build/runtime-dist/Streamer crew link-win32-x64'),output=path.join(root,'dist/Streamer crew link-win32-x64');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{cwd:root,stdio:'inherit',windowsHide:true,shell:false});if(r.status!==0)throw Error('Distribution preparation failed: '+cmd);};
await fs.copyFile(path.join(root,'release-info.json'),path.join(runtime,'release-info.json'));
const files=[];
async function walk(folder,rel=''){for(const entry of await fs.readdir(folder,{withFileTypes:true})){const name=rel?rel+'/'+entry.name:entry.name,file=path.join(folder,entry.name);if(entry.isSymbolicLink())throw Error('Linked build files');if(entry.isDirectory())await walk(file,name);else if(entry.isFile()&&name!=='runtime-manifest.json'){const bytes=await fs.readFile(file);files.push({path:name,size:bytes.length,sha256:sha(bytes)});}}}
await walk(runtime);files.sort((a,b)=>a.path.localeCompare(b.path,'en'));await fs.writeFile(path.join(runtime,'runtime-manifest.json'),JSON.stringify({schema:1,product:'streamer-crew-link',version:pkg.version,files}));
await fs.mkdir(path.join(root,'dist'),{recursive:true});const update=path.join(root,'dist',`Streamer-crew-link-${pkg.version}-update-Windows-x64.zip`);
run('dotnet',['build','scripts/Archive/Archive.csproj','-c','Release','-o','build/archive-tool']);const archiveTool=path.join(root,'build/archive-tool/Archive.dll');
run('dotnet',[archiveTool,runtime,update]);
run('dotnet',['publish','launcher/CrewLink.Launcher.csproj','-c','Release','-r','win-x64','--self-contained','true','-o','launcher/release',`-p:Version=${pkg.version}`,'-p:IncludeSourceRevisionInInformationalVersion=false',`-p:PathMap=${root}=/_/src`]);
// Delete only the fixed build output, never an installed application or user profile.
if(output!==path.join(root,'dist','Streamer crew link-win32-x64'))throw Error('Unexpected build path');await fs.rm(output,{recursive:true,force:true});await fs.mkdir(output,{recursive:true});
if(process.env.CREW_LINK_SIGN_REQUIRED==='1'){const signing=await import('./windows-signing.mjs');const config=await signing.prepareSigning();run(config.tool,signing.signArguments(path.join(root,'launcher/release/Streamer crew link.exe'),config));}
await fs.copyFile(path.join(root,'launcher/release/Streamer crew link.exe'),path.join(output,'Streamer crew link.exe'));await fs.copyFile(update,path.join(output,'seed.zip'));
await fs.writeFile(path.join(output,'bootstrap.json'),JSON.stringify({schema:1,product:'streamer-crew-link',protocol:1,seedVersion:pkg.version,seedSha256:sha(await fs.readFile(update))}));
for(const file of ['README.md','PRIVACY.md','TERMS.md','POLICIES.md','ASSET-NOTICES.md','OPERATIONS.md','LICENSE-APPLICATION.txt','THIRD-PARTY-NOTICES.md','LICENSE-AmongUsCapture-Players.txt','LICENSE','LICENSES.chromium.html'])await fs.copyFile(path.join(runtime,file),path.join(output,file));
for(const file of ['LICENSE.txt','ThirdPartyNotices.txt'])await fs.copyFile(path.join(root,'third_party/dotnet',file),path.join(output,file==='LICENSE.txt'?'LICENSE-dotnet.txt':'THIRD-PARTY-NOTICES-dotnet.txt'));
// FFmpeg's complete corresponding sources stay inside seed.zip and the installed runtime.
// Do not duplicate the same source archive beside the seed.
await fs.writeFile(path.join(output,'LICENSE-CHECK.json'),JSON.stringify({schema:2,role:'bootstrap',runtimeNotices:'seed.zip',runtimeSources:'seed.zip/third-party-sources',dotnetNotices:['LICENSE-dotnet.txt','THIRD-PARTY-NOTICES-dotnet.txt']}));
await fs.copyFile(path.join(root,'release-info.json'),path.join(root,'dist',`Streamer-crew-link-${pkg.version}-update-info.json`));
const initial=path.join(root,'dist',`Streamer-crew-link-${pkg.version}-Windows-x64.zip`);run('dotnet',[archiveTool,output,initial]);
for(const [file,suffix]of [[update,'update-SHA256'],[initial,'SHA256']])await fs.writeFile(path.join(root,'dist',`Streamer-crew-link-${pkg.version}-${suffix}.txt`),sha(await fs.readFile(file))+'  '+path.basename(file)+'\n');
console.log(JSON.stringify({version:pkg.version,runtimeFiles:files.length,initialZip:initial,updateZip:update,bootstrap:output}));
