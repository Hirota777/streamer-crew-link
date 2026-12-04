import {spawn,execFile} from 'node:child_process';import {promisify} from 'node:util';import {once} from 'node:events';import assert from 'node:assert/strict';import path from 'node:path';
const [dotnet,probe,assembly]=process.argv.slice(2);if(!assembly)throw Error('Pass dotnet.exe, probe and fixture DLL paths');
const cases=[...([1,16,32,64,256].map(n=>({name:'accept '+n+' available palette slots',size:n,valid:true}))),{name:'reject empty arrays',size:0},{name:'reject oversized arrays',size:257},{name:'reject mismatched shadow array',size:32,shadow:31},{name:'reject mismatched visor array',size:32,visor:31},{name:'reject non-finite colour channel',size:32,badColour:true}];
for(const test of cases){
 const env={...process.env,SCL_TEST_PALETTE_SIZE:String(test.size),...(test.shadow!==undefined?{SCL_TEST_PALETTE_SHADOW:String(test.shadow)}:{}),...(test.visor!==undefined?{SCL_TEST_PALETTE_VISOR:String(test.visor)}:{}),...(test.badColour?{SCL_TEST_INVALID_COLOUR:'1'}:{})};
 const fixture=spawn(path.resolve(dotnet),[path.resolve(assembly)],{env,windowsHide:true,stdio:['pipe','pipe','pipe']});
 try{
  const [ready]=await once(fixture.stdout,'data',{signal:AbortSignal.timeout(15000)});const pid=Number(ready.toString().trim());assert(pid>0);
  let result;try{const {stdout}=await promisify(execFile)(path.resolve(dotnet),[path.resolve(probe),'--colour-probe',String(pid)],{windowsHide:true,timeout:20000});result=JSON.parse(stdout);}catch(error){if(test.valid)throw error;result=JSON.parse(error.stdout);}
  if(test.valid){assert.equal(result.count,test.size);assert.equal(result.first.Body,'#336699');}else assert.match(result.error,/palette layout|color channel/);
  console.log('PASS: '+test.name);
 }finally{fixture.stdin.end('\n');await once(fixture,'exit');}
}
console.log('Nebula palette: '+cases.length+' external read checks passed; version 99 fixture uses unchanged metadata format');
