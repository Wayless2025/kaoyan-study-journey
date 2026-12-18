import * as THREE from 'three';
import {chooseVantage} from './vantage.js';
import {pose} from './flight.js';

export const atlasDistance=44;
export const atlasHeading=3.33;
const atlasUp=new THREE.Vector3(0,1,0);

// Horizontal coordinates are NDC. Portrait y values use the space between
// the title and the controls, so touch targets still fit on shorter phones.
const desktop={
  math:[-.306,.537,46,.06],
  english:[-.581,-.14,35,.196],
  politics:[.259,-.35,49,.083],
  computing:[.568,.321,38,.132],
  exam:[-.055,.062,44,.016],
  trail:[-.145,-.497,51,.027],
  logs:[.732,-.35,51,.045],
};

const portrait={
  math:[-.577,.173,49,.05],
  english:[.425,.237,42,.104],
  politics:[-.57,.552,55,.074],
  computing:[.23,.776,39,.068],
  exam:[.26,-.082,45,.013],
  trail:[-.701,.843,50,.021],
  logs:[.349,.545,54,.032],
};

export function positionAtlas(layout,bodies,aspect,fieldOfView,height) {
  const narrow=aspect<1;
  const guide=narrow ? portrait : desktop;
  const aperture=Math.tan(THREE.MathUtils.degToRad(fieldOfView/2));
  const header=Math.min(166,.208*height);
  const available=height-header-(height<=690?198:175);
  for(const [id,[x,fraction,depth,angularSize]] of Object.entries(guide)) {
    const body=bodies.get(id);
    const span=depth*aperture;
    const entry=layout.get(id) ?? {position:new THREE.Vector3(),center:new THREE.Vector3(),scale:1};
    const compact=!narrow && height<=520;
    const tablet=!narrow && aspect*height<=700 && !compact;
    const horizontal=compact && id==='math' ? -.214 : x;
    const y=narrow ? 1-2*(header+available*fraction)/height :
      (compact ? fraction*.78+.082 : tablet ? fraction*.83+.089 : fraction) + (id==='logs' && height<=800 ? .091 : 0);
    const fit=narrow ? Math.max(.34,Math.min(1,aspect/.48,available/height/.62)) : Math.min(compact || tablet ? .89 : 1,aspect/1.46);
    entry.position.set(horizontal*span*aspect,y*span,atlasDistance-depth).applyAxisAngle(atlasUp,atlasHeading);
    entry.center.copy(entry.position);
    // The atlas compresses each orbit into its own neighbourhood. Use
    // actual heliocentric displacements, not free-running sinusoids.
    const amplitude=narrow?.010:compact||tablet?.009:.022;
    entry.reach=span*amplitude;
    entry.aspect=aspect;
    entry.scale=angularSize*span*2*fit/body.entry.radius;
    layout.set(id,entry);
  }
}

const shift=new THREE.Vector3();
export function displaceAtlas(entry,position,reference,weight) {
  entry.position.copy(entry.center);
  if(!weight)return;
  shift.subVectors(position,reference).multiplyScalar(entry.reach*weight/position.semiMajorAU);
  entry.position.add(shift.set(shift.x*entry.aspect,shift.y-.58*shift.z,.94*shift.z)
    .applyAxisAngle(atlasUp,atlasHeading));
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
