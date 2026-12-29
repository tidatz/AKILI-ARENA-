// Exercise the actual page logic with a simulated clock and no hardware renderer.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/Pwani.html','utf8');
let saved=null;
function session(blocked=false){
 const gl=new Proxy({getProgramParameter:()=>true,getShaderParameter:()=>true},{get:(o,k)=>o[k]||(()=>1)});
 const els={};let next;
 const el=id=>els[id]??={addEventListener(){},style:{},dataset:{},setAttribute(){},classList:{add(){},remove(){},toggle(){}},offsetWidth:132,getContext:()=>gl,setPointerCapture(){},hasPointerCapture:()=>false,textContent:id==='geometry'?code.split('octet-stream">')[1].split('</script>')[0]:''};
 const localStorage={getItem(){if(blocked)throw Error();return saved},setItem(k,v){if(blocked)throw Error();saved=v}};
 const ctx=vm.createContext({window:{},console,atob,localStorage,innerWidth:930,innerHeight:430,devicePixelRatio:1,performance:{now:()=>0},requestAnimationFrame:f=>next=f,document:{querySelector:s=>el(s.slice(1)),getElementById:el,querySelectorAll:()=>[]}});
 const read=t=>vm.runInContext(t,ctx);
 read(code.split('<script>')[1].split('</script>')[0]);
 el('start').onclick();next(100);
 assert.equal(read('time'),0);
 assert.equal(read('cars[3].z'),15);
 el('wheel').onpointerdown({pointerId:1,clientX:80});el('gas').onpointerdown({pointerId:2,clientX:800});
 el('camera').onclick();assert(read('wide'));
 el('gas').onpointermove({pointerId:2,clientX:690});
 assert.equal(read('input.brake'),1);
 el('gas').onpointermove({pointerId:2,clientX:790});
 assert.equal(read('input.brake'),0);
 el('wheel').onpointermove({pointerId:1,clientX:105});next(180);
 assert(read('input.steer')>0&&read('cars[0].speed')>0);
 el('pause').onclick();assert.equal(read('input.gas'),0);
 el('reset').onclick();
 assert.equal(read('cars[0].z'),0);
 const prior=read('best');
 let deltaSeen=false;
 for(let i=1;i<=2200;i++){
  read('Object.assign(input,opponent({...cars[0],index:2},targets,time+2))');
  next(i*50);
  if(el('split').innerHTML?.endsWith(' s')&&read('cars[0].gate')>0)deltaSeen=true;
  if(read("phase==='done'"))break;
 }
 assert.equal(read('phase'),'done');
 assert.equal(read('best.length'),8);
 assert.equal(deltaSeen,!!prior);
 console.log('Finish, timer, inputs and splits OK',read('best[7]'),!!prior);
}
session();session();session(true);
