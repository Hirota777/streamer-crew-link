import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {ObsStyleExport} from '../lib/obs-style.mjs';
import {defaults} from '../lib/state.mjs';

function fixture(run){
 const directory=mkdtempSync(path.join(os.tmpdir(),'obs-ack-')),bridge=new ObsStyleExport(directory);
 const state={preset:{settings:{...defaults,displaySource:'streamkit'},streamkitUrl:'https://streamkit.discord.com/overlay/voice/123456789012345678/234567890123456789',links:Array.from({length:11},(_,i)=>({gameKey:'p'+i,discordId:String(800000000000000000n+BigInt(i)),label:''}))},game:{displayPlayers:Array.from({length:11},(_,i)=>({key:'p'+i,color:'#38e7df',colorId:10,lifeState:'alive'}))}};
 const file=path.join(bridge.directory,'streamkit-applied.json');
 const plan=()=>JSON.parse(readFileSync(path.join(bridge.directory,'streamkit-style.json'),'utf8'));
 const ack=(p=plan(),extra={})=>writeFileSync(file,JSON.stringify({schema:1,session:p.syncSession,revision:p.revision,layoutRevision:p.layoutRevision,...extra}));
 try{bridge.setEnabled(true,state);run({bridge,state,plan,ack,file});}finally{bridge.close();rmSync(directory,{recursive:true,force:true});}
}

test('OBSが反映を確認するまでクルーの人数・生死を進めず、復帰時に最新状態へ追従する',()=>fixture(({bridge,state,plan,ack})=>{
 const first=plan();assert.equal(bridge.layerView(),null);ack();const accepted=bridge.layerView();assert.equal(accepted.revision,first.revision);
 state.game.displayPlayers.pop();state.game.displayPlayers[0].lifeState='exiled';bridge.flush(state);
 assert.equal(bridge.layerView(),accepted);ack();assert.equal(bridge.layerView().revision,plan().revision);assert.notEqual(bridge.layerView(),accepted);
 ack(first);assert.equal(bridge.layerView().revision,plan().revision,'遅れて届いた古い確認で巻き戻さない');
}));

test('不正・破損・古い起動の反映確認を無視し、表示は最後の正常な状態を保持する',()=>fixture(({bridge,state,plan,ack,file})=>{
 ack();const accepted=bridge.layerView();state.game.displayPlayers.pop();bridge.flush(state);
 for(const extra of [{session:'0'.repeat(32)},{revision:'f'.repeat(24)},{layoutRevision:'0'.repeat(24)},{schema:2}]){ack(plan(),extra);assert.equal(bridge.layerView(),accepted);}
 for(const invalid of ['', '{', ' '.repeat(1025)]){writeFileSync(file,invalid);assert.equal(bridge.layerView(),accepted);}
 ack();assert.notEqual(bridge.layerView(),accepted);
}));

test('表示が以前と同じに戻っても新しい確認番号で同期し、履歴を無制限に保持しない',()=>fixture(({bridge,state,plan,ack})=>{
 ack();const first=bridge.layerView();state.game.displayPlayers[0].lifeState='exiled';bridge.flush(state);ack();const dead=bridge.layerView();
 state.game.displayPlayers[0].lifeState='alive';bridge.flush(state);assert.notEqual(plan().revision,first.revision);assert.equal(bridge.layerView(),dead);ack();assert.notEqual(bridge.layerView(),dead);
 for(let i=0;i<40;i++){state.game.displayPlayers[0].lifeState=i%2?'alive':'exiled';bridge.flush(state);}assert(bridge.layerFrames.size<=16);ack();assert.equal(bridge.layerView().revision,plan().revision);
}));
