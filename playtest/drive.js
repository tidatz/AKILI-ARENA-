// Local practice. SI units, fixed 120 Hz integration. Never writes to the live economy.
const finish=1300, roadWidth=15, step=1/120;
const centre=z=>22*Math.sin(z/69)+11*Math.cos(z/39)+37*Math.sin(z/151);
const slope=z=>22/69*Math.cos(z/69)-11/39*Math.sin(z/39)+37/151*Math.cos(z/151);
const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
const gates=[170,350,530,720,895,1080,1230];
function newCar(i){
 return {x:[-2.3,2.3,-2.3,2.3][i],z:[0,5,10,15][i],speed:0,yaw:Math.atan(slope(0)),steer:0,energy:0,boost:0,gate:0,hits:0,off:false,done:0,index:i,roll:0,slip:0,pitch:0,travel:0,slideMetres:0};
}
function drive(p,input,dt,time,targets){
 if(p.done)return;
 const brake=limit(input.brake,0,1),gas=brake?0:limit(input.gas,0,1);
 if(input.turbo&&p.energy>=2&&p.boost<=0){p.energy-=2;p.boost=2.4}
 p.boost=Math.max(0,p.boost-dt);
 p.steer+=(limit(input.steer,-1,1)-p.steer)*(1-Math.exp(-12*dt));
 p.off=Math.abs(p.x)>6.7;
 const resistance=.46+.0036*p.speed*p.speed+(p.off?6:0);
 const thrust=gas*(8.8-0.091*p.speed+(p.boost>0?6.4:0));
 const oldSpeed=p.speed;
 p.speed=limit(p.speed+dt*(thrust-resistance-15*brake),0,52);
 const grip=p.off?5:11;
 const turn=limit(p.speed*Math.tan(.36*p.steer/(1+.045*p.speed))/2.48,-grip/Math.max(1,p.speed),grip/Math.max(1,p.speed));
 // Short brake taps under lateral load break rear traction. Steering back
 // across the direction of slip restores grip sooner than simply coasting.
 const lateral=turn*p.speed/grip;
 const breakaway=!p.index&&!p.off&&brake>.8&&Math.abs(p.steer)>.38&&p.speed>13;
 const targetSlip=breakaway?.29*lateral*limit((p.speed-13)/9,0,1):0;
 const recovery=p.slip*p.steer<-.02||p.off||p.speed<8?12:4;
 p.slip+=(targetSlip-p.slip)*(1-Math.exp(-(breakaway?10:recovery)*dt));
 p.roll+=(lateral-p.roll)*(1-Math.exp(-9*dt));
 p.pitch+=(limit((p.speed-oldSpeed)/dt,-16,10)*.0016-p.pitch)*(1-Math.exp(-8*dt));
 p.travel+=p.speed*dt;
 if(Math.abs(p.slip)>.075)p.slideMetres+=p.speed*dt;
 const heading=Math.atan(slope(p.z));
 p.yaw=limit(heading+limit(p.yaw+(turn+.52*p.slip)*dt-heading,-1.18,1.18),-1.36,1.36);
 const vx=Math.sin(p.yaw)*p.speed,vz=Math.cos(p.yaw)*p.speed;
 const prior=p.z;
 p.z+=vz*dt;
 p.x+=vx*dt-(centre(p.z)-centre(prior));
 if(Math.abs(p.x)>8.45){p.x=Math.sign(p.x)*8.4;p.yaw=Math.atan(slope(p.z))-.14*Math.sign(p.x);p.slip=0;p.speed*=.68}
 if(p.z>=gates[p.gate]){
  const ok=Math.abs(p.x-4.8*targets[p.gate])<2.36;
  if(ok){p.energy=Math.min(4,p.energy+1);p.hits++}
  p.gate++;p.last=ok?1:-1;p.stamp=time;
 }
 if(p.z>=finish){p.done=time;p.z=finish}
}
function opponent(p,targets,time){
 const lead=12+p.speed*.65,z=p.z+lead;
 const lane=gates[p.gate]-p.z<75?targets[p.gate]*4.8:([-3,0,3][p.index-1]);
 const want=Math.atan((centre(z)+lane-centre(p.z)-p.x)/lead);
 const steer=limit((want-p.yaw)*4.4,-1,1);
 const target=20+p.index*2.4-Math.abs(steer)*3;
 return {gas:time>p.index*.24&&p.speed<target?1:0,brake:p.speed>target+2?.4:0,steer,turbo:p.energy>=2};
}
function contacts(cars){
 for(let i=0;i<cars.length;i++)for(let j=0;j<i;j++){
  const a=cars[i],b=cars[j];
  if(a.done||b.done||Math.abs(a.z-b.z)>3.6)continue;
  const dx=centre(a.z)+a.x-centre(b.z)-b.x;
  if(Math.abs(dx)>1.91)continue;
  const d=(1.92-Math.abs(dx))*.5*Math.sign(dx||1);
  a.x+=d;b.x-=d;
  const back=a.z>b.z?b:a,front=back===a?b:a;
  if(back.speed>front.speed)back.speed=front.speed*.93;
 }
}
if(typeof module!=='undefined')module.exports={drive,opponent,newCar,contacts,step,gates,finish};

// Small finger movements near centre are less sensitive, full lock stays available.
function wheelCurve(raw){
 const t=limit((Math.abs(raw)-.045)/.955,0,1);
 return Math.sign(raw)*t*(.46+.54*t);
}
function corner(z,speed){
 const end=Math.min(finish,z+limit(speed*2.3,32,90));
 let peak=0,at=z;
 for(let s=z;s<end;s+=3){
  const k=(Math.atan(slope(s+2))-Math.atan(slope(s-2)))/(4*Math.hypot(1,slope(s)));
  if(Math.abs(k)>Math.abs(peak)){peak=k;at=s}
 }
 if(Math.abs(peak)<.005)return null;
 const safe=Math.sqrt(8.6/Math.abs(peak));
 return {direction:peak>0?'↱':'↰',slow:speed>safe+1 && (speed*speed-safe*safe)/24+speed*.65>=at-z};
}
if(typeof module!=='undefined')Object.assign(module.exports,{corner,wheelCurve});
