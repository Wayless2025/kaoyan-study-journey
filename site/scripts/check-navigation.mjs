import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { textureSlot } from '../src/space/texture-slot.js';
import {atlasPick,frontSurface} from '../src/space/selection.js';
import { createOrbitClock, orbitRate } from '../src/space/orbit-clock.js';
import { activity } from '../src/atlas-preview.js';
import { Flight, pose } from '../src/space/flight.js';
import { createHorizonCamera, positionAtlas } from '../src/space/compositions.js';
import { earthAt } from '../src/space/trail.js';
import { placePlanet } from '../src/space/planet-labels.js';
import { solarFraming } from '../src/space/solar-framing.js';
import { catalog, ephemerisAt, orbitalPath } from '../src/space/worlds.js';
import { orbitDay, physicalBodies, rotationAngles } from '../src/space/ephemeris.js';
import { interpolateObserved } from '../src/space/observed-orbits.js';
import { createOrbitalPass, nextSunrise, solarClearance } from '../src/space/orbital-pass.js';
import { alignSphere } from '../src/space/frames.js';

const { english }=physicalBodies;
const close=(n,x,eps=1e-6)=>assert.ok(Math.abs(n-x)<eps,`${n} ≠ ${x}`);
const day=orbitDay('2026-12-19');
const earth={
  entry:catalog.find(e=>e.id==='english'),
  position:earthAt(day),pole:new Vector3(),lightOrigin:new Vector3(),
  globe:{quaternion:new Quaternion()},
};
alignSphere(earth.globe.quaternion,rotationAngles('english',day),earth.pole);
for(const date of ['2026-05-13','2026-08-15','2026-12-01']){
  const d=orbitDay(date);
  const point=earthAt(d);
  const {x,y,z,semiMajorAU}=ephemerisAt('english',d);
  const k=english.displayAxis/semiMajorAU;
  close(point.x,x*k);close(point.y,y*k);close(point.z,z*k);
  assert.ok(point.distanceTo(earthAt(d+1))>.78 && point.distanceTo(earthAt(d+1))<.98);
}
const sun=earth.position.clone().normalize().negate();
for(const [w,h] of [[320,568],[390,844],[768,1024],[844,390],[1024,768],[1440,900],[2560,1080]]){
  const camera=new PerspectiveCamera(41,w/h,.065,700);
  const atlas=new Map();
  positionAtlas(atlas,new Map(catalog.map(entry=>[entry.id,{entry}])),w/h,41,h);
  for(const {position,scale} of atlas.values())assert.ok(scale>0 && position.length()>0);
  const horizon=createHorizonCamera();
  for(let i=0;i<17;i++){
    const frame=horizon(earth,w/h,{x:0,y:0},i*Math.PI/4,{yaw:0,tilt:0});
    const eye=frame.position.clone().sub(earth.position).divideScalar(earth.entry.radius);
    assert.ok(eye.dot(sun)<0);
    const tangent=eye.clone().cross(sun).length();
    assert.ok(tangent>1 && tangent<1.021);
    new Flight(camera,frame);
    const disc=sun.clone().multiplyScalar(100).add(frame.position).project(camera);
    assert.ok(Math.abs(disc.x)<.8 && Math.abs(disc.y)<.4);
  }
}

// The goal and the camera origin both move. The same phase should give the
// same result at 30, 60 and 120 Hz, including when the route is reversed.
function travel(hz){
  const cam=new PerspectiveCamera();
  const body={position:new Vector3(-6,2,-11)};
  const origin=body.position.clone(),end=new Vector3(43,0,8);
  const start=pose(0,0,44,0,0,0);
  const finish=()=>pose(body.position.x+14,body.position.y+6,body.position.z+7,...body.position.toArray(),-.13,.04);
  const flight=new Flight(cam,start);
  let arrivals=0;
  const active=()=>arrivals++;
  flight.start(finish,active,false,null,{body,duration:2});
  const frames=[];
  for(let i=1;i<=2*hz;i++){
    const dt=1/hz;
    body.position.lerpVectors(origin,end,flight.progressAfter(dt));
    const previous=cam.quaternion.clone();
    flight.update(dt,finish());
    assert.ok(cam.quaternion.angleTo(previous)<4/hz);
    assert.ok(cam.position.distanceTo(body.position)>14);
    if(i%(hz/2)===0)frames.push(cam.position.clone());
  }
  if(flight.flying)flight.update(1/hz,finish());
  assert.equal(arrivals,1);
  close(cam.position.distanceTo(finish().position),0);
  flight.start(()=>start,active,false,null,{body,finish:origin,duration:2});
  body.position.lerpVectors(end,origin,flight.progressAfter(.5));
  flight.update(.5,start);
  close(cam.position.distanceTo(frames[2]),0);
  flight.start(finish,active,false,null,{body,duration:2});
  flight.skip();flight.skip();
  assert.equal(arrivals,2);
  close(cam.position.distanceTo(finish().position),0);
  return frames;
}
const reference=travel(60);
for(const hz of [30,120])travel(hz).forEach((point,i)=>close(point.distanceTo(reference[i]),0));
console.log('核验晨昏线机位、日心航迹、不同帧率的往返航行和中途改道');

// The framed planet must not turn into a new moon while its
// illumination hands off from the atlas Sun to the orbital source.
{
  const camera=new PerspectiveCamera();
  const body={position:new Vector3(),emitter:new Vector3(-1,0,-.08),lightOrigin:new Vector3(1,0,.53)};
  const atlasSun={position:body.emitter.clone(),placement:body.emitter.clone()};
  const flight=new Flight(camera,pose(0,0,45,0,0,0));
  const destination=()=>pose(0,0,7,0,0,0);
  flight.start(destination,()=>{},false,null,{body,duration:2,atlasSun});
  let previous=-1;
  for(let i=1;i<120;i++) {
    flight.update(1/60,destination());
    const light=body.emitter.clone().normalize();
    const phase=light.dot(camera.position.clone().normalize());
    assert.ok(phase>=previous && phase>-.081);
    close(light.dot(atlasSun.position.clone().normalize()),1);
    previous=phase;
  }
  assert.ok(previous>.46);
}

// Opposing charts used to travel through the centre. Test the closest
// approach, interruption and the branch cut at ±π with different rates.
for(const hz of [30,60,120]) {
  const cam=new PerspectiveCamera();
  const move=new Flight(cam,pose(0,0,-44,0,0,0));
  const finish=()=>pose(0,24,260,0,0,0);
  let arrivals=0;
  move.switchChart(finish,()=>arrivals++);
  while(move.flying) {
    const before=cam.quaternion.clone();
    move.update(1/hz,finish());
    assert.ok(cam.position.length()>=44-1e-6);
    assert.ok(cam.quaternion.angleTo(before)<3.5/hz);
  }
  close(cam.position.distanceTo(finish().position),0);
  const other=()=>pose(0,0,-44,0,0,0);
  move.switchChart(other,()=>arrivals++);
  move.update(.66,other());
  move.switchChart(finish,()=>arrivals++);
  move.skip();
  close(cam.position.distanceTo(finish().position),0);
  assert.equal(arrivals,2);
}
console.log('核验星图换向时的安全距离、转速、跳过和连续改道');

// A delayed ultra fetch must never replace the low map after a downgrade.
const downloads=new Map(), bindings=[], released=[];
const slot=textureSlot({
  get(name) {
    return new Promise((resolve,reject)=>downloads.set(name,{resolve,reject}));
  },
  release(name){released.push(name);},
},true,texture=>bindings.push(texture));
const low=slot('low');
downloads.get('low').resolve(1);
await low;
const late=slot('ultra');
assert.equal(slot('ultra'),late);
await slot('low');
downloads.get('ultra').resolve(8);
await late;
assert.deepEqual(bindings,[1]);
assert.deepEqual(released,['ultra']);
const broken=slot('high');
downloads.get('high').reject(new Error('offline'));
await assert.rejects(broken,/offline/);
assert.deepEqual(bindings,[1]);
const retry=slot('high');
downloads.get('high').resolve(4);
await retry;
assert.deepEqual(bindings,[1,4]);
assert.deepEqual(released,['ultra','low']);
console.log('核验纹理替换、乱序加载、失败重试和旧纹理释放');

// A circular test orbit starts on the antisolar axis and crosses the limb.
// This fixture lives only in the tests. The site uses published state vectors.
const start=Date.parse('2026-12-19T04:00:00Z')/1000, radius=english.radiusKm+420;
const speed=Math.sqrt(english.gravity/radius), omega=speed/radius;
const along=sun.clone().cross(new Vector3(0,1,0)).normalize();
const basis=sun.clone().negate();
const sample=(t)=>basis.clone().multiplyScalar(Math.cos(omega*t)).addScaledVector(along,Math.sin(omega*t));
const sourceCoords=v=>[v.x,-v.z,v.y];
const series={frame:'ecliptic',rows:Array.from({length:101},(_,i)=>{
  const t=i*60;
  return [start+t,...sourceCoords(sample(t).multiplyScalar(radius)),
    ...sourceCoords(sample(t+Math.PI/(2*omega)).multiplyScalar(speed)),1];
})};
const pos=new Vector3(), velocity=new Vector3();
for(const t of [0,15,90,929,6000]) {
  assert.ok(interpolateObserved(series,start+t,pos,velocity));
  assert.ok(pos.distanceTo(sample(t).multiplyScalar(radius))<.001);
  close(velocity.length(),speed,.00002);
}
const end=start+6000;
assert.ok(!interpolateObserved(series,end+.1,pos));
assert.ok(!interpolateObserved(series,NaN,pos));
const interrupted={...series,rows:[series.rows[0],[...series.rows[1].slice(0,7),2]]};
assert.ok(!interpolateObserved(interrupted,start+20,pos));
assert.equal(nextSunrise(interrupted,start,start+60),null);
const sunrise=nextSunrise(series,start,end);
assert.ok(Math.abs(sunrise-start-Math.asin(english.radiusKm/radius)/omega)<1);
for(const sign of [-1,1]) {
  interpolateObserved(series,sunrise+sign,pos);
  assert.ok(sign*solarClearance(sunrise+sign,pos)>0);
}
const pass=createOrbitalPass(series,{period:1.55},start,end);
earth.lightOrigin.copy(earth.position).addScaledVector(sun,24);
earth.group={scale:new Vector3(1,1,1)};
close(pass.pose(earth).position.distanceTo(earth.position),radius*earth.entry.radius/english.radiusKm);
assert.equal(pass.seek('sunrise',start),true);
const before=pass.stamp;
pass.step(1,start+1,true,false);
close(pass.stamp,before);
pass.step(1,start+2,false,false);
close(pass.stamp,before+5);
pass.seek('play',start+2);
pass.step(1,start+3,false,false);
close(pass.stamp,before+5);
pass.seek('live',start+4);
assert.equal(pass.step(1,end,false,false),false);
console.log('核验随轨速度、日出前后遮挡、星历断点、回放暂停和轨段到期');

const { readingPairs,learningDays }=await import('../src/orbit-stories.js');
const pairs=readingPairs([
  {round:'一刷',rows:[
    {year:'2010年',cells:['—','—','—','—','10/20']},
    {year:'2012年',cells:['—','—','—','—','11/20']},
    {year:'2020年',cells:['3/5','3/5','5/5','5/5','16/20']},
  ]},
  {round:'二刷',rows:[
    {year:'2012年',cells:['5/5','5/5','—','—','10/10']},
    {year:'2020年',cells:['5/5','5/5','—','—','10/10']},
    {year:'2010年',cells:['3/5','5/5','5/5','4/5','17/20']},
  ]},
]);
assert.deepEqual(pairs.map(p=>[p.year,p.a,p.b,p.total]),[['2010年',10,17,20],['2020年',6,10,10]]);
const [memory]=learningDays({logs:[{date:'2026-11-30'}],trail:[{date:'2026-11-30',counts:['0','—','—','150']}],
  practices:[{date:'2026-11-30',examDate:'2026-11-29'},{date:'2026-11-30'}]});
assert.deepEqual(memory.counts,['扇贝 0','墨墨政治 150']);
assert.equal(memory.records.length,1);
console.log('核验同一篇阅读对照、补录总数、打卡缺项与作答日优先');

const {nativeRatio,frameMetrics}=await import('../src/space/quality.js');
assert.equal(nativeRatio(3,390,844,[16384,16384]),3);
assert.equal(nativeRatio(2,5000,3000,[8192,8192]),8192/5000);
const metrics=frameMetrics();
for(let i=0;i<500;i++)metrics.record(110);
assert.equal(metrics.report().count,180);
assert.equal(metrics.report().p95,110);
assert.equal(nativeRatio(2,1280,720,[8192,8192]),2);
console.log('核验原生像素比、WebGL 绘图区上限和独立帧计时');

const {blocked,frameCompanions,phaseOf,subjectLens}=await import('../src/space/companion-view.js');
const viewpoint=new Vector3(0,0,5);
assert.ok(blocked(viewpoint,new Vector3(0,0,-1.1)));
assert.ok(!blocked(viewpoint,new Vector3(0,0,1.1)));
assert.ok(!blocked(viewpoint,new Vector3(2,0,-1)));
assert.ok(!blocked(viewpoint,new Vector3(0,.95,0),new Vector3(0,1,0)));
for(const [width,height] of [[1440,900],[390,844],[320,568],[844,390]]) {
  const aspect=width/height;
  const initial={yaw:.22,pitch:.44,zoom:1};
  const position=new Vector3(4,-1,4);
  const snapshot=position.clone();
  const companions=[{id:'moon',radius:.272,position}];
  const view=frameCompanions({id:'english',companions,solarAngle:0,aspect,height,fov:41,initial});
  const lens=subjectLens('english',aspect);
  const camera=new PerspectiveCamera(41,aspect,.01,100);
  camera.position.setFromSphericalCoords(lens.range*view.zoom,Math.PI/2-view.pitch,view.yaw+phaseOf.english);
  camera.setViewOffset(width,height,width*(lens.x+(view.shift??0)),height*lens.y,width,height);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const screen=position.clone().project(camera);
  assert.ok(position.equals(snapshot));
  assert.ok(!blocked(camera.position,position));
  assert.ok(Math.abs(screen.x)<1 && Math.abs(screen.y)<1 && Math.abs(screen.z)<1);
}
console.log('核验行星遮挡、土星极半径和横竖屏地月同框，取景不改变坐标');

const {lunarEntries}=await import('../src/moon-journal.js');
const {lunarAppearance}=await import('../src/space/observed-orbits.js');
const {tdbFromUtc}=await import('../src/space/ephemeris.js');
const historyTable=(await import('../assets/observation/lunar-journal.json',{with:{type:'json'}})).default;
const times=lunarEntries([
  {date:'2026-12-08',archivedAt:'2026-12-09 00:42:00（北京时间，UTC+8）'},
  {date:'2026-11-25',archivedAt:'2026-11-25 23:59:39（北京时间，UTC+8）'},
  {date:'2026-12-13',archivedAt:''},
]);
assert.equal(times.length,2);
assert.equal(times[1].log.date,'2026-12-08');
assert.equal(times[1].stamp,Date.parse('2026-12-08T16:42:00Z')/1000);
const phases=times.map(({stamp})=>lunarAppearance(historyTable,stamp,ephemerisAt('english',tdbFromUtc(stamp))));
assert.ok(phases[0].phase>.97 && phases[0].phase<.99);
assert.ok(phases[1].phase<.005 && !phases[1].waxing);
assert.equal(lunarAppearance(historyTable,0,{}),null);
console.log('核验跨午夜日志、归档时区、月相盈亏及星历边界');

{
  const {createUploader}=await import('../src/space/upload.js');
  const {DataTexture}=await import('three');
  const life=new AbortController(),events=[];
  const renderer={
    initTexture(t){events.push(['reserve',t.source.dataReady]);},
    copyTextureToTexture(source,destination,region,offset) {
      events.push([region.min.y,region.max.y,offset.y,destination.generateMipmaps,
        source.image.data===destination.image.data]);
    },
  };
  const original=globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame=fn=>queueMicrotask(fn);
  try {
    const upload=createUploader(renderer,life.signal);
    const texture=new DataTexture(new Uint8Array(4096*2051*4),4096,2051);
    texture.generateMipmaps=true;
    assert.equal(await upload(texture),texture);
    assert.deepEqual(events.shift(),['reserve',false]);
    assert.equal(events.length,9);
    events.forEach((row,i)=>assert.deepEqual(row,[i*256,Math.min((i+1)*256,2051),i*256,i===8,true]));
    assert.ok(texture.source.dataReady);
    const stopped=upload(texture);
    life.abort();
    await assert.rejects(stopped,{name:'AbortError'});
    assert.equal(events.length,9);
  } finally {
    if(original)globalThis.requestAnimationFrame=original;
    else delete globalThis.requestAnimationFrame;
  }
}
console.log('核验分块上传的行边界、最终多级纹理和提前取消');

{
  const {labelSlots,labelMatcher}=await import('../src/space/label-layout.js');
  const layout=labelMatcher();
  for(const [width,top,bottom,obstacles] of [
    [568,47,273,[[18,112,280,270],[18,51,112,91],[413,67,550,111],[310,110,550,150]]],
    [320,56,493,[[18,261,303,488],[18,70,112,110],[165,67,302,111],[62,110,302,150]]],
  ]) {
    const blocked=obstacles.map(([left,top,right,bottom])=>({left,top,right,bottom}));
    const slots=labelSlots(width,10,top,bottom,blocked);
    assert.ok(slots.length>=4);
    const collides=(a,b)=>a.left<b.right && a.left+86>b.left && a.top<b.bottom && a.top+44>b.top;
    for(const [i,slot] of slots.entries()) {
      assert.ok(slot.left>=10 && slot.left+86<=width-10 && slot.top>=top && slot.top+44<=bottom);
      assert.ok(!blocked.some(b=>collides(slot,b)));
      assert.ok(slots.slice(i+1).every(b=>!collides(slot,{...b,right:b.left+86,bottom:b.top+44})));
    }
    const points=Array.from({length:4},(_,i)=>({x:width*.74,y:185,radius:7,edge:i===3,prior:-1}));
    for(let tick=0;tick<72;tick++) {
      const arrangement=layout(slots,points);
      assert.equal(new Set(arrangement).size,4);
      for(const [i,point] of points.entries()) {
        point.prior=arrangement[i]+100;
        point.x=width*(.5+.48*Math.sin((tick+i)*.3));
        point.y=top+(bottom-top)*(.5+.5*Math.cos(tick*.6+i));
      }
    }
  }
}
console.log('核验窄屏四目标同时定位，避让导航、档案与相邻标签');

{
  const rows=[
    {date:'2026-12-13',score:null},
    {date:'2026-12-10',examDate:'2026-12-07',score:0},
    {date:'2026-11-29',score:2},
    {date:'',score:5},
  ];
  const series=activity(rows);
  assert.deepEqual(series.weeks,[1,0,2]);
  assert.equal(series.graded.score,0);
  assert.equal(series.count,4);
  const cut=activity(rows,'2026-12-07');
  assert.equal(cut.count,2);
  assert.equal(cut.last,'2026-12-07');
  assert.deepEqual(activity(rows,'2026-11-01'),{count:0,weeks:[]});
  console.log('核验星图周分布、无日期记录、零分、时间截点及跨周空档');
}

{
  const camera=new PerspectiveCamera(41,1,.05,100);
  camera.position.z=10;
  camera.updateMatrixWorld();
  const ray={origin:camera.position,direction:new Vector3(0,0,-1)};
  const body={position:new Vector3(),entry:{id:'test',radius:1},pole:new Vector3(0,1,0),group:{visible:true,scale:{x:1}}};
  const bodies=[body];
  const surface=frontSurface(ray,bodies);
  close(surface.distance,9);
  const markers=[{id:'back',visible:true,position:new Vector3(0,0,-2)},
    {id:'front',visible:true,position:new Vector3(.009,0,2)}];
  const pick=touch=>atlasPick(markers,camera,ray,{x:0,y:0},1000,1000,surface,touch);
  assert.equal(pick(false),'front');
  assert.equal(pick(true),'test');
  markers[1].visible=false;
  assert.equal(pick(false),'test');
  ray.origin.y=.94;
  assert.equal(frontSurface(ray,bodies).id,'test');
  body.entry.rings=true;
  assert.equal(frontSurface(ray,bodies).id,null);
  console.log('核验前景记录点、行星背面遮挡、触屏优先级与土星极区拾取');
}

{
  for(const hz of [30,60,165]) {
    const clock=createOrbitClock();
    assert.equal(clock.tick(day,1,false,false).simulated,false);
    let orbit;
    for(let i=0;i<hz*60;i++)orbit=clock.tick(day,1/hz,true,false);
    close(orbit.day,day+60*orbitRate);
    assert(orbit.playing);
    clock.play(false,day);
    close(clock.tick(day+1,1,true,false).day,orbit.day);
    clock.play(true,day);
    close(clock.tick(day+1,1,true,false).day,orbit.day+orbitRate);
    clock.live();
    close(clock.tick(day+2,1,true,false).day,day+2);
    clock.motionChanged();
    assert.equal(clock.tick(day,1,true,true).playing,false);
    clock.play(true,day);
    assert(clock.tick(day,1,true,true).playing);
    clock.leave();
    assert.equal(clock.tick(day,1,false,false).simulated,false);
  }
  console.log('核验公转自动开始、跨年连续播放、暂停、恢复实时与减少动态效果');
}

{
  const series=(await import('../src/space/ephemeris-vectors.json',{with:{type:'json'}})).default;
  for(const id of Object.keys(physicalBodies)) {
    const end=series.start+(series[id].length-1)*series.step;
    for(const edge of [series.start,end])for(const d of [-.01,0,.01]) {
      const path=orbitalPath(id,edge+d);
      assert(path.every(v=>Number.isFinite(v.length()) && v.length()<physicalBodies[id].displayAxis*1.4));
    }
  }
  for(const [w,h] of [[320,568],[568,320],[1440,900]]) {
    const taken=[];
    for(let i=0;i<5;i++)assert(placePlanet({x:w/2,y:h/2,radius:3},w,h,taken,undefined,true));
    for(let i=0;i<taken.length;i++)for(const b of taken.slice(i+1)) {
      const a=taken[i];
      assert(a.left>b.right || b.left>a.right || a.top>b.bottom || b.top>a.bottom);
    }
    const center=new Vector3(),saturn=new Vector3(137,2,18);
    const range=solarFraming(center,saturn,-.57,.43,w/h,.33,0,w<h);
    assert(range>center.distanceTo(saturn));
  }
  console.log('核验星历首尾的轨道线、太阳系取景与五个重合目标的标签避让');
}
