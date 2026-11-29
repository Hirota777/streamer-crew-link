export function setupUpdateUI({canInstall,notify=()=>{}}){
 if(!window.crewLink?.update)return;
 window.crewLinkCanInstallUpdate=canInstall;
 const panel=document.createElement('section');panel.className='update-panel';panel.hidden=true;panel.setAttribute('aria-label','アプリの更新');
 panel.innerHTML='<div class="update-heading"><strong id="update-title"></strong><span id="update-version"></span></div><p id="update-message" role="status" aria-live="polite"></p><progress id="update-progress" hidden max="100"></progress><details id="update-notes-wrap"><summary>変更内容</summary><pre id="update-notes"></pre></details><div class="update-actions"><button id="update-download" class="primary small">更新する</button><button id="update-install" class="primary small">終了して更新</button><button id="update-release" class="secondary small">配布ページを開く</button><button id="update-later" class="secondary small">あとで</button><button id="update-skip" class="secondary small">このバージョンをスキップ</button><button id="update-cancel" class="secondary small">ダウンロードを中止</button></div>';
 document.querySelector('.app-header').after(panel);
 const required=document.createElement('div');required.id='update-required';required.hidden=true;panel.querySelector('.update-actions').before(required);
 const after=document.createElement('section');after.className='update-panel';after.id='update-after';after.hidden=true;after.innerHTML='<strong id="update-after-title"></strong><pre id="update-after-notes"></pre><ul id="update-after-actions"></ul><button id="update-after-close" class="secondary small">案内を閉じる</button>';panel.after(after);
 const box=document.createElement('details');box.className='panel storage-settings update-settings';box.innerHTML='<summary>アプリの更新</summary><label class="check"><input id="update-auto" type="checkbox" checked> 起動時に更新を確認する</label><button id="update-check" class="secondary small">更新を確認</button><p class="footnote">新しい正式リリースがある場合にお知らせします。更新のインストール前にアプリを終了するため、OBS表示は一時停止します。</p>';
 document.querySelector('#connections').prepend(box);
 const skipped=document.createElement('p');skipped.id='update-skipped';skipped.className='footnote';skipped.hidden=true;box.append(skipped);const guideButton=document.createElement('button');guideButton.id='update-guide';guideButton.className='secondary small';guideButton.textContent='更新後の案内を確認';guideButton.hidden=true;box.append(guideButton);
 const $=id=>document.getElementById(id);let revision=-1,actionBusy=false,latestState=null,notesVersion='';
 function actionItem(a,confirm=false){const item=document.createElement('li'),title=document.createElement('strong'),body=document.createElement('p');title.textContent=(a.required?'【必要】':'')+a.title;body.textContent=a.description;item.append(title,body);if(confirm){const button=document.createElement('button');button.className='secondary small';button.textContent=a.acknowledged?'確認済み':'確認しました';button.disabled=!!a.acknowledged;button.onclick=()=>act('ack-guide',a.id);item.append(button);}return item;}
 function receive(state){
  if(!state||state.revision<revision)return;revision=state.revision;latestState=state;
  const {phase,release,message,installed}=state,available=!!release,download=phase==='downloading',ready=phase==='ready';
  panel.hidden=!available&&!message&&!state.lastResult;panel.dataset.phase=phase;
  $('update-title').textContent=available?'新しいバージョンがあります':'アプリの更新';
  $('update-version').textContent=available?`${state.current} → ${release.version}`:'';
  $('update-message').textContent=[state.lastResult,message,available&&!installed?'ZIP版・開発版では、配布ページからMSI版をインストールしてください。':''].filter(Boolean).join(' ');
  $('update-auto').checked=state.autoCheck;$('update-auto').disabled=state.storageAvailable===false;$('update-check').disabled=phase==='checking'||download;
  $('update-progress').hidden=!download;$('update-progress').value=available&&release.size&&Number.isFinite(state.received)?Math.max(0,Math.min(100,state.received/release.size*100)):0;
  if(available&&notesVersion!==release.version){$('update-notes-wrap').open=true;notesVersion=release.version;}
  required.hidden=!release?.actions?.length;required.replaceChildren();if(release?.actions?.length){for(const phase of ['before','after']){const items=release.actions.filter(a=>a.phase===phase);if(!items.length)continue;const title=document.createElement('strong');title.textContent=phase==='before'?'更新前に必要なこと':'更新後に必要な操作';const list=document.createElement('ul');list.append(...items.map(a=>actionItem(a)));required.append(title,list);}}
  const guide=state.afterUpdate;after.hidden=!guide;$('update-guide').hidden=!state.guideAvailable;if(guide){$('update-after-title').textContent=`v${guide.version}への更新が完了しました`;$('update-after-notes').textContent=guide.changes.join('\n');$('update-after-actions').replaceChildren(...guide.actions.map(a=>actionItem(a,true)));$('update-after-close').disabled=guide.actions.some(a=>a.required&&!a.acknowledged);}
  $('update-notes-wrap').hidden=!available;$('update-notes').textContent=release?.notes||'変更内容は配布ページをご確認ください。';
  $('update-download').hidden=!available||!installed||download||ready;
  $('update-install').hidden=!ready;$('update-release').hidden=!available;
  $('update-later').hidden=download;$('update-later').textContent=available?'あとで':'閉じる';$('update-skip').hidden=!available||download||ready;$('update-cancel').hidden=!download;
  $('update-later').title='今回は閉じます。起動時の自動確認が有効なら次回また通知します。';$('update-skip').title='この版の自動通知を止めます。手動の更新確認では表示します。';
  skipped.hidden=!state.skippedVersion;skipped.textContent=state.skippedVersion?`v${state.skippedVersion}の自動通知を停止中（手動の更新確認では表示）`:'';
 }
 async function act(action,value){
  const parallel=['cancel','preference','release'].includes(action);if(actionBusy&&!parallel)return;
  if(action==='install'&&!canInstall()){$('update-message').textContent='未保存の編集があります。編集したプリセットを保存するか、変更を元に戻してから更新してください。';return;}
  if(!parallel)actionBusy=true;
  const selected=latestState?.release;
  try{const result=await window.crewLink.update(action,value);receive(result);if(action==='later'&&selected)notify(result.autoCheck?'今回は閉じました。次回起動時に更新をもう一度お知らせします。':'今回は閉じました。手動の更新確認で再び表示できます。');if(action==='skip'&&selected)notify(`v${selected.version}の自動通知を停止しました。手動の更新確認では表示します。`);}catch{panel.hidden=false;$('update-message').textContent='更新操作に失敗しました。時間をおいてお試しください。';}
  finally{if(!parallel)actionBusy=false;}
 }
 for(const [id,action]of [['update-check','check'],['update-download','download'],['update-install','install'],['update-release','release'],['update-later','later'],['update-skip','skip'],['update-cancel','cancel']])$(id).onclick=()=>act(action);
 $('update-guide').onclick=()=>act('guide');$('update-after-close').onclick=()=>act('close-guide');
 $('update-auto').onchange=event=>act('preference',event.target.checked);
 window.crewLink.onUpdate(receive);act('status');
}
