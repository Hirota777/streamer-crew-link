import {test} from 'node:test';import assert from 'node:assert/strict';import {createStableObsPlan} from '../lib/obs-atlas.mjs';import {createObsStyle} from '../lib/obs-style.mjs';import {defaults} from '../lib/state.mjs';
const fixture=()=>({preset:{settings:{...defaults,bounceSpeaking:true,colorBackground:true},streamkitUrl:'https://streamkit.discord.com/overlay/voice/123456789012345678/234567890123456789',links:Array.from({length:11},(_,i)=>({gameKey:'p'+i,discordId:String(800000000000000000n+BigInt(i)),label:'',order:i}))},game:{displayPlayers:Array.from({length:11},(_,i)=>({key:'p'+i,color:'#38e7df',colorId:10,lifeState:'alive'}))}});
const plan=s=>createStableObsPlan(s,createObsStyle);
test('生死・色・人数・ロビー復帰は静的CSSとブラウザー寸法を変更しない',()=>{for(const orientation of ['horizontal','vertical']){const initial=fixture();initial.preset.settings.orientation=orientation;const a=plan(initial);for(const mutate of [s=>s.game.displayPlayers[0].lifeState='exiled',s=>s.game.displayPlayers[0].lifeState='dead',s=>{s.game.displayPlayers[0].color='#ca243e';s.game.displayPlayers[0].colorId=0;},s=>s.game.displayPlayers.pop(),s=>s.game.displayPlayers=[],s=>s.game.displayPlayers.reverse()]){const s=structuredClone(initial);mutate(s);const b=plan(s);assert.equal(b.css,a.css);assert.equal(b.layoutRevision,a.layoutRevision);assert.deepEqual(b.atlas,a.atlas);assert.deepEqual(b.layer,a.layer);}const dead=structuredClone(initial);dead.game.displayPlayers[0].lifeState='dead';assert(plan(dead).layerState.graphics[0].badge);assert.notEqual(plan(dead).revision,a.revision);}});
test('見た目や登録の変更は静的配置を更新し、最大人数と大きさでも8192以内に収める',()=>{const initial=fixture(),a=plan(initial);initial.preset.settings.size=120;assert.notEqual(plan(initial).layoutRevision,a.layoutRevision);for(const orientation of ['horizontal','vertical']){initial.preset.settings={...defaults,orientation,size:160,characterScale:160,nameSize:40,gap:60,verticalNamePosition:'right'};initial.preset.links=Array.from({length:50},(_,i)=>({gameKey:'p'+i,discordId:String(800000000000000000n+BigInt(i))}));const p=plan(initial);assert(p.layer.width<=8192&&p.layer.height<=8192);}});

test('通常の15人までの設定範囲は描画面に収まり、人数変更でブラウザー寸法を変えない',()=>{
 for(const orientation of ['horizontal','vertical'])for(const size of [40,160])for(const characterScale of [50,160])for(const nameSize of [8,40])for(const gap of [0,60])for(const position of ['overlap',orientation==='vertical'?'right':'below'])for(const bounceSpeaking of [false,true]){
  const s=fixture();s.preset.settings={...defaults,orientation,size,characterScale,nameSize,gap,bounceSpeaking,motionHeight:32,horizontalNamePosition:orientation==='horizontal'?position:'below',verticalNamePosition:orientation==='vertical'?position:'right'};
  s.preset.links=Array.from({length:15},(_,i)=>({gameKey:'p'+i,discordId:String(800000000000000000n+BigInt(i))}));
  s.game.displayPlayers=s.preset.links.map(l=>({key:l.gameKey,colorKnown:false,lifeState:'alive'}));
  const all=plan(s);for(const count of [0,1,11,15]){s.game.displayPlayers=s.preset.links.slice(0,count).map(l=>({key:l.gameKey,colorKnown:false,lifeState:'alive'}));const p=plan(s);assert(p.width<=p.layer.planeWidth&&p.height<=p.layer.planeHeight,JSON.stringify(s.preset.settings));assert.deepEqual(p.layer,all.layer);assert.equal(p.css,all.css);}
 }
});

test('縦の左右切り替えでOBSのクルーと死亡マークを移動し、横並びは変更しない',()=>{
 const s=fixture(),cfg=s.preset.settings;
 s.game.displayPlayers[0].lifeState='dead';
 const horizontal=plan(s);
 cfg.verticalCrewPosition='right';
 assert.equal(plan(s).css,horizontal.css);
 cfg.orientation='vertical';
 for(const name of ['overlap','right']){
  cfg.verticalNamePosition=name;
  for(const side of ['left','right']){
   cfg.verticalCrewPosition=side;
   const result=plan(s),g=createObsStyle(s).layout,first=result.layerState.graphics[0];
   assert.equal(first.crew.x,g.crewLeft);
   assert.equal(first.crew.x,g.pad+(side==='right'?cfg.size+12:0));
   assert.equal(g.avatarLeft,g.pad+(side==='left'?g.crewWidth+12:0));
   assert.ok(first.badge.x>g.avatarLeft&&first.badge.x<g.avatarLeft+cfg.size);
   assert.ok(first.crew.x+first.crew.width<=g.rowWidth);
  }
 }
});
