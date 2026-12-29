// Server-authoritative versioned racing model. No client position, speed, clock or score accepted.
// Shares the offline 840m track/checkpoint geometry; effects and client prediction are presentation only.
import { randomInt } from 'node:crypto';
export const ARCADE_DISTANCE=840, GATE_COUNT=9;
export const lane=n=>(n-1)*4;
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const approach=(a,b,d)=>a<b?Math.min(a+d,b):Math.max(a-d,b);
export const slope=(z,track)=>track===0?.168*Math.cos(z*.012)+.184*Math.cos(z*.023):.216*Math.cos(z*.009)-.189*Math.cos(z*.027);
export function buildGates(random=randomInt){
 const symbols=['△','○','□','◇','✦'];
 return Array.from({length:GATE_COUNT},(_,n)=>{
  const pool=[...symbols];for(let i=0;i<3;i++){const j=i+random(pool.length-i);[pool[i],pool[j]]=[pool[j],pool[i]]}
  return {distance:75+n*84,target:random(3),choices:pool.slice(0,3)};
 });
}
export function newCar(index,count){
 // Equal longitudinal start for all, balanced offsets with safe spacing.
 return {offset:(index-(count-1)/2)*1.8,progress:0,speed:0,lateralSpeed:0,nitroSeconds:0,focus:0,correct:0,wrong:0,passed:0,finishMs:null,contactSeconds:0,offRoad:false,boosting:false,sequence:-1,controlAt:-Infinity,throttle:0,steering:0,brake:0,boostRequested:false,startDelay:0};
}
export function acceptControls(car,data,now){
 if(!Number.isSafeInteger(data.sequence)||data.sequence<=car.sequence||typeof data.boost!=='boolean'||![-1,0,1].includes(data.steering)||![0,1].includes(data.throttle)||![0,1].includes(data.brake))return false;
 car.sequence=data.sequence;car.controlAt=now;car.throttle=data.throttle;car.steering=data.steering;car.brake=data.brake;
 if(data.boost)car.boostRequested=true;
 return true;
}
export function stepArcade(cars,gates,track,elapsedMs,now,dt=.05){
 for(const c of cars){
  if(c.finishMs!==null||c.forfeit)continue;
  const fresh=now-c.controlAt<=750;
  const steering=fresh?c.steering:0, throttle=fresh?c.throttle:0,brake=fresh?c.brake:0;
  c.contactSeconds=Math.max(0,c.contactSeconds-dt);
  if(fresh&&c.boostRequested&&c.focus>=100&&c.nitroSeconds<=0){c.focus=0;c.nitroSeconds=2.4}
  c.boostRequested=false;c.boosting=c.nitroSeconds>0;c.nitroSeconds=Math.max(0,c.nitroSeconds-dt);
  c.offRoad=Math.abs(c.offset)>6.55;
  const limit=(34+(c.boosting?10:0))*(c.offRoad?.52:1);
  if(elapsedMs>=c.startDelay)c.speed=clamp(c.speed+(throttle*14-brake*28-2.6+(c.boosting?11:0))*dt,0,50);
  if(c.speed>limit)c.speed=approach(c.speed,limit,dt*(c.offRoad?19:9));
  const bend=(slope(c.progress+4,track)-slope(c.progress-4,track))/8;
  const target=steering*7.8*clamp(c.speed/9,0,1)+clamp(-bend*c.speed*c.speed*.20,-2.1,2.1);
  c.lateralSpeed=approach(c.lateralSpeed,target,dt*20);
  let offset=c.offset+c.lateralSpeed*dt;
  if(Math.abs(offset)>8.5){offset=clamp(offset,-8.5,8.5);c.lateralSpeed=0;c.speed=Math.max(0,c.speed-14*dt)}
  c.offset=offset;c.progress=Math.min(ARCADE_DISTANCE,c.progress+c.speed*dt);
  while(c.passed<gates.length&&c.progress>=gates[c.passed].distance){
   const g=gates[c.passed++];if(Math.abs(c.offset-lane(g.target))<=1.7){c.correct++;c.focus=Math.min(100,c.focus+34)}else{c.wrong++;c.speed*=.72}
  }
  if(c.progress>=ARCADE_DISTANCE){c.finishMs=elapsedMs;c.speed=0;c.boosting=false;c.nitroSeconds=0}
 }
 for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){
  const a=cars[i],b=cars[j];if(a.forfeit||b.forfeit||a.finishMs!==null||b.finishMs!==null||Math.abs(a.progress-b.progress)>3.25||Math.abs(a.offset-b.offset)>1.55)continue;
  // Do not collide cars that are still stationary on the shared starting line.
  if(a.progress<1&&b.progress<1)continue;
  const rear=a.progress<b.progress?a:b,front=rear===a?b:a;rear.speed=Math.min(rear.speed,Math.max(0,front.speed-2));
  const sign=a.offset<b.offset?-1:1;a.offset=clamp(a.offset+sign*.085,-8.5,8.5);b.offset=clamp(b.offset-sign*.085,-8.5,8.5);a.contactSeconds=b.contactSeconds=.20;
 }
}
export function carView(c){return {offset:c.offset,speed:c.speed,lateralSpeed:c.lateralSpeed,nitroSeconds:c.nitroSeconds,contactSeconds:c.contactSeconds,offRoad:c.offRoad,passed:c.passed,finishMs:c.finishMs??0,sequence:c.sequence}}
