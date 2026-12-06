import * as THREE from 'three';
import {pose} from './flight.js';

export const atlasDistance=44;

const desktop={
  math:[-.66,.38,63,.066],
  english:[-.37,-.11,43,.123],
  politics:[.16,.43,55,.080],
  computing:[.56,-.085,39,.125],
  exam:[.01,.67,116,.021],
  trail:[-.08,-.55,73,.009],
  logs:[.76,.57,74,.016],
};

const portrait={
  math:[-.58,.47,60,.062],
  english:[.35,.37,45,.084],
  politics:[-.48,-.04,57,.068],
  computing:[.39,-.32,43,.083],
  exam:[.33,.73,115,.018],
  trail:[-.62,-.49,69,.008],
  logs:[.75,.65,74,.013],
};

export function positionAtlas(layout,bodies,aspect,fieldOfView) {
  const guide=aspect<1 ? portrait : desktop;
  const aperture=Math.tan(THREE.MathUtils.degToRad(fieldOfView/2));
  for(const [id,[x,y,depth,angularSize]] of Object.entries(guide)) {
    const body=bodies.get(id);
    const span=depth*aperture;
    const entry=layout.get(id) ?? {position:new THREE.Vector3(),scale:1};
    entry.position.set(x*span*aspect,y*span,atlasDistance-depth);
    entry.scale=angularSize*span*2/body.entry.radius;
    layout.set(id,entry);
  }
}

export function createHorizonCamera() {
  const north=new THREE.Vector3(0,1,0);
  const sunward=new THREE.Vector3(), radial=new THREE.Vector3(), tangent=new THREE.Vector3();
  const position=new THREE.Vector3(), aim=new THREE.Vector3(), view=new THREE.Vector3(), up=new THREE.Vector3();
  return function horizonCamera(earth,mobile,hover,phase) {
    const altitude=mobile ? 1.34 : 1.32;
    const sweep=Math.sin(phase);
    sunward.copy(earth).negate().normalize();
    radial.copy(sunward).applyAxisAngle(north,1.67+sweep*.105+hover.x*.018);
    radial.y+=.29+Math.sin(phase*2)*.016-hover.y*.011;
    radial.normalize();
    tangent.copy(sunward).addScaledVector(radial,-sunward.dot(radial)).normalize();
    tangent.applyAxisAngle(radial,-1.14);
    position.copy(earth).addScaledVector(radial,3.25*altitude);
    const angle=Math.asin(1/altitude)+(mobile ? -.044 : .014);
    view.copy(radial).multiplyScalar(-Math.cos(angle)).addScaledVector(tangent,Math.sin(angle));
    aim.copy(position).addScaledVector(view,10);
    up.copy(radial).applyAxisAngle(view,(mobile ? -.22 : -.29)+sweep*.016);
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
