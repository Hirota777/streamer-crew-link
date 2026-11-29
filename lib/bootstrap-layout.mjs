import fs from 'node:fs/promises';import path from 'node:path';
const equal=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
export async function bootstrapLayout(base,version,root=process.env.STREAMER_CREW_LINK_INSTALL_ROOT){
 if(!root)return null;root=path.resolve(root);const expected=path.join(root,'versions','app-'+version);if(!equal(path.resolve(base),expected))throw Error('起動用プログラムと本体の場所が一致しません。');
 for(const file of [root,expected,path.join(root,'bootstrap.json'),path.join(root,'Streamer crew link.exe')]){let current=file;while(current){const stat=await fs.lstat(current);if(stat.isSymbolicLink())throw Error('リンクされた更新先には対応していません。');const parent=path.dirname(current);if(parent===current)break;current=parent;}}
 if(!equal(await fs.realpath(root),root)||!equal(await fs.realpath(expected),expected))throw Error('更新先を安全に確認できません。');
 const layout=JSON.parse(await fs.readFile(path.join(root,'bootstrap.json'),'utf8'));if(layout.schema!==1||layout.product!=='streamer-crew-link'||layout.protocol!==1)throw Error('起動用ファイルの形式が不正です。');
 return {root,launcher:path.join(root,'Streamer crew link.exe')};
}
export async function markBootstrapHealthy(base,version){
 const file=process.env.STREAMER_CREW_LINK_HEALTH_FILE;if(!file)return;
 const layout=await bootstrapLayout(base,version);if(!layout||!equal(path.dirname(path.resolve(file)),layout.root)||!/^health-[a-f0-9]{32}$/.test(path.basename(file)))throw Error('起動確認の保存先が不正です。');
 await fs.writeFile(file,'ready',{flag:'wx'});
}
