import {Vector3} from 'three';
import {saturnRingBounds} from './ephemeris.js';

// Project both silhouette tangents, not just radius / distance. Oblique
// wide-angle views displace the apparent centre away from the optical axis.
const local=new Vector3();
const ringSamples=Array.from({length:32},(_,i)=>{
  const angle=2*Math.PI*i/32;
  return new Vector3(Math.cos(angle),Math.sin(angle),0);
});

export function outline(body,camera,height) {
  const r=body.entry.radius*body.group.scale.x;
  local.copy(body.position).applyMatrix4(camera.matrixWorldInverse);
  const d=-local.z;
  if(d<=r)return null;
  const p=camera.projectionMatrix.elements;
  const den=d*d-r*r;
  const mid=height*.5*(1+p[9]-p[5]*local.y*d/den);
  const range=height*.5*p[5]*r*Math.sqrt(den+local.y*local.y)/den;
  let top=mid-range,bottom=mid+range;
  if(body.rings) {
    const outer=body.entry.radius*saturnRingBounds[1];
    for(const sample of ringSamples) {
      local.copy(sample).multiplyScalar(outer).applyMatrix4(body.rings.ring.matrixWorld).project(camera);
      if(local.z>=1)continue;
      const pixel=(1-local.y)*height*.5;
      top=Math.min(top,pixel);
      bottom=Math.max(bottom,pixel);
    }
  }
  return {top,bottom};
}

export function atlasLabel(body,camera,x,width,height,assigned) {
  const bounds=outline(body,camera,height);
  if(!bounds)return;
  const compact=height<=700 || width<=700;
  const short=height<=520;
  const portrait=width<height;
  const w=compact?84:110;
  const h=short?26:compact?32:44;
  const gap=short?2:compact?4:10;
  const side=portrait && body.entry.id==='logs' && x+w+16<=width;
  const shift=short && body.entry.id==='english' ? Math.max(0,144-x) : 0;
  const left=Math.max(4,Math.min(width-w-4,side?x+16:x-w/2+shift));
  const right=left+w;
  const lower=height-(short?52:width<=700?(portrait?157:130):88);
  const below=bounds.bottom+gap,above=bounds.top-gap-h;
  const candidates=[below,above,below+h,above-h];
  if(side)candidates.unshift((bounds.top+bounds.bottom-h)*.5);
  for(const y of candidates) {
    if(y<(short?41:portrait?50:68) || y+h>lower)continue;
    if(assigned.some(tag=>y<tag.bottom+2 && y+h+2>tag.y && left<tag.right+3 && right+3>tag.left))continue;
    const tag={left,right,y,bottom:y+h};
    assigned.push(tag);
    return tag;
  }
}
