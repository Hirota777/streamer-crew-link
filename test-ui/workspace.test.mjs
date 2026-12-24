import {test} from 'node:test';import assert from 'node:assert/strict';import {chromium} from 'playwright';import {mkdtemp,rm} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {createApp} from '../server.mjs';
const url='https://streamkit.discord.com/overlay/voice/123456789012345678/234567890123456789';let port=38151;
async function fixture(run){const directory=await mkdtemp(path.join(os.tmpdir(),'crew-workspace-ui-')),listenPort=port++,app=await createApp({directory,port:listenPort,allowPlaintextSettings:true});let browser,feed;
 try{await app.store.save({streamkitUrl:url,links:[{gameKey:'a',gameName:'A',discordId:'345678901234567890',label:'A',visible:true}],settings:{displaySource:'streamkit',orientation:'vertical'}});app.ingestGame({scene:'Lobby',players:[{key:'a',name:'A',color:'#ca243e',colorId:0}]});feed=setInterval(()=>app.ingestGame({scene:'Lobby',players:[{key:'a',name:'A',color:'#ca243e',colorId:0}]}),500);await new Promise(r=>app.server.listen(listenPort,'127.0.0.1',r));browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:780,height:930}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>{window.crewLink={exportPreset:async value=>{window.exportTarget=value;return true;}};});page.on('dialog',d=>d.accept());await page.goto('http://127.0.0.1:'+listenPort);await page.waitForSelector('#preview-crew .Voice_voiceState__scl');await run({app,page});assert.deepEqual(errors,[]);}finally{clearInterval(feed);await browser?.close();app.shutdown();await rm(directory,{recursive:true,force:true});}}
test('同じCSSの見本で形状・背景濃度・発言を試し、保存まではOBS用設定を変えない',()=>fixture(async({app,page})=>{
 assert.equal(await page.locator('#discord-connection').count(),0);assert.equal(await page.locator('#obs-toggle').isVisible(),false);assert.equal(await page.locator('#member-count').innerText(),'1');
 await page.locator('#appearance-look').click();await page.locator('#avatarShape').selectOption('square');await page.waitForFunction(()=>getComputedStyle(document.querySelector('.Voice_avatar__scl')).borderRadius==='0px');assert.equal(app.store.current.settings.avatarShape,'rounded');
 await page.locator('#appearance-speaking').click();await page.locator('#bounceSpeaking').check();await page.waitForFunction(()=>getComputedStyle(document.querySelector('.Voice_avatar__scl')).animationName==='scl-bounce');await page.locator('#preview-speaking').uncheck();assert.equal(await page.locator('.Voice_avatar__scl').evaluate(e=>getComputedStyle(e).animationName),'none');
 await page.locator('#appearance-layout').click();await page.locator('#verticalNamePosition').selectOption('right');await page.locator('#appearance-look').click();await page.locator('#advanced-appearance>summary').click();await page.locator('#nameOpacity').fill('25');await page.locator('#nameOpacity').dispatchEvent('input');await page.waitForFunction(()=>getComputedStyle(document.querySelector('.Voice_name__scl')).backgroundColor==='rgba(17, 24, 32, 0.25)');
 await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');assert.equal(app.store.current.settings.avatarShape,'square');assert.equal(app.store.current.settings.nameOpacity,25);assert.equal(app.store.current.links[0].label,'A');
 await page.locator('#displaySource').selectOption('game');await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');assert.equal(await page.locator('#game-overlay-bar').isVisible(),true);assert.equal(await page.locator('#obs-toggle').isVisible(),false);assert.equal(await page.locator('#preview-crew .Voice_voiceState__scl').count(),0);
}));
test('見た目の名前変更・複製・削除・書き出し・読み込みで対応づけを変更しない',()=>fixture(async({app,page})=>{
 const members=structuredClone(app.store.current.links);assert.equal(await page.locator('#manage-members').count(),0);await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#manage-display').click();await page.locator('#manager-name').fill('新しい見た目');await page.locator('#preset-rename').click();await page.waitForFunction(()=>document.querySelector('#display-presets').selectedOptions[0].textContent==='新しい見た目');
 await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#manage-display').click();await page.locator('#preset-duplicate').click();await page.waitForFunction(()=>document.querySelector('#display-presets').selectedOptions[0].textContent.includes('コピー'));const duplicate=app.store.display.id;
 await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#manage-display').click();await page.locator('#preset-export').click();assert.equal(await page.evaluate(()=>window.exportTarget.id),duplicate);
 const payload={format:'streamer-crew-link-preset',version:1,kind:'display',preset:{name:'読み込み見本',settings:{size:100}}};await page.locator('#preset-import').setInputFiles({name:'display.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});await page.waitForSelector('#import-preview',{state:'visible'});assert.equal(app.store.data.displayPresets.length,2);await page.locator('#preset-import-confirm').click();await page.waitForFunction(()=>document.querySelector('#display-presets').selectedOptions[0].textContent.includes('読み込み見本'));
 await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#manage-display').click();await page.locator('#manager-name').fill('未確定');await page.locator('#preset-delete').click();await page.waitForFunction(()=>!document.querySelector('#preset-manager').open);assert.equal(app.store.data.displayPresets.length,2);assert.deepEqual(app.store.current.links,members);assert.equal(app.store.data.presets.length,1);
}));
test('デモは11人固定で、バックアップ画面を表示せず見た目と対応づけを保持する',()=>fixture(async({app,page})=>{
 await page.locator('#demo').click();await page.waitForFunction(()=>document.querySelectorAll('#preview-crew .Voice_voiceState__scl').length===11);assert.equal(await page.locator('#demo-count').count(),0);await page.locator('#displaySource').selectOption('game');await page.waitForFunction(()=>document.querySelectorAll('#preview-crew .crew-item').length===11);await page.locator('#displaySource').selectOption('streamkit');await page.waitForFunction(()=>document.querySelectorAll('#preview-crew .Voice_voiceState__scl').length===11);assert.equal(app.store.current.links.length,1);
 await page.locator('#demo').click();await page.locator('#appearance-look').click();await page.locator('#avatarShape').selectOption('square');await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#manage-display').click();assert.equal(await page.locator('#preset-manager').isVisible(),false);assert.match(await page.locator('#toast').innerText(),/未保存/);await page.getByRole('tab',{name:'配信画面',exact:true}).click();await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');
 await page.getByRole('tab',{name:'初期設定',exact:true}).click();assert.equal(await page.locator('#show-backups,#backup-dialog,#backup-restore').count(),0);assert.equal(app.store.current.settings.avatarShape,'square');assert.equal(app.store.current.links.length,1);
}));


test('白い発言枠と速さを見本で試し、保存した時だけOBSへ反映し再読込でも保持する',()=>fixture(async({app,page})=>{
 app.obsExport.setEnabled(true,app.snapshot());

 await page.locator('#appearance-speaking').click();await page.locator('#bounceSpeaking').check();
 await page.locator('#appearance-speaking').click();await page.getByRole('radio',{name:'デフォルト（白枠）',exact:true}).check();
 await page.locator('#motionSpeed').fill('200');await page.locator('#motionSpeed').dispatchEvent('input');
 await page.waitForFunction(()=>{const s=getComputedStyle(document.querySelector('.Voice_avatar__scl'));return s.borderTopColor==='rgb(255, 255, 255)'&&s.animationDuration==='0.24s';});
 assert.equal(app.store.current.settings.whiteSpeakingOutline,true);assert.equal(app.store.current.settings.motionSpeed,100);
 assert(!app.obsExport.outputStyleText.includes('animation:scl-bounce 0.24s'));
 assert.equal(await page.locator('#motionSpeed-value').innerText(),'200 %');
 await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');
 await new Promise(r=>setTimeout(r,1000));
 assert.equal(app.store.current.settings.whiteSpeakingOutline,true);assert.equal(app.store.current.settings.motionSpeed,200);
 const output=JSON.parse(app.obsExport.outputStyleText);assert(output.css.includes('animation:scl-bounce 0.24s'));assert(output.css.includes('border-color:#ffffff!important;box-shadow:none'));
 await page.reload();await page.locator('#appearance-speaking').click();assert.equal(await page.locator('#speakingOutline input:checked').inputValue(),'white');assert.equal(await page.locator('#motionSpeed').inputValue(),'200');
 await page.locator('#appearance-speaking').click();await page.locator('#bounceSpeaking').uncheck();assert.equal(await page.locator('#motionSpeed').isVisible(),false);assert.equal(await page.locator('#speakingOutline').isVisible(),true);
 await page.locator('#displaySource').selectOption('game');assert.equal(await page.locator('#speakingOutline').isVisible(),false);
}));


test('新しい発言設定をプリセット切替・未保存の復元・取り消し・クルーのみ切替で保持する',()=>fixture(async({app,page})=>{
 await page.locator('#appearance-speaking').click();await page.locator('#bounceSpeaking').check();await page.locator('#appearance-speaking').click();await page.getByRole('radio',{name:'デフォルト（白枠）',exact:true}).check();
 await page.locator('#motionSpeed').fill('150');await page.locator('#motionSpeed').dispatchEvent('input');await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');
 const original=app.store.data.activeDisplay;
 const post=(route,body)=>page.evaluate(async({route,body})=>{const {token}=await(await fetch('/api/bootstrap')).json();const r=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':token},body:JSON.stringify(body)});if(!r.ok)throw Error(await r.text());return r.json();},{route,body});
 await post('/api/display-presets/create',{name:'別の発言設定',settings:{bounceSpeaking:true,whiteSpeakingOutline:false,motionSpeed:50}});
 const other=app.store.data.activeDisplay;await page.waitForFunction(id=>document.querySelector('#display-presets').value===id,other);
 assert.equal(await page.locator('#speakingOutline input:checked').inputValue(),'crew');assert.equal(await page.locator('#motionSpeed').inputValue(),'50');
 await page.locator('#display-presets').selectOption(original);await page.waitForFunction(()=>document.querySelector('#motionSpeed').value==='150');assert.equal(await page.locator('#speakingOutline input:checked').inputValue(),'white');
 await page.locator('#appearance-speaking').click();await page.getByRole('radio',{name:'クルー色',exact:true}).check();await page.locator('#motionSpeed').fill('200');await page.locator('#motionSpeed').dispatchEvent('input');
 await post('/api/display-presets/select',{id:other});await page.waitForFunction(id=>document.querySelector('#display-presets').value===id,other);
 await post('/api/display-presets/select',{id:original});await page.waitForFunction(id=>document.querySelector('#display-presets').value===id,original);
 assert.equal(await page.locator('#speakingOutline input:checked').inputValue(),'crew');assert.equal(await page.locator('#motionSpeed').inputValue(),'200');assert.equal(app.store.current.settings.motionSpeed,150);
 await page.locator('#discard').click();assert.equal(await page.locator('#speakingOutline input:checked').inputValue(),'white');assert.equal(await page.locator('#motionSpeed').inputValue(),'150');
 await page.locator('#displaySource').selectOption('game');await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');assert.equal(app.store.current.settings.motionSpeed,150);assert.equal(app.store.current.settings.whiteSpeakingOutline,true);
 await page.locator('#displaySource').selectOption('streamkit');await page.locator('#appearance-speaking').click();assert.equal(await page.locator('#speakingOutline').isVisible(),true);assert.equal(await page.locator('#motionSpeed').inputValue(),'150');
 await page.locator('#discard').click();assert.equal(await page.locator('#speakingOutline').isVisible(),false);
}));


test('発言枠は白が初期値で、クルー色と白を保存してOBSと見本へ同じ色を反映する',()=>fixture(async({app,page})=>{
 app.obsExport.setEnabled(true,app.snapshot());await page.locator('#appearance-speaking').click();
 assert.equal(await page.locator('#speakingOutline strong').allTextContents().then(v=>v.join('/')),'デフォルト（白枠）/クルー色');assert.equal(await page.locator('#speakingOutline input:checked').inputValue(),'white');assert.equal(await page.locator('#speaking-outline-note').count(),0);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.Voice_avatar__scl')).borderTopColor==='rgb(255, 255, 255)');
 for(const [value,color,hex] of [['crew','rgb(202, 36, 62)','#ca243e'],['white','rgb(255, 255, 255)','#ffffff']]){
  await page.locator('#appearance-speaking').click();await page.getByRole('radio',{name:value==='white'?'デフォルト（白枠）':'クルー色',exact:true}).check();assert.equal(await page.locator('#speaking-outline-note').count(),0);await page.waitForFunction(color=>getComputedStyle(document.querySelector('.Voice_avatar__scl')).borderTopColor===color,color);
  await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');
  await new Promise(r=>setTimeout(r,1000));assert(JSON.parse(app.obsExport.outputStyleText).css.includes('border-color:'+hex+'!important;box-shadow:none'));
 }
}));

test('縦表示のクルーを左右に移し、保存・再読込と横表示への切替を確認する',()=>fixture(async({app,page})=>{
 await page.locator('#appearance-layout').click();
 const side=page.locator('#verticalCrewPosition');
 assert.equal(await side.inputValue(),'left');
 await side.selectOption('right',{timeout:4000});
 await page.waitForFunction(()=>{
   const a=document.querySelector('#preview-crew .Voice_avatar__scl');
   return a&&parseFloat(getComputedStyle(a.closest('li'),'::before').left)>parseFloat(getComputedStyle(a).left);
 },null,{timeout:4000});
 await page.locator('#save-display').click();
 await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');
 assert.equal(app.store.current.settings.verticalCrewPosition,'right');
 await page.reload();await page.waitForSelector('#preview-crew .Voice_avatar__scl');
 await page.locator('#appearance-layout').click();assert.equal(await side.inputValue(),'right');
 await page.locator('#orientation').selectOption('horizontal');assert.equal(await side.isVisible(),false);
 await page.locator('#orientation').selectOption('vertical');assert.equal(await side.isVisible(),true);
 await page.locator('#displaySource').selectOption('game');assert.equal(await side.isVisible(),false);
}));
