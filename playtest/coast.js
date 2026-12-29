// Coast road. Positions use the same X / forward / up frame as the Blender model.
const surface=document.querySelector('#scene'),gl=surface.getContext('webgl',{antialias:true,alpha:true});
if(!gl){document.querySelector('#note').textContent='WebGL inahitajika. Fungua kwa Chrome kwenye simu.';throw Error('WebGL unavailable')}
function shader(kind,src){
 const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh
}
const program=gl.createProgram();
gl.attachShader(program,shader(gl.VERTEX_SHADER,`
attribute vec3 pos,normal,albedo;
attribute float kind;
uniform vec3 eye,base;
uniform float yaw,tilt,zoom,aspect,angle,roll,pitch;
varying vec3 tint,N,world,local;
varying float tag;
void main(){
 vec3 p=pos;local=p;
 mat3 rot=mat3(cos(angle),-sin(angle),0.,sin(angle),cos(angle),0.,0.,0.,1.);
 if(kind<5.5 && !(abs(p.x)>.65 && abs(abs(p.y)-1.08)<.36 && p.z<.71))
  p.z+=p.x*roll+p.y*pitch;
 world=base+rot*p;
 vec3 v=world-eye;
 float x=cos(yaw)*v.x-sin(yaw)*v.y;
 float z=sin(yaw)*v.x+cos(yaw)*v.y;
 float y=cos(tilt)*v.z+sin(tilt)*z;
 z=cos(tilt)*z-sin(tilt)*v.z;
 gl_Position=vec4(x*zoom/aspect,y*zoom,z*1.0004-.22,z);
 tint=albedo;N=rot*normal;tag=kind;
}`));
gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
precision highp float;
varying vec3 tint,N,world,local;
varying float tag;
uniform vec3 eye,paint;
uniform float seconds,stop;
float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
 vec3 V=normalize(eye-world);
 vec3 n=normalize(N);
 vec3 L=normalize(vec3(-.6,.8,.4));
 vec3 col=tint;
 float d=length(eye-world);
 if(tag<6.5){
  if(dot(n,V)<0.)n=-n;
  vec3 R=reflect(-V,n);
  float spec=pow(max(0.,dot(R,L)),45.);
  float horizon=smoothstep(-.08,.16,R.z);
  vec3 refl=mix(vec3(.10,.10,.15),mix(vec3(1.,.80,.64),vec3(.22,.42,.67),clamp(R.z*1.4,0.,1.)),horizon);
  col=tag<.5?paint:tag<1.5?vec3(.035,.09,.13):tag<2.5?vec3(.48,.50,.55):vec3(.045,.056,.07);
  col*=.55+.55*max(0.,dot(n,L));
  col+=refl*(tag<.5?.29:tag<1.5?.48:tag<3.5?.13:.04)+spec*vec3(1.,.72,.42);
  if(tag<.5 && local.y < -1.62){
   float u=abs(local.x);
   if(local.z<.46 && local.z>.335 && u<.59){
    col=vec3(.055,.063,.071)+.04*step(.7,fract(local.z*55.));
    if(u<.145 && local.z>.36 && local.z<.44)col=vec3(.78,.8,.76);
   }
   if(u>.24 && u<.68 && local.z>.54 && local.z<.606){
    col=vec3(.08,.032,.037);
    if(local.z<.593 && local.z>.552 && fract(u*17.)>.08)col=vec3(1.,.065+stop*.36,.026);
   }
   if(u<.062 && local.z>.51 && local.z<.565)col=vec3(.85,.87,.83);
  }
  if(abs(tag-4.)<.4)col=vec3(1.,.02+stop*.22,.025);
  if(abs(tag-5.)<.4)col=vec3(1.,.93,.73);
 }else if(tag<7.5){
  float grain=hash(floor(world.xy*55.))-.5;
  float lateral=world.x-22.*sin(world.y/69.)-11.*cos(world.y/39.)-37.*sin(world.y/151.);
  float track=abs(abs(mod(lateral+2.4,4.8)-2.4)-.85);
  col-=.038*(1.-smoothstep(.08,.52,track));
  col+=grain*.072*(1.-smoothstep(8.,54.,d))+hash(floor(world.xy*3.))*.024;
  col*=1.-.15*smoothstep(6.2,7.45,abs(lateral));
  col+=vec3(.24,.145,.10)*pow(max(0.,dot(-V,normalize(vec3(-.6,.8,-.13)))),28.);
 }else if(tag<8.5){
  float wave=sin(world.y*3.1+sin(world.x*1.5+seconds)*.9+seconds+hash(floor(world.xy*4.))*2.);
  col+=.09*wave+vec3(.8,.57,.20)*smoothstep(.78,1.,wave)*pow(max(0.,dot(-V,normalize(vec3(-.6,.8,-.04)))),12.);
 }
 if(tag>8.5 && tint.g>tint.r*1.25 && tint.g<.46)col+=(hash(floor(world.xy*6.+world.z*4.))-.5)*.058;
 float fog=smoothstep(29.,265.,d);
 gl_FragColor=vec4(mix(col,vec3(1.,.78,.63),fog*.94),1.);
}`));
gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
const uniforms={};
for(const name of ['eye','base','yaw','tilt','zoom','aspect','angle','roll','pitch','paint','stop','seconds'])uniforms[name]=gl.getUniformLocation(program,name);
const val=(n,v)=>gl.uniform1f(uniforms[n],v),vec=(n,v)=>gl.uniform3fv(uniforms[n],v);
const attributes=['pos','normal','albedo','kind'].map(k=>gl.getAttribLocation(program,k));
function buffer(values){
 const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);return {b,count:values.length/10};
}
function render(model,at=[0,0,0],a=0,r=0,pitch=0){
 gl.bindBuffer(gl.ARRAY_BUFFER,model.b);
 attributes.forEach((l,i)=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,i===3?1:3,gl.FLOAT,false,40,i*12)});
 vec('base',at);val('angle',a);val('roll',r);val('pitch',pitch);gl.drawArrays(gl.TRIANGLES,0,model.count);
}
function importCar(){
 const bytes=Uint8Array.from(atob(document.getElementById('geometry').textContent.trim()),c=>c.charCodeAt(0)),v=new DataView(bytes.buffer),data=[];
 for(let i=0;i<bytes.length;i+=10)data.push(v.getInt16(i,true)/1e4,v.getInt16(i+2,true)/1e4,v.getInt16(i+4,true)/1e4,v.getInt8(i+6)/126,v.getInt8(i+7)/126,v.getInt8(i+8)/126,0,0,0,bytes[i+9]);
 return buffer(data)
}
const vehicle=importCar();
let scene=[],seed=740;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function tri(a,b,c,t,k=9){for(const p of [a,b,c])scene.push(...p,0,0,1,...t,k)}
function quad(a,b,c,d,t,k){tri(a,b,c,t,k);tri(a,c,d,t,k)}
function band(z,end,left,right,h1,h2,col,k=9){
 const x=centre(z),y=centre(end);
 quad([x+left,z,h1],[x+right,z,h2],[y+right,end,h2],[y+left,end,h1],col,k);
}
function pole(x,z,y,w,h,c){
 quad([x-w,z,y],[x+w,z,y],[x+w,z,y+h],[x-w,z,y+h],c)
}
function palm(x,z,h){
 let bend=random()*2-1;
 for(let i=0;i<9;i++){
  const a=i/9,b=(i+1)/9,m=x+bend*a*a,n=x+bend*b*b;
  quad([m-.19,z,h*a],[m+.19,z,h*a],[n+.13,z,h*b],[n-.13,z,h*b],[.22+i%2*.08,.15,.13]);
 }
 for(let j=0;j<14;j++){
  const phi=2.4*j,dx=Math.cos(phi),dz=Math.sin(phi),span=(.26+.23*random())*h,up=.3+random()*1.6;
  const point=(t,s)=>[x+bend+span*dx*t-dz*s,z+span*dz*t+dx*s,h+Math.sin(t*Math.PI)*up-t*t*(2-up)];
  for(let i=0;i<6;i++){
   let t=i/6,b=t+1/6,r=.46*Math.sin(t*3.14);
   for(let side of [-1,1])tri(point(t,0),point(b,0),point(t+.15,side*(r+.1)),[.039+.03*(j%3),.15+.07*(j%4),.135]);
  }
 }
}
const white=[.98,.92,.78],red=[.90,.2,.12],ink=[.06,.08,.105],sea=[.064,.42,.5];
const sectors=[];
for(let start=-60;start<1640;start+=50){
 scene=[];
 for(let z=start;z<start+50;z+=2){
  band(z,z+2,-7.5,7.5,0,0,[.205,.213,.25],7);
  for(let s of [-1,1]){
   band(z,z+2,s*7.5,s*12,-.015,-.09,[.71,.57,.40]);
   band(z,z+2,s*7.32,s*7.52,.012,.012,white);
   band(z,z+2,s*7.55,s*8.28,.015,.016,z%4?red:white);
   if(z%8===0)band(z,z+2,s*2.36,s*2.48,.014,.014,white);
   band(z,z+2,s*9.45,s*9.46,.4,.72,[.35,.39,.435]);
   band(z,z+2,s*9.3,s*9.46,.72,.72,white);
   if(z%4===0)pole(centre(z)+s*9.45,z,0,.07,.82,ink);
  }
  if(z%12===0)palm(centre(z)+12+random()*2,z,6+random()*6);
  if(z%54===0)palm(centre(z)-11,z,6+random()*3);
  if(z%24===0){
   const x=centre(z)+9.55;
   pole(x,z,.72,.065,2.28,ink);
   quad([x-.67,z,1.5],[x+.67,z,1.5],[x+.67,z,2.84],[x-.67,z,2.84],[1,.68,.15]);
   const t=slope(z+15)>slope(z)?1:-1;
   for(let j of [-1,1]){
    const y=2.17;
    quad([x+.48*t,z-.03,y],[x+.06*t,z-.03,y],[x-.39*t,z-.03,y+j*.55],[x+.02*t,z-.03,y+j*.55],ink);
   }
  }
  if(z%10===0){
   const x=centre(z)+14+random()*4,h=3+random()*10;
   tri([x-3,z-10,-1],[x+23,z,h],[x-3,z+14,-1],[.14,.29,.22]);
   tri([x+8,z-24,-2],[x+28,z,h+8],[x+24,z+25,-2],[.25,.36,.29]);
  }
  band(z,z+2,11,400,-.1,-.2,[.22,.35,.27]);
  band(z,z+2,-480,-11,-1.05,-1.05,sea,8);
 }
 sectors.push({start,mesh:buffer(scene)});
}
scene=[];
for(let i=0;i<24;i++){
 const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
 tri([0,0,.034],[Math.cos(a)*1.16,Math.sin(a)*2.3,.034],[Math.cos(b)*1.16,Math.sin(b)*2.3,.034],[.075,.07,.09])
}
const shadow=buffer(scene);
scene=[];
for(let j=0;j<30;j++)for(let i=0;i<5;i++){
 const x=-7.5+j*.5,z=finish+i*.5;
 quad([x,z,.04],[x+.5,z,.04],[x+.5,z+.5,.04],[x,z+.5,.04],(i+j)%2?white:ink)
}
for(const s of [-1,1])pole(s*8,finish,0,.24,6,ink);
quad([-8,finish,5],[8,finish,5],[8,finish,6],[-8,finish,6],[.12,.91,.72]);
const line=buffer(scene);
scene=[];
for(let i=-1;i<=1;i++){
 const x=i*4.8;
 for(const s of [-1,1])pole(x+s*2.26,0,0,.065,4.95,ink);
 quad([x-2.28,0,3.65],[x+2.28,0,3.65],[x+2.28,0,4.95],[x-2.28,0,4.95],ink);
 quad([x-2.28,-.05,3.61],[x+2.28,-.05,3.61],[x+2.28,-.05,3.73],[x-2.28,-.05,3.73],[[.19,.92,.9],[1,.73,.17],[1,.27,.55]][i+1]);
 for(let k=0;k<3;k++)pole(x+(k-1)*.38,-.08,3.98,.125,k<=i+1?.68:0,white);
}
const arch=buffer(scene);
// Ring of paired skid strips. Only upload after a new segment forms.
const marks=buffer([]),trail=new Float32Array(96*12*10);
let markCursor=0,lastAxle=null,marksDirty=false;
function resetTyres(){
 marks.count=markCursor=0;lastAxle=null;marksDirty=false;
}
function traceTyres(p){
 if(p.off||Math.abs(p.slip)<.075){lastAxle=null;return}
 if(lastAxle&&p.travel-lastAxle.travel<.35)return;
 const yaw=p.yaw+p.slip,c=Math.cos(yaw),s=Math.sin(yaw);
 const axle={travel:p.travel,x:centre(p.z)+p.x-1.08*s,z:p.z-1.08*c,c,s};
 if(lastAxle){
  let offset=markCursor*120;
  function point(a,x){
   trail.set([a.x+x*a.c,a.z-x*a.s,.028,0,0,1,.115,.118,.14,9],offset);
   offset+=10;
  }
  for(const x of [-.83,.83]){
   const l=x-.095,r=x+.095;
   point(lastAxle,l);point(lastAxle,r);point(axle,r);
   point(lastAxle,l);point(axle,r);point(axle,l);
  }
  markCursor=(markCursor+1)%96;
  marks.count=Math.min(96*12,marks.count+12);marksDirty=true;
 }
 lastAxle=axle;
}
const paints=[[.01,.65,.57],[.9,.12,.055],[.25,.23,.85],[.98,.62,.06]];
let look=0,lastCameraTime=-1,wide=false;
function draw(cars,time,braking){
 const p=cars[0],x=centre(p.z)+p.x;
 const lead=Math.atan(slope(p.z+.45*p.speed))*.48+p.yaw*.52;
 const elapsed=time-lastCameraTime;
 look=lastCameraTime<0||elapsed<0?lead:look+(lead-look)*(1-Math.exp(-9*elapsed));
 lastCameraTime=time;
 const yaw=look;
 const height=2.24+p.speed*.013+(wide?1.45:0),range=6.3+p.speed*.025+(wide?2.1:0);
 const eye=[x-Math.sin(yaw)*range,p.z-Math.cos(yaw)*range,height];
 gl.viewport(0,0,surface.width,surface.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 vec('eye',eye);val('yaw',yaw);val('tilt',wide?.195:.112);val('aspect',surface.width/surface.height);
 val('zoom',1.70-.004*p.speed-(p.boost>0?.12:0));val('seconds',time);
 for(const s of sectors)if(s.start>p.z-90&&s.start<p.z+320)render(s.mesh);
 if(marksDirty){
  gl.bindBuffer(gl.ARRAY_BUFFER,marks.b);
  gl.bufferData(gl.ARRAY_BUFFER,trail,gl.DYNAMIC_DRAW);marksDirty=false;
 }
 if(marks.count)render(marks);
 for(const z of gates)if(z>p.z-3&&z<p.z+220)render(arch,[centre(z),z,0]);
 if(p.z>finish-290)render(line,[centre(finish),0,0]);
 for(const q of cars){
  if(q.z<p.z-7||q.z>p.z+150||q.done&&q!==p)continue;
  let at=[centre(q.z)+q.x,q.z,.02];
  vec('paint',paints[q.index]);val('stop',q===p?braking:0);
  render(shadow,at,q.yaw+q.slip);render(vehicle,at,q.yaw+q.slip,.036*q.roll,q.pitch)
 }
 document.querySelector('#haze').style.backgroundPosition=(50-yaw*40)+'% center';
}
