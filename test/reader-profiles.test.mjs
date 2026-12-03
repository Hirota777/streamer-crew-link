import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const profiles=JSON.parse(fs.readFileSync(new URL('../reader/profiles.json',import.meta.url)));
test('reader profiles preserve the required pointer and player field schema',()=>{
 for(const [hash,p] of Object.entries(profiles)){
  assert.match(hash,/^[A-F0-9]{64}$/);assert.equal(typeof p.Description,'string');
  for(const key of ['AllPlayerPtrOffsets','AllPlayersOffsets','PlayerCountOffsets','StringOffsets','MeetingHudPtr','MeetingHudCachePtrOffsets','MeetingHudStateOffsets','GameStateOffsets','ExiledPlayerIdOffsets']){assert(p[key].length>0,hash+':'+key);for(const n of p[key])assert(Number.isSafeInteger(n)&&n>=0,hash+':'+key);}
  assert([4,8].includes(p.AddPlayerPtr));assert(Number.isInteger(p.PlayerIdOffset));
  for(const key of ['DisconnectedOffset','IsDeadOffset'])assert(Number.isInteger(p.PlayerInfoStructOffsets[key]));
 }
});
test('Steam build 26576233 uses its exact assembly hash and upstream x64 fields',()=>{
 const p=profiles['31042596E987D00A8A2F1E14A74EFF3F78ADC7852A0AB222D733340B833AA7F1'];assert(p);
 assert.equal(p.Description,'Steam build 26576233');assert.deepEqual(p.AllPlayerPtrOffsets,[50142304,184,0,32]);assert.deepEqual(p.GameStateOffsets,[50387624,184,0,172]);assert.deepEqual(p.MeetingHudPtr,[50356040,184,0]);assert.equal(p.PlayerIdOffset,56);assert.deepEqual(p.PlayerInfoStructOffsets,{OutfitsOffset:[88,24,48],DisconnectedOffset:100,IsDeadOffset:120});assert.equal(p.AddPlayerPtr,8);
});
