const {newCar,drive,opponent,contacts,step,gates,finish}=require('./drive.js');
const assert=require('node:assert/strict');
const targets=[0,-1,1,0,1,0,-1];
let p=newCar(0),input={gas:0,brake:0,steer:0};
for(let i=0;i<600;i++)drive(p,input,step,i*step,targets);
assert.equal(p.z,0);
for(let i=0;i<120;i++)drive(p,{...input,gas:1},step,i*step,targets);
assert.ok(p.speed>6&&p.speed<10);
let yaw=p.yaw;
for(let i=0;i<50;i++)drive(p,{...input,steer:1},step,i*step,targets);
assert.ok(p.yaw>yaw);
for(let i=0;i<120;i++)drive(p,{...input,gas:1,brake:1},step,i*step,targets);
assert.equal(p.speed,0);
let cars=[0,1,2,3].map(newCar);
for(let i=0;i<120*140;i++){
 for(const c of cars)drive(c,c.index?opponent(c,targets,i*step):input,step,i*step,targets);
 contacts(cars);
}
assert.equal(cars[0].z,0);
for(const c of cars.slice(1)){assert.equal(c.z,finish);assert.ok(c.hits>=2)}
console.log(cars.map(c=>[c.z,c.done,c.hits]));
for (const steer of [-1,1]){
 const c=newCar(0);
 for(let i=1;i<=120*75;i++){
  const z=c.z;
  drive(c,{gas:1,brake:0,steer},step,i*step,targets);
  assert.ok(c.z>=z && Number.isFinite(c.x) && Math.abs(c.x)<=8.45);
 }
}
const t=newCar(0);
drive(t,{...input,turbo:true},step,step,targets);
assert.equal(t.boost,0);
t.energy=2;
drive(t,{...input,turbo:true},step,2*step,targets);
assert.equal(t.energy,0);
assert.ok(t.boost>2);
const {corner,wheelCurve}=require('./drive.js');
assert.equal(wheelCurve(.035),0);
assert.equal(wheelCurve(-1),-1);
assert.ok(wheelCurve(.5)>.25&&wheelCurve(.5)<.45);
assert.equal(corner(finish,45),null);
assert.ok(gates.some(z=>corner(z,46)?.slow));
assert.ok(gates.every(z=>!corner(z,10)?.slow));
for(const sign of [-1,1]){
 const c=newCar(0);c.speed=29;c.x=0;
 for(let i=0;i<26;i++)drive(c,{steer:sign,gas:0,brake:1},step,i*step,targets);
 assert.ok(sign*c.slip>.2&&c.slideMetres>3);
 const coast={...c};
 for(let i=0;i<55;i++){
  drive(c,{steer:-sign,gas:0,brake:0},step,i*step,targets);
  drive(coast,input,step,i*step,targets);
 }
 assert.ok(Math.abs(c.slip)<.012&&Math.abs(c.slip)<Math.abs(coast.slip)&&Math.abs(c.x)<6.7);
 const slow=newCar(0);slow.speed=12;
 for(let i=0;i<30;i++)drive(slow,{steer:sign,gas:0,brake:1},step,i*step,targets);
 assert.equal(slow.slideMetres,0);
}
