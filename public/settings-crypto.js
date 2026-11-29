const format='streamer-crew-link-settings-encrypted',iterations=600000,maxPlain=1024*1024;
const encoder=new TextEncoder(),aad=encoder.encode(format+':1');
const base64=bytes=>{let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);};
const bytes=(s,min,max)=>{if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error('暗号化ファイルの形式が不正です。');const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(b.length<min||b.length>max||base64(b)!==s)throw Error('暗号化ファイルの形式が不正です。');return b;};
export const isEncryptedSettings=v=>v?.format===format;
export function validateEncryptedSettings(v){
 if(!v||v.format!==format||v.version!==1||v.cipher!=='AES-256-GCM'||v.kdf!=='PBKDF2-SHA256'||v.iterations!==iterations||Object.keys(v).some(k=>!['format','version','cipher','kdf','iterations','salt','iv','data'].includes(k)))throw Error('暗号化ファイルの形式が不正です。');
 return {salt:bytes(v.salt,16,16),iv:bytes(v.iv,12,12),data:bytes(v.data,16,maxPlain+16)};
}
async function key(password,salt){if(typeof password!=='string'||!password.length||password.length>1024)throw Error('パスワードを入力してください。');const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export async function encryptSettings(value,password){
 if(typeof password!=='string'||password.length<10)throw Error('パスワードは10文字以上にしてください。');const plain=encoder.encode(JSON.stringify(value));if(plain.length>maxPlain)throw Error('設定ファイルが大きすぎます。');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},await key(password,salt),plain));return {format,version:1,cipher:'AES-256-GCM',kdf:'PBKDF2-SHA256',iterations,salt:base64(salt),iv:base64(iv),data:base64(data)};
}
export async function decryptSettings(value,password){const {salt,iv,data}=validateEncryptedSettings(value);let plain;try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},await key(password,salt),data);}catch{throw Error('パスワードが違うか、ファイルが破損しています。');}try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));}catch{throw Error('設定ファイルを読み込めません。');}}
