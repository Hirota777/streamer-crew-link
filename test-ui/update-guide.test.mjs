import {test} from 'node:test';import assert from 'node:assert/strict';import {chromium} from 'playwright';import {mkdtemp,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {createApp} from '../server.mjs';
test('更新前に変更点と必要操作を表示し、更新後は確認状態と再表示を扱う',async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'update-guide-ui-')),port=38596,app=await createApp({directory,port,allowPlaintextSettings:true});let browser;
 try{
  await new Promise(r=>app.server.listen(port,'127.0.0.1',r));browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:1000,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   let callback;const actions=[{id:'save',title:'配信を終了',description:'更新前に保存',phase:'before',required:true},{id:'obs',title:'OBS再読み込み',description:'<img src=x onerror=alert(1)>手順',phase:'after',required:true}];
   const current={revision:1,phase:'available',current:'1.2.0',installed:true,autoCheck:true,release:{version:'1.2.1',size:10,notes:'変更点を表示',actions}};
   const guide={version:'1.2.1',changes:['更新後の変更点'],actions:[{...actions[1],acknowledged:false}]};window.emitGuide=()=>{current.revision++;current.release=null;current.phase='current';current.afterUpdate=guide;current.guideAvailable=true;callback(current);};
   window.crewLink={onUpdate:fn=>callback=fn,update:async(action,value)=>{if(action==='ack-guide'){guide.actions.find(a=>a.id===value).acknowledged=true;current.revision++;}if(action==='close-guide'){current.afterUpdate=null;current.revision++;}if(action==='guide'){current.afterUpdate=guide;current.revision++;}return current;}};
  });
  await page.goto('http://127.0.0.1:'+port);await page.locator('#update-required').waitFor({state:'visible'});assert.equal(await page.locator('#update-notes-wrap').getAttribute('open'),'');assert.match(await page.locator('#update-required').innerText(),/更新前に必要なこと/);assert.match(await page.locator('#update-required').innerText(),/更新後に必要な操作/);assert.equal(await page.locator('#update-required img').count(),0);
  await page.evaluate(()=>window.emitGuide());await page.locator('#update-after').waitFor({state:'visible'});assert.equal(await page.locator('#update-after-close').isDisabled(),true);await page.getByRole('button',{name:'確認しました',exact:true}).click();assert.equal(await page.getByRole('button',{name:'確認済み',exact:true}).isDisabled(),true);await page.locator('#update-after-close').click();await page.locator('#update-after').waitFor({state:'hidden'});
  await page.getByRole('tab',{name:'初期設定',exact:true}).click();await page.locator('.update-settings>summary').click();await page.locator('#update-guide').click();await page.locator('#update-after').waitFor({state:'visible'});assert.equal(await page.getByRole('button',{name:'確認済み',exact:true}).isDisabled(),true);assert.deepEqual(errors,[]);
 }finally{await browser?.close();app.shutdown();await rm(directory,{recursive:true,force:true});}
});
