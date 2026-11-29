import {decryptSettings,isEncryptedSettings} from './settings-crypto.js';
export function setupSettingsTransfer({canChange,setBusy,post,receive,toast,beforeImport}){
 const $=s=>document.querySelector(s);let pending=null;
 const password=(exporting)=>new Promise(resolve=>{
  const dialog=$('#settings-password-dialog'),input=$('#settings-password'),confirm=$('#settings-password-confirm'),error=$('#settings-password-error');
  input.value='';confirm.value='';error.textContent='';confirm.parentElement.hidden=!exporting;$('#settings-password-title').textContent=exporting?'設定を暗号化して書き出す':'設定ファイルのパスワード';
  let result=null;dialog.onclose=()=>{input.value='';confirm.value='';resolve(result);};
  $('#settings-password-cancel').onclick=()=>dialog.close();$('#settings-password-continue').onclick=()=>{if(!input.value||(exporting&&input.value.length<10)){error.textContent=exporting?'10文字以上のパスワードを入力してください。':'パスワードを入力してください。';return;}if(exporting&&input.value!==confirm.value){error.textContent='パスワードが一致しません。';return;}result=input.value;dialog.close();};dialog.showModal();input.focus();
 });
 $('#settings-export').onclick=async()=>{if(!canChange())return;if(!window.crewLink?.exportSettings){toast('設定の書き出しはWindowsデスクトップアプリで行ってください。');return;}setBusy(true);try{if(!await window.crewLink.exportSettings())return;toast('設定一式をWindowsユーザーに紐づけて暗号化しました。');}catch(e){toast(e.message||'設定を書き出せませんでした。');}finally{setBusy(false);}};
 async function preview(read){setBusy(true);pending=null;try{let value=await read();if(!value)return;if(value.format==='streamer-crew-link-settings-windows')throw Error('このファイルはWindowsデスクトップアプリで読み込んでください。');if(isEncryptedSettings(value)){let secret=await password(false);if(secret===null)return;value=await decryptSettings(value,secret);secret='';}const summary=await post('/api/settings/import-preview',{value});pending={value,baseFingerprint:summary.baseFingerprint};$('#settings-import-summary').textContent=`対応づけ ${summary.members}件・表示先 ${summary.targets}件・見た目プリセット ${summary.presets}件（選択：${summary.activeDisplay}）`;}catch(e){toast(e.message||'設定を読み込めませんでした。');}finally{setBusy(false);}if(pending)$('#settings-import-dialog').showModal();}
 $('#settings-import').onclick=()=>{if(!canChange())return;if(window.crewLink?.readSettings)preview(()=>window.crewLink.readSettings());else{$('#settings-import-file').value='';$('#settings-import-file').click();}};
 $('#settings-import-file').onchange=()=>{if(!canChange())return;const file=$('#settings-import-file').files[0];if(!file)return;preview(async()=>{if(file.size>2*1024*1024)throw Error('2 MB以内の設定ファイルを選んでください。');return JSON.parse((await file.text()).replace(/^\uFEFF/,''));});};
 $('#settings-import-cancel').onclick=()=>$('#settings-import-dialog').close();
 $('#settings-import-dialog').addEventListener('close',()=>{pending=null;});
 $('#settings-import-apply').onclick=async()=>{if(!pending||!canChange())return;const payload=pending;$('#settings-import-dialog').close();setBusy(true);try{const state=await post('/api/settings/import',payload);beforeImport();receive(state);toast('設定一式を読み込みました。OBS連携は停止中です。表示を確認してから再開してください。');}catch(e){toast(e.message||'設定を読み込めませんでした。');}finally{setBusy(false);}};
}
