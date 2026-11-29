import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createObsStyle} from '../lib/obs-style.mjs';
import {createStableObsPlan} from '../lib/obs-atlas.mjs';
import {defaults} from '../lib/state.mjs';

test('白枠・速さ・発言停止・動きを減らす設定を縦横と名前位置の組み合わせで実ブラウザー確認',async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage();let cases=0;
  for(const orientation of ['horizontal','vertical'])for(const overlap of [false,true])for(const whiteSpeakingOutline of [false,true])for(const motionSpeed of [50,100,200]){
   const state={preset:{settings:{...defaults,orientation,whiteSpeakingOutline,motionSpeed,bounceSpeaking:true,showCharacter:false,horizontalNamePosition:overlap?'overlap':'below',verticalNamePosition:overlap?'overlap':'right'},streamkitUrl:'https://streamkit.discord.com/overlay/voice/123456789012345678/234567890123456789',links:[0,1].map(i=>({gameKey:'p'+i,discordId:String(800000000000000000n+BigInt(i))}))},game:{displayPlayers:[0,1].map(i=>({key:'p'+i,color:i?'#12abef':'#ca243e',colorKnown:true,lifeState:'alive'}))}};
   const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/>');
   const markup='<ul class="Voice_voiceStates__test">'+state.preset.links.map((l,i)=>`<li class="Voice_voiceState__test"><img id="avatar${i}" class="Voice_avatar__test Voice_avatarSpeaking__test" src="${image}#/avatars/${l.discordId}/"><div class="Voice_user__test"><span class="Voice_name__test">Test ${i}</span></div></li>`).join('')+'</ul>';
   for(const atlas of [false,true]){
    const css=atlas?createStableObsPlan(state,createObsStyle).css:createObsStyle(state).css;
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.setContent('<style>'+css+'</style>'+markup);
    const read=()=>page.locator('img').evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e);return {color:s.borderTopColor,duration:s.animationDuration,animation:s.animationName};}));
    const values=await read();for(const [i,v]of values.entries()){
     assert.equal(v.color,whiteSpeakingOutline?'rgb(255, 255, 255)':i?'rgb(18, 171, 239)':'rgb(202, 36, 62)');
     assert.equal(v.duration,(Math.round(.48*100/motionSpeed*1000)/1000)+'s');assert.equal(v.animation,'scl-bounce');
    }
    await page.emulateMedia({reducedMotion:'reduce'});for(const v of await read())assert.equal(v.animation,'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('img').evaluateAll(nodes=>nodes.forEach(e=>e.classList.remove('Voice_avatarSpeaking__test')));
    for(const v of await read()){assert.equal(v.animation,'none');assert.equal(v.color,'rgb(82, 96, 119)');}
    cases++;
   }
  }
  assert.equal(cases,48);
 }finally{await browser.close();}
});
