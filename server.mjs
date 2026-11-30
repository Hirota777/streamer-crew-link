import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {Store,cleanGame,cleanSettings,cleanLinks} from './lib/state.mjs';
import {DiscordSession} from './lib/discord-session.mjs';
import {Discord} from './lib/discord.mjs';
import {OAuthFlow} from './lib/oauth.mjs';
import {GamePresentation} from './lib/game-presentation.mjs';
import {APPLICATION} from './lib/application.mjs';
import {ObsStyleExport,createObsStyle} from './lib/obs-style.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
export async function createApp({directory=path.join(here,'data'),port=37891,credentialVault=null,settingsCipher=null,allowPlaintextSettings=false,clearLegacyData=async()=>{},discordClient,rpcEnabled=false,openExternal,now=Date.now,spriteEncoder=null,licenseDirectory=here,readerLicenseDirectory=path.join(here,'reader')}={}){
  const store=new Store(directory,{cipher:settingsCipher,allowPlaintext:allowPlaintextSettings});await store.load();
  const obsExport=new ObsStyleExport(directory,{spriteEncoder,now,getState:()=>snapshot(false,true)});
  const csrf=randomBytes(32).toString('hex');
  const oauth=new OAuthFlow({application:APPLICATION,openExternal});
  const client=discordClient??new Discord({authorize:()=>oauth.begin(),cancelAuthorization:()=>oauth.cancel()});
  const discord=new DiscordSession({vault:credentialVault,client}), streams=new Set(),liveStreams=new Set(),layerStreams=new Set();await discord.initialize();
  const presentation=new GamePresentation({now});
  const instanceId=randomBytes(16).toString('hex');let stateVersion=0;
  let game=null,lastGame=null,mode='live',demoTimer=null,connecting=false,reader={status:'waiting',message:'Among Usの起動を待っています'};
  const demoGame={version:'表示確認用',modVersion:'デモ',scene:'Lobby',lifeTracking:true,players:Array.from({length:11},(_,i)=>({key:'demo-game-'+i,name:['しろ','くろ','もも','そら','あお','むらさき','きいろ','みどり','あか','ライム','ローズ'][i],color:['#d6e0f0','#353846','#f3a6c5','#38e7df','#253fcd','#7739c4','#fff3a1','#147a45','#ca243e','#6ae33d','#d448aa'][i],colorId:[7,6,3,10,1,8,5,2,0,11,13][i],lifeState:i===2?'dead':i===5?'exiled':'alive',stable:false}))};
  let demoMembers=[],obsPaused=false;
  // Start only after committed setup changes, never on a heartbeat or demo frame.
  function syncObs(){
    const ready=store.current.settings.displaySource==='streamkit'&&!!store.current.streamkitUrl;
    if(!ready){if(obsExport.requested)obsExport.setEnabled(false,snapshot());return;}
    if(mode!=='live'||obsPaused||!store.data.preferences.autoStartObs||obsExport.requested)return;
    try{obsExport.setEnabled(true,snapshot());}catch{obsExport.info.error='OBS連携を自動で開始できません。保存先を確認して再開してください。';}
  }
  function snapshot(liveOnly=false,forceLive=false){
    const isDemo=mode==='demo'&&!liveOnly&&!forceLive, online=isDemo||(lastGame!==null&&now()-lastGame<5000);
    const g=isDemo?demoGame:(online?game:null),members=isDemo?demoMembers:discord.members;
    const displayPlayers=isDemo?demoGame.players:presentation.view();
    const preset=liveOnly?{...store.current,settings:{...store.current.settings,displaySource:'game'}}:store.current;
    const links=isDemo?demoGame.players.map((p,i)=>({gameKey:p.key,discordId:'demo-user-'+i,label:'',visible:true,order:i})):preset.links;
    const gameOnly=preset.settings.displaySource==='game';
    const rows=gameOnly?displayPlayers.map((player,order)=>({gameKey:player.key,label:player.name,visible:true,order,player,member:null})):links.map(l=>{const player=displayPlayers.find(p=>p.key===l.gameKey),member=members.find(m=>m.id===l.discordId);return {...l,visible:!!player&&(isDemo||/^[0-9]{15,22}$/.test(l.discordId)),player:player??null,member:member??null};});
    return {instanceId,stateVersion:++stateVersion,mode:isDemo?'demo':'live',reader,streamkitProfiles:store.data.streamkitProfiles,activeStreamkit:store.data.activeStreamkit,preferences:store.data.preferences,obs:obsExport.view(),game:{online,lifeTracking:g?.lifeTracking===true,scene:g?.scene??'',version:g?.version??'',modVersion:g?.modVersion??'',players:g?.players??[],displayPlayers},discord:{status:isDemo?'デモ表示中':discord.status,channel:isDemo?'表示確認用':discord.channel?.name??'',members,auth:discord.info()},preset,displayPreset:store.display,displayPresets:store.data.displayPresets.map(p=>({id:p.id,name:p.name})),rows,overlayUrl:`http://127.0.0.1:${port}/overlay`,unmapped:gameOnly?0:g?.players.filter(p=>!links.some(l=>l.gameKey===p.key&&/^[0-9]{15,22}$/.test(l.discordId))).length??0};
  }
  function send(streams,payload){for(const s of streams){if(s.writableLength>512*1024){streams.delete(s);s.destroy();}else s.write(payload);}}
  function broadcast(){const state=snapshot();if(mode==='live')obsExport.update(state);const payload='data: '+JSON.stringify(state)+'\n\n';send(streams,payload);if(liveStreams.size)send(liveStreams,'data: '+JSON.stringify(snapshot(true))+'\n\n');}
  discord.on('change',broadcast);
  function stopDemo(){clearInterval(demoTimer);demoTimer=null;demoMembers=[];mode='live';}
  function startDemo(){stopDemo();mode='demo';demoMembers=demoGame.players.map((p,i)=>({id:'demo-user-'+i,name:['Shiro','Kuro','Momo','Sora','Ao','Murasaki','Kiiro','Midori','Aka','Lime','Rose'][i],avatar:null,speaking:false}));demoTimer=setInterval(()=>{demoMembers.forEach((m,i)=>m.speaking=i===Math.floor(Date.now()/1100)%11);broadcast();},400);}
  const timer=setInterval(broadcast,2000);timer.unref();
  function equal(a,b){return typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
  async function body(req,maxBytes=128*1024){const chunks=[];let bytes=0;for await(const c of req){bytes+=c.length;if(bytes>maxBytes)throw Error('送信データが大きすぎます。');chunks.push(c);}let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,bytes));}catch{throw Error('送信データの文字コードが不正です。');}return JSON.parse(text||'{}');}
  function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
  const server=http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:16384},async(req,res)=>{
    try{
      if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)){json(res,{error:'接続先が不正です。'},403);return;}
      const url=new URL(req.url,`http://127.0.0.1:${port}`),route=url.pathname;
      res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
      // Browser OAuth redirects may originate at Discord; other cross-site
      // requests must not access local participant data or the management UI.
      if(!['/oauth/callback','/oauth/complete'].includes(route)&&(
        (req.headers.origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(req.headers.origin))||
        req.headers['sec-fetch-site']==='cross-site')){json(res,{error:'接続元が不正です。'},403);return;}
      if(req.method==='POST'){
        if(!equal(req.headers['x-app-token'],csrf)){json(res,{error:'管理画面を再読み込みしてください。'},403);return;}
        if(req.headers.origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(req.headers.origin)){json(res,{error:'接続元が不正です。'},403);return;}
        const b=await body(req,route==='/api/settings/import-preview'||route==='/api/settings/import'?1024*1024:128*1024);
        switch(route){
          case '/api/settings/import-preview':json(res,store.previewSettingsFile(b.value));return;
          case '/api/settings/import':await store.importSettings(b.value,b.baseFingerprint,{afterWrite:()=>{stopDemo();obsPaused=true;obsExport.setEnabled(false,snapshot());}});break;
          case '/api/preview':{
            const current=snapshot(),settings=cleanSettings(b.settings),players=current.game.displayPlayers;
            const links=mode==='demo'?players.map((p,i)=>({gameKey:p.key,discordId:String(800000000000000000n+BigInt(i)),label:p.name,visible:true})):cleanLinks(b.links??[]);
            const previewState={preset:{settings,links},game:{displayPlayers:players}};
            const style=createObsStyle(previewState,{spriteEncoder});
            const rows=links.filter(l=>/^[0-9]{15,22}$/.test(l.discordId)&&players.some(p=>p.key===l.gameKey)).map(l=>({...l,player:players.find(p=>p.key===l.gameKey)??null}));
            json(res,{...style,rows});return;
          }
          case '/api/streamkit/save':{const savedId=await store.saveStreamkit(b);syncObs();broadcast();json(res,{...snapshot(),streamkitSavedId:savedId});return;}
          case '/api/streamkit/select':await store.selectStreamkit(b.id);break;
          case '/api/streamkit/delete':await store.removeStreamkit(b.id,b.revision);break;
          case '/api/presets/rename':await store.rename(b.id,b.name,b.kind);break;
          case '/api/presets/delete':await store.remove(b.id,b.kind);break;
          case '/api/presets/import-preview':json(res,store.cleanImport(b.value));return;
          case '/api/presets/import':await store.importPreset(b.value);break;
          case '/api/preferences':await store.preferences(b);obsPaused=false;if(!b.autoStartObs)obsExport.setEnabled(false,snapshot());syncObs();break;
          case '/api/save':await store.save(b,{settingsOnly:mode==='demo'});break;
          case '/api/obs/export':if(mode==='demo'&&b.enabled)throw Error('デモを終了してからOBS連携を開始してください。');obsExport.setEnabled(b.enabled,snapshot());obsPaused=!b.enabled;break;
          case '/api/display-presets/create':await store.create(b.name,b.displayPresetId,'display',b);break;
          case '/api/display-presets/select':await store.select(b.id,'display');break;
          case '/api/demo':b.enabled?startDemo():stopDemo();break;
          case '/api/discord/connect':
            if(!rpcEnabled)throw Error('この検証版ではRPC連携を使用しません。公式Streamkitを使用してください。');
            if(connecting)throw Error('接続処理中です。Discordの認証画面を確認してください。');
            stopDemo();connecting=true;
            try{await discord.connect(b);}finally{connecting=false;}break;
          case '/api/discord/reconnect':if(!rpcEnabled)throw Error('この検証版ではRPC連携を使用しません。');stopDemo();await discord.reconnect();break;
          case '/api/discord/disconnect':discord.disconnect();break;
          case '/api/discord/forget':await discord.forget();break;
          case '/api/data/clear':stopDemo();await discord.forget();await store.reset();obsPaused=false;await clearLegacyData();break;
          default:json(res,{error:'見つかりません。'},404);return;
        }
        if(['/api/streamkit/select','/api/streamkit/delete','/api/save','/api/display-presets/create','/api/display-presets/select','/api/presets/delete','/api/presets/import','/api/demo','/api/data/clear'].includes(route))syncObs();
        broadcast();json(res,snapshot());return;
      }
      if(req.method!=='GET'){json(res,{error:'利用できない操作です。'},405);return;}
      if(route==='/oauth/callback'){
        const result=oauth.callback(url);
        if(result.status===303){res.writeHead(303,{'Location':'/oauth/complete','Cache-Control':'no-store'});res.end();}
        else{res.writeHead(result.status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('認証の応答を受け付けられません。アプリから連携をやり直してください。');}return;
      }
      if(route==='/oauth/complete'){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'"});
        res.end('<!doctype html><html lang="ja"><meta charset="utf-8"><title>Streamer crew link</title><h1>認証の応答を受け取りました</h1><p>Streamer crew linkに戻って接続結果を確認してください。このタブは閉じられます。</p></html>');return;
      }
      if(route==='/api/bootstrap'){json(res,{token:csrf,...snapshot()});return;}
      if(route==='/api/presets/export'){json(res,store.exportPreset(url.searchParams.get('kind'),url.searchParams.get('id')));return;}
      if(route==='/api/settings/export'){json(res,store.exportSettings());return;}
      if(route==='/api/state'){json(res,snapshot());return;}
      if(route==='/api/obs/layer-events'){
        if(layerStreams.size>=8){json(res,{error:'接続数が多すぎます。'},429);return;}
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});layerStreams.add(res);let last='';
        const sendLayer=()=>{const value=obsExport.layerView();if(!value||value.revision===last)return;last=value.revision;if(res.writableLength>512*1024){res.destroy();return;}res.write('data: '+JSON.stringify(value)+'\n\n');};sendLayer();const timer=setInterval(sendLayer,200);timer.unref();res.on('close',()=>{clearInterval(timer);layerStreams.delete(res);});return;
      }
      if(route==='/api/events'||route==='/api/live-events'){
        const target=route==='/api/live-events'?liveStreams:streams;
        if(streams.size+liveStreams.size>=32){json(res,{error:'接続数が多すぎます。不要な表示画面を閉じてください。'},429);return;}
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write('data: '+JSON.stringify(snapshot(route==='/api/live-events'))+'\n\n');target.add(res);res.on('close',()=>target.delete(res));return;
      }
      if(route.startsWith('/legal/')){
        const root=licenseDirectory,rd=readerLicenseDirectory;
        const files={'/legal/application':[root,'LICENSE-APPLICATION.txt'],'/legal/notices':[root,'THIRD-PARTY-NOTICES.md'],'/legal/electron':[root,'LICENSE'],'/legal/chromium':[root,'LICENSES.chromium.html'],'/legal/reader':[rd,'THIRD-PARTY-NOTICES-reader.md'],'/legal/dotnet':[rd,'LICENSE-dotnet.txt'],'/legal/dotnet-third-party':[rd,'THIRD-PARTY-NOTICES-dotnet.txt'],'/legal/capture':[rd,'LICENSE-AmongUsCapture.txt'],'/legal/assets':[root,'ASSET-NOTICES.md'],'/legal/players':[root,'LICENSE-AmongUsCapture-Players.txt'],'/legal/ffmpeg-source':[root,'third-party-sources','FFmpeg-Electron-45.2.3-sources.zip']};
        if(!files[route]){json(res,{error:'見つかりません。'},404);return;}
        const file=path.join(...files[route]);let size;try{size=(await stat(file)).size;}catch{json(res,{error:'ライセンス文書は配布フォルダーで確認してください。'},404);return;}
        const zip=route==='/legal/ffmpeg-source';res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
        res.writeHead(200,{'Content-Type':zip?'application/zip':route==='/legal/chromium'?'text/html; charset=utf-8':'text/plain; charset=utf-8','Content-Length':size,...(zip?{'Content-Disposition':'attachment; filename="FFmpeg-Electron-45.2.3-sources.zip"'}:{})});
        const stream=createReadStream(file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return;
      }
      if(/^\/icons\/au(?:red|blue|green|pink|orange|yellow|black|white|purple|brown|cyan|lime|maroon|rose|banana|gray|tan|coral)(?:dead)?\.png$/.test(route)){
        res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=3600'});res.end(await readFile(path.join(here,'public',route.slice(1))));return;
      }
      const routes={'/':'index.html','/overlay':'overlay.html','/app.js':'app.js','/appearance.js':'appearance.js','/preset-manager.js':'preset-manager.js','/settings-transfer.js':'settings-transfer.js','/settings-crypto.js':'settings-crypto.js','/streamkit.js':'streamkit.js','/updates-ui.js':'updates-ui.js','/render.js':'render.js','/streamkit-layer':'streamkit-layer.html','/streamkit-layer.js':'streamkit-layer.js','/streamkit-layer.css':'streamkit-layer.css','/icons.js':'icons.js','/style.css':'style.css','/licenses':'licenses.html'};
      if(!routes[route]){json(res,{error:'見つかりません。'},404);return;}
      const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.discordapp.com; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
      res.writeHead(200,{'Content-Type':types[path.extname(routes[route])]+'; charset=utf-8','Cache-Control':'no-cache'});res.end(await readFile(path.join(here,'public',routes[route])));
    }catch(e){json(res,{error:e.message||'処理に失敗しました。',...(['MEMBER_CONFLICT','SETTINGS_IMPORT_CONFLICT'].includes(e.code)?{code:e.code}:{})},['MEMBER_CONFLICT','SETTINGS_IMPORT_CONFLICT'].includes(e.code)?409:400);}
  });
  function shutdown(){obsExport.close();clearInterval(timer);stopDemo();discord.shutdown();for(const s of [...streams,...liveStreams,...layerStreams])s.end();streams.clear();liveStreams.clear();layerStreams.clear();server.close();}
  server.on('close',()=>{obsExport.close();clearInterval(timer);stopDemo();discord.shutdown();for(const s of [...streams,...liveStreams,...layerStreams])s.end();streams.clear();liveStreams.clear();layerStreams.clear();});
  syncObs();
  return {server,store,snapshot,shutdown,obsExport,startDiscord:()=>!rpcEnabled||store.current.settings.displaySource==='game'?Promise.resolve():discord.start(),ingestGame(body){game=cleanGame(body);lastGame=now();presentation.update(game);broadcast();},setReaderStatus(status,message){reader={status,message};presentation.status(status);if(status!=='connected'){game=null;lastGame=null;}broadcast();}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const port=37891;const {server}=await createApp({port});server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'すでに起動しているか、ポート37891が使用中です。':e.message);process.exitCode=1;});server.listen(port,'127.0.0.1',()=>console.log(`管理画面 http://127.0.0.1:${port}\nOBS用 http://127.0.0.1:${port}/overlay\n終了するには Ctrl+C`));}catch(e){console.error(e.message);process.exitCode=1;}
}
