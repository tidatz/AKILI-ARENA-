import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {buildGates,newCar,acceptControls,stepArcade,ARCADE_DISTANCE} from '../arcade-drive.mjs';
import {createArena} from '../server.mjs';

test('Arcade authoritative controls: no forged score, no duplicate/stale sequence; expiry stops throttle',()=>{
 const gates=buildGates(n=>0),car=newCar(0,1);
 assert.equal(acceptControls(car,{sequence:1,throttle:1,brake:0,steering:0,boost:false,progress:840,focus:100},0),true);
 assert.equal(car.progress,0);assert.equal(car.focus,0);
 assert.equal(acceptControls(car,{sequence:1,throttle:1,brake:0,steering:0,boost:false},1),false);
 assert.equal(acceptControls(car,{sequence:2,throttle:2,brake:0,steering:0,boost:false},1),false);
 for(let n=1;n<=15;n++)stepArcade([car],gates,0,n*50,n*50);
 const speed=car.speed;assert.ok(speed>0);
 for(let n=16;n<=80;n++)stepArcade([car],gates,0,n*50,n*50);
 assert.ok(car.speed<speed);assert.ok(car.progress<ARCADE_DISTANCE);assert.equal(car.correct,0);
});
test('Eight arcaderacers start at same distance inside road without overlap',()=>{
 const cars=Array.from({length:8},(_,i)=>newCar(i,8));
 assert.ok(cars.every(c=>c.progress===0&&Math.abs(c.offset)<=6.55));
 assert.ok(cars.every((c,i)=>i===0||c.offset-cars[i-1].offset>=1.55));
});
test('V2 separate lobby, server controls, gated legacy rules and deterministic completion',async()=>{
 const app=createArena({dbPath:':memory:',fast:true,payments:{enabled:false},arcadeEnabled:true});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const client=async i=>{
  let cookie;
  async function call(path,data){const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie;return {status:r.status,data:await r.json()}}
  const created=await call('auth',{name:'Racer '+i});assert.equal(created.status,201);return {call,id:created.data.user.id};
 };
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 async function wait(p,condition){for(let i=0;i<150;i++){const d=(await p.call('state')).data;if(condition(d))return d;await sleep(25)}throw new Error('Timeout')}
 try{
  const ps=await Promise.all(Array.from({length:5},(_,i)=>client(i)));
  await ps[4].call('join',{mode:'racing'});
  assert.equal((await ps[0].call('join',{mode:'boxing',ruleset:'arcade-v2'})).status,400);
  for(const p of ps.slice(0,4))assert.equal((await p.call('join',{mode:'racing',ruleset:'arcade-v2',track:1})).status,200);
  const s=await wait(ps[0],d=>d.room?.status==='active');
  assert.equal(s.room.ruleset,'arcade-v2');assert.equal(s.room.distance,840);assert.equal(s.room.track,1);assert.equal(s.room.gates.length,9);
  assert.equal((await ps[4].call('state')).data.room.status,'waiting');
  const roomId=s.room.id;
  assert.equal((await ps[0].call('input',{action:'gate',roomId,requestId:randomUUID(),value:0})).data.accepted,false);
  assert.equal((await ps[0].call('input',{action:'drive',roomId,requestId:randomUUID(),sequence:0,steering:0,throttle:1,brake:0,boost:false,progress:99999})).data.accepted,true);
  await sleep(10);
  assert.equal((await ps[0].call('input',{action:'drive',roomId,requestId:randomUUID(),sequence:0,steering:0,throttle:1,brake:0,boost:false})).data.accepted,false);
  const live=(await ps[0].call('state')).data;
  assert.ok(live.room.players[0].progress<840);assert.equal(live.room.players[0].car.sequence,0);
  const final=await wait(ps[0],d=>d.room?.status==='done');
  assert.equal(final.room.results.length,4);
  for(const p of ps.slice(1,4)){const result=final.room.results.find(x=>x.id===p.id);assert.equal(result.eligible,false);assert.equal(result.reward,0)}
  assert.equal((await ps[4].call('state')).data.user.coins,100);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});

test('Arcade rollout disabled by default, rejects join before rooms or coins change',async()=>{
 const app=createArena({dbPath:':memory:',fast:true,payments:{enabled:false},arcadeEnabled:false});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 try{
  const health=await (await fetch(base+'/api/health')).json();assert.equal(health.features.arcadeRacing,false);
  const r=await fetch(base+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"name":"Disabled Racer"}'});
  const cookie=r.headers.get('set-cookie').split(';')[0];
  const join=await fetch(base+'/api/join',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:'{"mode":"racing","ruleset":"arcade-v2","track":0}'});
  assert.equal(join.status,503);
  const state=await(await fetch(base+'/api/state',{headers:{cookie}})).json();
  assert.equal(state.room,null);assert.equal(state.user.coins,100);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});
