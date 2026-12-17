import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { textureSlot } from '../src/space/texture-slot.js';
import { Flight, pose } from '../src/space/flight.js';
import { createHorizonCamera, positionAtlas } from '../src/space/compositions.js';
import { earthAt } from '../src/space/trail.js';
import { catalog, ephemerisAt } from '../src/space/worlds.js';
import { orbitDay, physicalBodies, rotationAngles } from '../src/space/ephemeris.js';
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
console.log('核验画质连切、乱序加载、失败重试和旧纹理释放');
