import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';
import {colorIcon,statusBadgeSvg} from '../public/icons.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,24);
const slot=(g,i)=>({x:g.gutter+(i%g.columns)*(g.rowWidth+g.gap),y:g.gutter+Math.floor(i/g.columns)*(g.rowHeight+g.gap)});
export function createStableObsPlan(state,generate,{spriteEncoder=null}={}){
 const links=state.preset.links.filter(l=>/^[0-9]{15,22}$/.test(l.discordId));
 const registered=links.map(l=>({key:l.gameKey,color:'#808080',colorKnown:false,lifeState:'alive'}));
 const atlas=generate({...state,preset:{...state.preset,links,settings:{...state.preset.settings,gap:128}},game:{displayPlayers:registered}},{atlas:true});
 const live=generate({...state,preset:{...state.preset,links}},{atlas:true});const a=atlas.layout,g=live.layout,s=state.preset.settings;
 const axis=atlas.width<atlas.height?'x':'y',canvasWidth=atlas.width*(axis==='x'?2:1),canvasHeight=atlas.height*(axis==='y'?2:1);
 if(canvasWidth>8192||canvasHeight>8192)throw Error('表示が大きすぎます。サイズまたは間隔を小さくしてください。');
 const layoutRevision=hash([state.preset.streamkitUrl,s,links,atlas.css,canvasWidth,canvasHeight]);
 const tiles=links.map((l,i)=>({key:l.gameKey,x:slot(a,i).x-a.gutter,y:slot(a,i).y-a.gutter,width:a.rowWidth+2*a.gutter,height:a.rowHeight+2*a.gutter}));
 const players=new Map(state.game.displayPlayers.map(p=>[p.key,p])),placements=[],graphics=[];let skipped=0;
 for(const l of links){const p=players.get(l.gameKey);if(!p)continue;const xy=slot(g,placements.length);placements.push({key:l.gameKey,x:xy.x-a.gutter,y:xy.y-a.gutter});let image=null;
  if(s.showCharacter!==false&&p.colorKnown!==false){try{image=spriteEncoder?.(p)??(colorIcon(p)?'data:image/png;base64,'+readFileSync(fileURLToPath(new URL('../public/'+colorIcon(p),import.meta.url))).toString('base64'):null);}catch{skipped++;}}
  const badge=s.showStatus!==false?statusBadgeSvg(p.lifeState):null,badgeSize=s.size*(s.badgeSize??42)/100,badgeBottom=g.overlap&&g.showNames?s.size*.16:-s.size*.06;
  graphics.push({key:l.gameKey,...xy,width:g.rowWidth,height:g.rowHeight,color:s.colorBackground&&p.colorKnown!==false&&/^#[a-f0-9]{6}$/i.test(p.color)?p.color:'transparent',crew:image?{image,x:g.crewLeft,y:g.crewTop,width:g.crewWidth,height:g.crewHeight}:null,badge:badge?{image:'data:image/svg+xml,'+encodeURIComponent(badge),x:g.avatarLeft+s.size+s.size*.06-badgeSize,y:g.avatarTop+s.size-badgeBottom-badgeSize,width:badgeSize,height:badgeSize}:null});
 }
 const layerState={layoutRevision,width:canvasWidth,height:canvasHeight,planeWidth:atlas.width,planeHeight:atlas.height,axis,graphics};
 const revision=hash([layoutRevision,placements,graphics,live.width,live.height]);layerState.revision=revision;
 return {schema:2,url:state.preset.streamkitUrl,revision,layoutRevision,css:atlas.css,width:live.width,height:live.height,mapped:links.length,present:placements.length,skipped,atlas:{width:atlas.width,height:atlas.height,tiles},placements,layer:{url:'http://127.0.0.1:37891/streamkit-layer?layout='+layoutRevision,width:canvasWidth,height:canvasHeight,planeWidth:atlas.width,planeHeight:atlas.height,axis},layerState};
}
