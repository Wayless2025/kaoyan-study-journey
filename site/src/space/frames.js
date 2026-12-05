import * as THREE from 'three';
import { obliquity } from './ephemeris.js';

const prime=new THREE.Vector3(), north=new THREE.Vector3(), tangent=new THREE.Vector3(), east=new THREE.Vector3();
const matrix=new THREE.Matrix4();
const cosine=Math.cos(obliquity), sine=Math.sin(obliquity);

function equatorial(target,x,y,z) {
  return target.set(x,z*cosine-y*sine,-y*cosine-z*sine);
}

export function alignSphere(quaternion,[ra,dec,meridian],pole) {
  equatorial(north,Math.cos(dec)*Math.cos(ra),Math.cos(dec)*Math.sin(ra),Math.sin(dec));
  equatorial(prime,-Math.sin(ra),Math.cos(ra),0);
  tangent.crossVectors(north,prime);
  prime.multiplyScalar(Math.cos(meridian)).addScaledVector(tangent,Math.sin(meridian));
  east.crossVectors(prime,north);
  pole?.copy(north);
  quaternion.setFromRotationMatrix(matrix.makeBasis(prime,north,east));
}
