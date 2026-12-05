import * as THREE from 'three';
import { obliquity } from './ephemeris.js';

const prime=new THREE.Vector3(), north=new THREE.Vector3(), tangent=new THREE.Vector3(), east=new THREE.Vector3();
const matrix=new THREE.Matrix4();
const cosine=Math.cos(obliquity), sine=Math.sin(obliquity);
const nextSample=new THREE.Quaternion();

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

export function sampleEarthFrame(series,stamp,orientation) {
  if(!series)return false;
  const offset=(stamp-series.start)/series.step;
  const index=Math.floor(offset);
  if(offset<0 || offset>series.rows.length-1)return false;
  orientation.fromArray(series.rows[index]).normalize();
  if(index<series.rows.length-1)orientation.slerp(nextSample.fromArray(series.rows[index+1]).normalize(),offset-index);
  return true;
}
