import { Vector3 } from 'three';
import { chartUnitsPerAU } from './ephemeris.js';

const eye=new Vector3(), right=new Vector3(), up=new Vector3(), plane=new Vector3();

// Frame the swept inner orbits, plus Saturn at its current location.
// Extrema of the inner disc along each frustum normal are analytic. In
// particular, Mercury passing Mars never pushes the camera away from the Sun.
export function solarFraming(center,saturn,heading,pitch,aspect,fov,scale,portrait) {
  const radius=83+(1.70*chartUnitsPerAU-83)*scale;
  const thickness=6-4*scale;
  const rings=12.4-10.65*scale;
  const span=saturn.length();
  center.copy(saturn).multiplyScalar(Math.max(0,(span+rings-radius-thickness)*.5/Math.max(span,1)));
  eye.set(Math.sin(heading)*Math.cos(pitch),Math.sin(pitch),Math.cos(heading)*Math.cos(pitch));
  right.set(Math.cos(heading),0,-Math.sin(heading));
  up.crossVectors(eye,right);
  const halfWidth=Math.max(.2,aspect)*fov*.91;
  const halfHeight=fov*(portrait ? .60 : .74);
  let distance=0;
  for(let i=0;i<4;i++){
    plane.copy(eye).addScaledVector(i<2 ? right : up,(i%2 ? 1 : -1)/(i<2 ? halfWidth : halfHeight));
    const norm=plane.length();
    const inner=radius*Math.hypot(plane.x,plane.z)+thickness*norm;
    const outer=saturn.dot(plane)+rings*norm;
    distance=Math.max(distance,Math.max(inner,outer)-center.dot(plane));
  }
  return distance;
}
