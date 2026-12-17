import * as THREE from 'three';
import {chooseVantage} from './vantage.js';
import {pose} from './flight.js';

export const atlasDistance=44;

// Horizontal coordinates are NDC. Portrait y values use the space between
// the title and the controls, so touch targets still fit on shorter phones.
const desktop={
  math:[-.68,.24,63,.067],
  english:[-.36,-.19,43,.137],
  politics:[.085,.45,55,.077],
  computing:[.477,-.067,39,.119],
  exam:[-.29,.64,116,.024],
  trail:[.008,-.51,73,.013],
  logs:[.69,.599,74,.018],
};

const portrait={
  math:[-.565,.156,60,.056],
  english:[.355,.238,45,.084],
  politics:[-.57,.535,57,.059],
  computing:[.237,.735,43,.069],
  exam:[.34,-.077,115,.016],
  trail:[-.69,.828,69,.012],
  logs:[.40,.488,74,.014],
};

export function positionAtlas(layout,bodies,aspect,fieldOfView,height) {
  const narrow=aspect<1;
  const guide=narrow ? portrait : desktop;
  const aperture=Math.tan(THREE.MathUtils.degToRad(fieldOfView/2));
  const header=Math.min(166,.208*height);
  const available=height-header-175;
  for(const [id,[x,fraction,depth,angularSize]] of Object.entries(guide)) {
    const body=bodies.get(id);
    const span=depth*aperture;
    const entry=layout.get(id) ?? {position:new THREE.Vector3(),scale:1};
    const y=narrow ? 1-2*(header+available*fraction)/height :
      (height<530 ? fraction*.84+.005 : fraction);
    const fit=narrow ? Math.max(.34,Math.min(1,aspect/.48,available/height/.62)) : Math.min(1,aspect/1.46);
    entry.position.set(x*span*aspect,y*span,atlasDistance-depth);
    entry.scale=angularSize*span*2*fit/body.entry.radius;
    layout.set(id,entry);
  }
}

export function createHorizonCamera() {
  const normal=new THREE.Vector3(), right=new THREE.Vector3(), sun=new THREE.Vector3();
  const position=new THREE.Vector3(), aim=new THREE.Vector3(), up=new THREE.Vector3();
  let azimuth;
  return (earth,aspect,hover,phase,view)=>{
    azimuth ??= chooseVantage(earth,aspect,compose);
    return compose(earth,aspect,hover,phase,azimuth+view.yaw,view.tilt);
  };
  function compose(earth,aspect,hover,phase,azimuth,tilt=0) {
    const portrait=aspect<1;
    const sweep=Math.sin(phase);
    const range=1.29+.026*Math.sin(phase*.5);
    // Place the observer on the night side. The ray to the Sun grazes
    // a circle of known altitude, in units of the actual Earth radius.
    const impact=1.0085+.0075*sweep;
    sun.copy(earth.lightOrigin).sub(earth.position).normalize();
    normal.copy(earth.pole).addScaledVector(sun,-sun.dot(earth.pole)).normalize()
      .applyAxisAngle(sun,azimuth+.105*Math.sin(phase*.5)+hover.x*.011);
    right.crossVectors(sun,normal);
    position.copy(earth.position)
      .addScaledVector(normal,impact*earth.entry.radius)
      .addScaledVector(sun,-Math.sqrt(range*range-impact*impact)*earth.entry.radius);
    const pan=Math.min(.30,aspect*.152)+hover.x*.014+.023*sweep;
    const roll=(portrait ? -.24 : -.36)+.022*Math.cos(phase);
    up.copy(normal).applyAxisAngle(sun,roll);
    right.crossVectors(sun,up);
    aim.copy(position).addScaledVector(sun,10).addScaledVector(right,-pan*10)
      .addScaledVector(up,((portrait ? .029 : .056)+tilt)*10+hover.y*.11);
    return pose(position.x,position.y,position.z,aim.x,aim.y,aim.z,0,0,up);
  };
}

export function createRecordCamera() {
  const radial=new THREE.Vector3(), across=new THREE.Vector3(), lifted=new THREE.Vector3();
  const direction=new THREE.Vector3(), position=new THREE.Vector3();
  return function recordCamera(item,yaw,pitch,zoom,portrait,reading) {
    const {parent,position:target,orbit}=item;
    radial.copy(target).sub(parent.position).normalize();
    across.crossVectors(parent.pole,radial).normalize();
    lifted.crossVectors(radial,across).normalize();
    // Keep the parent behind the marker and outside its projected silhouette.
    const parentAngle=Math.asin(Math.min(.9,parent.entry.radius/target.distanceTo(parent.position)));
    const angle=parentAngle+(parent.entry.rings?.22:.19);
    const side=item.look.seed<.5 ? 1 : -1;
    direction.copy(radial).multiplyScalar(Math.cos(angle));
    if(portrait || parent.entry.rings)direction.addScaledVector(lifted,Math.sin(angle));
    else direction.addScaledVector(across,side*Math.sin(angle));
    direction.applyAxisAngle(parent.pole,yaw-.22);
    direction.addScaledVector(lifted,THREE.MathUtils.clamp((pitch-.44)*.65,-.66,.66)).normalize();
    position.copy(target).addScaledVector(direction,orbit.size*(portrait?6.4:6.05)*zoom);
    return pose(position.x,position.y,position.z,target.x,target.y,target.z,
      portrait ? 0 : reading ? .22 : -.16,portrait ? (reading ? -.29 : -.11) : .015);
  };
}
