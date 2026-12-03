import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,writeFile} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {cleanUpdateInfo,actionsFor,UpdateGuide} from '../lib/update-guide.mjs';
const info=(v='1.2.0')=>({schema:1,version:v,minLauncher:1,changes:['色合わせの更新'],actions:[{id:'reload-obs',title:'OBS再読み込み',description:'手順を確認',since:'1.1.9',phase:'after',required:true},{id:'zip-guide',title:'ZIP更新',description:'更新できます',since:'1.2.0',phase:'after',required:false},{id:'stop-stream',title:'配信終了',description:'更新前に保存',since:'1.2.0',phase:'before',required:true}]});
test('バージョンを飛ばしても必要な操作を抽出し、既に通過した版の操作は重複させない',()=>{const clean=cleanUpdateInfo(info(),'1.2.0');assert.deepEqual(actionsFor(clean,'1.1.6').map(a=>a.id),['reload-obs','zip-guide','stop-stream']);assert.deepEqual(actionsFor(clean,'1.1.9').map(a=>a.id),['zip-guide','stop-stream']);assert.deepEqual(actionsFor(clean,'1.2.0').map(a=>a.id),['stop-stream']);});
test('案内の版・未知コマンド・重複ID・将来版・HTMLの実行を前提にした項目を拒否する',()=>{for(const change of [i=>i.version='9.0.0',i=>i.minLauncher=2,i=>i.actions[0].command='run.exe',i=>i.actions.push({...i.actions[0]}),i=>i.actions[0].since='2.0.0',i=>i.actions[0].phase='execute']){const i=info();change(i);assert.throws(()=>cleanUpdateInfo(i,'1.2.0'));}});
test('更新後の案内と確認状態を再起動後にも保持し、未確認の必要操作を黙って閉じない',async()=>{const dir=await mkdtemp(path.join(os.tmpdir(),'guide-'));const old=new UpdateGuide(dir,'1.1.6');await old.prepare(info(),'1.1.6');const guide=new UpdateGuide(dir,'1.2.0');await guide.load();assert.equal(guide.view().actions.length,2);await assert.rejects(guide.dismiss());await guide.acknowledge('reload-obs');const next=new UpdateGuide(dir,'1.2.0');await next.load();assert.equal(next.view().actions[0].acknowledged,true);await next.dismiss();assert.equal(next.view(),null);next.reopen();assert.equal(next.view().actions[0].acknowledged,true);});
test('次の更新でも未確認の必要操作を引き継ぎ、前バージョンの案内で更新完了を誤表示しない',async()=>{const dir=await mkdtemp(path.join(os.tmpdir(),'guide-chain-'));const a=new UpdateGuide(dir,'1.2.0');await a.load({bundledInfo:info(),hadSettings:true});const second=info('1.3.0');second.actions=[];await a.prepare(second,'1.2.0');const b=new UpdateGuide(dir,'1.3.0');await b.load();assert(b.view().actions.some(a=>a.id==='reload-obs'));const unrelated=new UpdateGuide(dir,'1.2.5');await unrelated.load();assert.equal(unrelated.view(),null);});
test('初回ZIPでは余計な更新完了を出さず、旧設定がある移行時は案内を出す',async()=>{for(const hadSettings of [false,true]){const dir=await mkdtemp(path.join(os.tmpdir(),'guide-initial-'));const guide=new UpdateGuide(dir,'1.2.0');await guide.load({bundledInfo:info(),hadSettings});assert.equal(!!guide.view(),hadSettings);if(!hadSettings){const restarted=new UpdateGuide(dir,'1.2.0');await restarted.load({bundledInfo:info(),hadSettings:true});assert.equal(restarted.view(),null,'初回利用の次回起動を更新と誤認しない');}}});

const task=(id,since)=>({id,title:'必要な操作',description:'確認してください',since,phase:'after',required:true});
test('過去分と新しい案内が50件を超えても再起動と確認後に失わない',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'guide-over50-')),first={...info(),actions:Array.from({length:50},(_,i)=>task('old-'+i,'1.2.0'))};
 const a=new UpdateGuide(dir,'1.2.0');await a.load({bundledInfo:first,hadSettings:true});const next={...info('1.3.0'),actions:[task('new','1.3.0')]};await a.prepare(next,'1.2.0');
 const b=new UpdateGuide(dir,'1.3.0');await b.load();assert.equal(b.view().actions.length,51);await b.acknowledge('old-0');
 const c=new UpdateGuide(dir,'1.3.0');await c.load();assert.equal(c.view().actions.length,51);assert.equal(c.view().actions.find(a=>a.id==='old-0').acknowledged,true);await assert.rejects(c.dismiss());
 assert.throws(()=>cleanUpdateInfo({...next,actions:b.saved.info.actions},'1.3.0'),'配布メタデータの上限50件は維持する');
});
test('保存上限を超える更新は終了前に拒否し、元の未確認案内を保存したままにする',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'guide-capacity-'));let guide;
 for(let v=0;v<20;v++){const target=`1.${v+2}.0`,value={...info(target),actions:Array.from({length:50},(_,i)=>task(`task-${v}-${i}`,target))};if(guide)await guide.prepare(value,guide.current);guide=new UpdateGuide(dir,target);await guide.load({bundledInfo:value,hadSettings:true});}
 assert.equal(guide.view().actions.length,1000);const before=await readFile(guide.file,'utf8');const pending=await readFile(path.join(dir,'post-update-pending.json'),'utf8');
 await assert.rejects(guide.prepare({...info('1.22.0'),actions:[task('one-more','1.22.0')]},guide.current),/未確認/);
 assert.equal(await readFile(guide.file,'utf8'),before);assert.equal(await readFile(path.join(dir,'post-update-pending.json'),'utf8'),pending);
 await guide.acknowledge('task-0-0');await assert.doesNotReject(guide.prepare({...info('1.22.0'),actions:[task('one-more','1.22.0')]},guide.current));
});

test('新しい案内が明示的に終了させた古い手順だけを引き継がず、未確認の別手順は保持する',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'guide-retired-'));const first={...info('1.2.4'),actions:[task('old-obs','1.2.4'),task('unrelated','1.2.4')]};
 const a=new UpdateGuide(dir,'1.2.4');await a.load({bundledInfo:first,hadSettings:true});
 const next={...info('1.2.5'),actions:[{...task('old-obs','1.2.4'),through:'1.2.4'},task('reset-obs','1.2.5')]};
 await a.prepare(next,'1.2.4');const b=new UpdateGuide(dir,'1.2.5');await b.load();
 assert.deepEqual(b.view().actions.map(a=>a.id).sort(),['reset-obs','unrelated']);
 await b.acknowledge('reset-obs');await assert.rejects(b.dismiss());await b.acknowledge('unrelated');await b.dismiss();
});
