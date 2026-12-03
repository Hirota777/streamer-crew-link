import fs from 'node:fs/promises';import path from 'node:path';
const version=v=>typeof v==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)&&v.split('.').every(n=>Number(n)<=65535);
const compare=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
const text=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))throw Error('更新案内の形式が不正です。');return v;};
const savedLimit=8*1024*1024,savedActions=1000;
export function cleanUpdateInfo(value,target){return cleanInfo(value,target,50);}
function cleanInfo(value,target,maxActions){
 if(!value||value.schema!==1||value.version!==target||!version(target)||value.minLauncher!==1||!Array.isArray(value.changes)||value.changes.length>30||!Array.isArray(value.actions)||value.actions.length>maxActions)throw Error('更新案内の対応バージョンを確認してください。');
 const ids=new Set();const actions=value.actions.map(a=>{
  if(!a||Object.keys(a).some(k=>!['id','title','description','since','through','phase','required'].includes(k))||!/^[a-z0-9-]{1,80}$/.test(a.id)||ids.has(a.id)||!version(a.since)||compare(a.since,target)>0||(a.through!==undefined&&(!version(a.through)||compare(a.since,a.through)>0))||!['before','after'].includes(a.phase)||typeof a.required!=='boolean')throw Error('更新後の操作案内が不正です。');
  ids.add(a.id);return {id:a.id,title:text(a.title,120),description:text(a.description,1500),since:a.since,...(a.through?{through:a.through}:{}),phase:a.phase,required:a.required};
 });return {schema:1,version:target,minLauncher:1,changes:value.changes.map(c=>text(c,1000)),actions};
}
export function actionsFor(info,from){if(!version(from))throw Error('更新元のバージョンが不正です。');return info.actions.filter(a=>(a.phase==='before'||compare(a.since,from)>0)&&(!a.through||compare(info.version,a.through)<=0));}
function mergedRecord(info,from,old){
 const retired=new Set(info.actions.filter(a=>a.through&&compare(info.version,a.through)>0).map(a=>a.id));
 const actions=new Map(actionsFor(info,from).filter(a=>a.phase==='after').map(a=>[a.id,a]));
 for(const a of old?.actions??[])if(!retired.has(a.id)&&a.required&&!old.acknowledged.includes(a.id)&&(!a.through||compare(info.version,a.through)<=0)&&!actions.has(a.id))actions.set(a.id,a);
 return {schema:1,version:info.version,fromVersion:'0.0.0',info:{...info,actions:[...actions.values()]},actions:[...actions.values()],acknowledged:(old?.acknowledged??[]).filter(id=>actions.has(id)),dismissed:false};
}
function encodeRecord(record){
 if(record.info.actions.length>savedActions)throw Error('未確認の更新案内が多いため、必要な操作を確認してから更新してください。');
 cleanInfo(record.info,record.version,savedActions);const {actions,...disk}=record,encoded=JSON.stringify(disk);
 if(Buffer.byteLength(encoded)>savedLimit)throw Error('更新案内の保存容量を超えるため、必要な操作を確認してから更新してください。');return encoded;
}
export class UpdateGuide{
 constructor(directory,current){this.directory=directory;this.current=current;this.file=path.join(directory,'update-guide.json');this.active=null;this.saved=null;this.queue=Promise.resolve();}
 async write(record){const encoded=encodeRecord(record);await fs.mkdir(this.directory,{recursive:true});await fs.writeFile(this.file+'.tmp',encoded);await fs.rename(this.file+'.tmp',this.file);this.saved=record;this.active=record.dismissed?null:record;}
 async load({bundledInfo=null,hadSettings=false}={}){
  try{if((await fs.stat(this.file)).size>savedLimit)throw Error('Guide too large');const s=JSON.parse(await fs.readFile(this.file,'utf8'));const info=cleanInfo(s.info,s.version,savedActions);if(s.schema===1&&version(s.fromVersion)&&Array.isArray(s.acknowledged)&&s.acknowledged.every(id=>typeof id==='string')&&typeof s.dismissed==='boolean'){this.saved={schema:1,version:s.version,fromVersion:s.fromVersion,info,actions:actionsFor(info,s.fromVersion).filter(a=>a.phase==='after'),acknowledged:s.acknowledged,dismissed:s.dismissed};if(s.version===this.current&&!s.dismissed)this.active=this.saved;}}catch{}
  let seen=null;const seenFile=path.join(this.directory,'update-guide-initial.json');try{if((await fs.stat(seenFile)).size<4096){const p=JSON.parse(await fs.readFile(seenFile,'utf8'));if(p.schema===1&&version(p.version))seen=p.version;}}catch{}
  let pending;try{const pendingFile=path.join(this.directory,'post-update-pending.json');if((await fs.stat(pendingFile)).size>256*1024)throw Error('Guide too large');const p=JSON.parse(await fs.readFile(pendingFile,'utf8'));if(p.version===this.current&&version(p.fromVersion))pending={info:cleanUpdateInfo(p.info,p.version),from:p.fromVersion};}catch{}
  if(!pending&&bundledInfo&&hadSettings&&(!this.saved||compare(this.current,this.saved.version)>0)&&(!seen||compare(this.current,seen)>0))pending={info:cleanUpdateInfo(bundledInfo,this.current),from:this.saved?.version??seen??'0.0.0'};
  if(pending&&this.saved?.version!==this.current){
   await this.write(mergedRecord(pending.info,pending.from,this.saved));
  }
  if(!seen||compare(this.current,seen)>0){await fs.mkdir(this.directory,{recursive:true});await fs.writeFile(seenFile+'.tmp',JSON.stringify({schema:1,version:this.current}));await fs.rename(seenFile+'.tmp',seenFile);}
  return this.view();
 }
 view(){return this.active?{version:this.active.version,changes:this.active.info.changes,actions:this.active.actions.map(a=>({...a,acknowledged:this.active.acknowledged.includes(a.id)}))}:null;}
 async acknowledge(id){const run=this.queue.then(async()=>{if(!this.saved?.actions.some(a=>a.id===id))throw Error('案内を確認してください。');const next=structuredClone(this.saved);if(!next.acknowledged.includes(id))next.acknowledged.push(id);next.dismissed=false;await this.write(next);});this.queue=run.catch(()=>{});await run;}
 async dismiss(){const run=this.queue.then(async()=>{if(!this.saved)return;if(this.saved.actions.some(a=>a.required&&!this.saved.acknowledged.includes(a.id)))throw Error('必要な操作を確認してください。');await this.write({...this.saved,dismissed:true});});this.queue=run.catch(()=>{});await run;}
 reopen(){if(this.saved?.version===this.current)this.active=this.saved;return this.view();}
 async prepare(info,from){const clean=cleanUpdateInfo(info,info.version);if(!version(from))throw Error('更新元が不正です。');encodeRecord(mergedRecord(clean,from,this.saved));const file=path.join(this.directory,'post-update-pending.json');await fs.writeFile(file+'.tmp',JSON.stringify({schema:1,version:clean.version,fromVersion:from,info:clean}));await fs.rename(file+'.tmp',file);}
}
