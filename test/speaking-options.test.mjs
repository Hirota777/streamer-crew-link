import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {Store,defaults,cleanSettings} from '../lib/state.mjs';
import {createObsStyle,ObsStyleExport} from '../lib/obs-style.mjs';
import {createStableObsPlan} from '../lib/obs-atlas.mjs';
const state=settings=>({preset:{settings:{...defaults,bounceSpeaking:true,...settings},links:[{gameKey:'a',discordId:'800000000000000001'}],streamkitUrl:'https://streamkit.discord.com/overlay/voice/123456789012345678/234567890123456789'},game:{displayPlayers:[{key:'a',color:'#ca243e',colorId:0,colorKnown:true,lifeState:'alive'}]}});

test('旧設定は標準の色と速さを維持し、危険・範囲外の設定を拒否する',()=>{
 assert.equal(cleanSettings({}).motionSpeed,100);assert.equal(cleanSettings({}).whiteSpeakingOutline,true);
 for(const motionSpeed of [0,49,201,Infinity,NaN,'100',null])assert.throws(()=>cleanSettings({motionSpeed}));
 for(const whiteSpeakingOutline of ['true',1,null])assert.throws(()=>cleanSettings({whiteSpeakingOutline}));
});
test('白色は発言枠と光彩へ反映し、クルー色・背景色を変更しない',()=>{
 const a=createObsStyle(state({colorBackground:true,whiteSpeakingOutline:true})).css;
 assert.match(a,/border-color:#ffffff!important;box-shadow:0 0 0 2px #ffffff/);
 assert.match(a,/color-mix\(in srgb,#ffffff 45%,transparent\)/);assert.match(a,/background:#ca243e!important/);
 assert.match(createObsStyle(state({whiteSpeakingOutline:false})).css,/border-color:#ca243e!important;box-shadow/);
});
test('速さは縦横・重ねる名前にも反映し、OFFと動きを減らす設定を維持する',()=>{
 for(const orientation of ['horizontal','vertical'])for(const [motionSpeed,duration] of [[50,'0.96'],[100,'0.48'],[200,'0.24']]){
  const s=state({orientation,motionSpeed,horizontalNamePosition:'overlap',verticalNamePosition:'overlap'}),value=createObsStyle(s);
  assert(value.css.includes(`animation:scl-bounce ${duration}s ease-in-out infinite!important;`));
  assert.match(value.css,/@media\(prefers-reduced-motion:reduce\)/);
  s.preset.settings.bounceSpeaking=false;assert.doesNotMatch(createObsStyle(s).css,/animation:scl-bounce/);
 }
});
test('白枠と速さを設定してもゲーム中の死亡・色・人数変更でCSSとブラウザー寸法を変えない',()=>{
 const s=state({whiteSpeakingOutline:true,motionSpeed:200}),a=createStableObsPlan(s,createObsStyle);
 assert.match(a.css,/border-color:#ffffff!important;box-shadow:none/);assert(a.css.includes('animation:scl-bounce 0.24s'));
 for(const change of [s=>s.game.displayPlayers[0].lifeState='dead',s=>s.game.displayPlayers[0].color='#12abef',s=>s.game.displayPlayers=[]]){
  const next=structuredClone(s);change(next);const b=createStableObsPlan(next,createObsStyle);assert.equal(b.css,a.css);assert.deepEqual(b.layer,a.layer);assert.equal(b.layoutRevision,a.layoutRevision);
 }
});
test('クルー色は実際の色変更だけでCSSを更新し、死亡・不在・未確定色では保持する',()=>{
 const s=state({whiteSpeakingOutline:false,showCharacter:false,colorBackground:false}),outlineColors=new Map();
 const plan=value=>createStableObsPlan(value,createObsStyle,{outlineColors});
 const a=plan(s);assert.match(a.css,/border-color:#ca243e!important;box-shadow:none/);
 for(const mutate of [s=>s.game.displayPlayers[0].lifeState='exiled',s=>s.game.displayPlayers=[],s=>s.game.displayPlayers[0].colorKnown=false]){
  const next=structuredClone(s);mutate(next);const b=plan(next);assert.equal(b.css,a.css);assert.equal(b.layoutRevision,a.layoutRevision);assert.deepEqual(b.layer,a.layer);
 }
 const changed=structuredClone(s);changed.game.displayPlayers[0].color='#12ABEF';const b=plan(changed);
 assert.notEqual(b.css,a.css);assert.notEqual(b.revision,a.revision);assert.equal(b.layoutRevision,a.layoutRevision);assert.deepEqual(b.atlas,a.atlas);assert.deepEqual(b.layer,a.layer);
 changed.game.displayPlayers[0].color='#12abef';assert.equal(plan(changed).css,b.css);
 changed.game.displayPlayers=[];assert.equal(plan(changed).css,b.css);
 changed.preset.links[0].discordId='900000000000000001';const rebound=plan(changed);assert.match(rebound.css,/border-color:#ffffff!important;box-shadow:none/);assert.equal(outlineColors.size,0);
});
test('新設定は再起動・プリセット切替・設定書き出しと読み込みで保持する',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'speaking-options-'));
 try{
  let store=new Store(dir,{allowPlaintext:true});await store.load();await store.save({settings:{whiteSpeakingOutline:true,motionSpeed:150}});
  await store.create('別設定');await store.save({settings:{whiteSpeakingOutline:false,motionSpeed:50}});await store.select('default');
  store=new Store(dir,{allowPlaintext:true});await store.load();assert.equal(store.current.settings.motionSpeed,150);assert.equal(store.current.settings.whiteSpeakingOutline,true);
  const exported=store.exportPreset();await store.importPreset(exported);assert.equal(store.current.settings.motionSpeed,150);assert.equal(store.current.settings.whiteSpeakingOutline,true);
  const snapshot=store.exportSettings();const imported=store.cleanSettingsFile(snapshot);const current=imported.displayPresets.find(p=>p.id===imported.activeDisplay);assert.equal(current.settings.motionSpeed,150);assert.equal(current.settings.whiteSpeakingOutline,true);
  await store.save({settings:{motionSpeed:100,whiteSpeakingOutline:false}});await store.importSettings(snapshot,store.settingsFingerprint());
  assert.equal(store.current.settings.motionSpeed,150);assert.equal(store.current.settings.whiteSpeakingOutline,true);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('実際のOBS出力も不在・未確定色で枠色を保持し、色変更時だけCSSを更新する',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'outline-export-')),bridge=new ObsStyleExport(dir);
 try{
  const s=state({whiteSpeakingOutline:false,showCharacter:false,colorBackground:false});bridge.setEnabled(true,s);
  const first=JSON.parse(bridge.outputStyleText);
  const absent=structuredClone(s);absent.game.displayPlayers=[];bridge.flush(absent);assert.equal(JSON.parse(bridge.outputStyleText).css,first.css);
  const next=structuredClone(s);next.game.displayPlayers[0].color='#12abef';bridge.flush(next);const changed=JSON.parse(bridge.outputStyleText);assert.notEqual(changed.css,first.css);assert.deepEqual(changed.layer,first.layer);
  next.game.displayPlayers[0].colorKnown=false;next.game.displayPlayers[0].color='#8794a3';bridge.flush(next);assert.equal(JSON.parse(bridge.outputStyleText).css,changed.css);
  next.preset.links=[];bridge.flush(next);assert.equal(bridge.outlineColors.size,0);
 }finally{bridge.close();await rm(dir,{recursive:true,force:true});}
});
