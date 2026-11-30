import {test} from 'node:test';import assert from 'node:assert/strict';
import {chromium} from 'playwright';import {mkdtemp,rm,mkdir} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {createApp} from '../server.mjs';
let port=38931;
async function fixture(run){
 const directory=await mkdtemp(path.join(os.tmpdir(),'appearance-redesign-')),p=port++,app=await createApp({directory,port:p,allowPlaintextSettings:true,now:()=>1000});let browser;
 try{
  const players=[{key:'white',name:'しろ',color:'#d6e0f0',colorId:7},{key:'red',name:'あか',color:'#ca243e',colorId:0}];
  await app.store.save({streamkitUrl:'https://streamkit.discord.com/overlay/voice/123456789012345678/234567890123456789',links:players.map((v,i)=>({gameKey:v.key,gameName:v.name,discordId:String(800000000000000000n+BigInt(i))}))});app.ingestGame({scene:'Lobby',players});
  await new Promise(r=>app.server.listen(p,'127.0.0.1',r));browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:1200,height:1000}}),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+p,{waitUntil:'domcontentloaded',timeout:30000});assert.equal((await page.request.get(new URL('/appearance.js',page.url()).href)).status(),200);await page.locator('#display-presets option').first().waitFor({state:'attached'});
  await run({app,page});assert.deepEqual(errors,[]);
 }finally{await browser?.close();app.shutdown();await rm(directory,{recursive:true,force:true});}
}
test('3カテゴリを切り替えても未保存にならず、キーボードで移動でき、不要な設定を隠す',()=>fixture(async({app,page})=>{
 const before=structuredClone(app.store.current.settings);assert.equal(await page.locator('#orientation').isVisible(),true);assert.equal(await page.locator('details.display-options').count(),0);assert.equal(await page.locator('#life-help-details,.life-help,#speaking-outline-note').count(),0);await page.reload();await page.locator('#orientation').waitFor({state:'visible'});
 for(const key of ['layout','look','speaking']){await page.locator('#appearance-'+key).click();assert.equal(await page.locator('.settings-sections>section:visible').count(),1);assert.equal(await page.locator('#appearance-panel-'+key).isVisible(),true);assert.equal(await page.locator('#save-label').textContent(),'保存済み');}
 await page.locator('#appearance-layout').focus();await page.keyboard.press('End');assert.equal(await page.locator('#appearance-speaking').getAttribute('aria-selected'),'true');await page.keyboard.press('ArrowLeft');assert.equal(await page.locator('#appearance-look').getAttribute('aria-selected'),'true');
 assert.deepEqual(app.store.current.settings,before);
 await page.locator('#appearance-speaking').click();await page.locator('#displaySource').selectOption('game');assert.equal(await page.locator('#appearance-speaking').isDisabled(),true);assert.equal(await page.locator('#speaking-focus').count(),0);assert.equal(await page.locator('#appearance-layout').getAttribute('aria-selected'),'true');
 await page.locator('#appearance-look').click();assert.equal(await page.locator('#showCharacter').isVisible(),false);assert.equal(await page.locator('#showStatus').isVisible(),true);assert.equal(app.store.current.settings.displaySource,'streamkit');
}));

test('全カテゴリで同じ11人の見本を表示し、参考画像なしで発言枠と速さを保存する',()=>fixture(async({app,page})=>{
 const baseline=app.obsExport.outputStyleText;
 await page.locator('#demo').click();await page.waitForFunction(()=>document.querySelectorAll('#preview-crew li').length===11);
 await page.evaluate(()=>window.firstPreview=document.querySelector('#preview-crew li'));
 for(const category of ['speaking','look','layout','speaking']){await page.locator('#appearance-'+category).click();assert(await page.locator('#preview-viewport').isVisible());assert.equal(await page.locator('#preview-crew li').count(),11);assert(await page.evaluate(()=>window.firstPreview===document.querySelector('#preview-crew li')));}
 assert.equal(await page.locator('.outline-illustration,#speaking-focus').count(),0);
 const speaker=page.locator('#preview-crew .Voice_avatarSpeaking__scl');assert.equal(await speaker.evaluate(e=>e.closest('li').dataset.previewName),'あか');
 await page.getByRole('radio',{name:'クルー色',exact:true}).check();await page.waitForFunction(()=>getComputedStyle(document.querySelector('#preview-crew .Voice_avatarSpeaking__scl')).borderTopColor==='rgb(202, 36, 62)');
 await page.locator('#bounceSpeaking').check();await page.locator('#motionSpeed').fill('200');await page.locator('#motionSpeed').dispatchEvent('input');await page.waitForFunction(()=>getComputedStyle(document.querySelector('#preview-crew .Voice_avatarSpeaking__scl')).animationDuration==='0.24s');
 assert.equal(app.store.current.settings.whiteSpeakingOutline,true);assert.equal(app.obsExport.outputStyleText,baseline);
 await page.locator('#save-display').click();await page.waitForFunction(()=>document.querySelector('#save-label').textContent==='保存済み');assert.equal(app.store.current.settings.motionSpeed,200);assert.equal(app.store.current.settings.whiteSpeakingOutline,false);
 await page.setViewportSize({width:1080,height:930});const settings=await page.locator('.display-options').boundingBox(),preview=await page.locator('.preview-main').boundingBox();assert(preview.x>=settings.x+settings.width-1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await mkdir(path.resolve('../../../outputs'),{recursive:true});await page.locator('#preview').screenshot({path:path.resolve('../../../outputs/v1.2.2-appearance-common.png')});
 await page.setViewportSize({width:1079,height:930});const narrow=await page.locator('.preview-main').boundingBox();assert(narrow.x<preview.x);
}));

test('重複IDの登録先を絞り込み外から表示・ハイライトし、対応づけとID非表示を維持する',()=>fixture(async({app,page})=>{
 app.ingestGame({scene:'Lobby',players:[{key:'white',name:'しろ',color:'#d6e0f0',colorId:7},{key:'new',name:'新人',color:'#117f2d',colorId:2}]});
 await page.getByRole('tab',{name:'メンバー',exact:true}).click();await page.locator('#member-filter').selectOption('needs');
 const id=page.getByRole('textbox',{name:'新人のDiscord参加者',exact:true});await id.waitFor();await id.fill('800000000000000001');await id.dispatchEvent('change');
 assert.equal(await page.locator('#member-filter').inputValue(),'all');assert.match(await page.locator('#member-duplicate-text').textContent(),/あか/);assert(!await page.locator('#member-duplicate-text').textContent().then(t=>t.includes('800000000000000001')));
 const target=page.locator('#mapping-rows tr.member-id-match');assert.equal(await target.getAttribute('data-game-key'),'red');assert.equal(await target.locator('.member-registered').textContent(),'登録済み');assert.equal(await target.locator('input').first().inputValue(),'');assert.equal(app.store.current.links.length,2);
 await page.locator('#member-duplicate-show').click();assert.equal(await target.evaluate(e=>e===document.activeElement),true);
 await page.locator('#member-duplicate-close').click();assert.equal(await target.count(),0);assert.equal(await page.locator('#member-duplicate-notice').isVisible(),false);
 await page.getByRole('textbox',{name:'新人のDiscord参加者',exact:true}).fill('800000000000000009');await page.getByRole('textbox',{name:'新人のDiscord参加者',exact:true}).dispatchEvent('change');
 await page.waitForFunction(()=>document.querySelector('[data-game-key="new"] .member-registered')?.textContent==='登録済み');
}));
