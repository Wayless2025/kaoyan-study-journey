import {Vector3} from 'three';

// The surface meshes have tens of thousands of triangles. Ray tests only
// need their generating ellipsoids. Keep distances in scene units so the
// first surface hit also limits selection of far-side study markers.
const relative=new Vector3();
const flattening=1/(.902*.902)-1;
export function frontSurface(ray,bodies) {
  let id=null,distance=Infinity;
  for(const {position,group,entry,pole} of bodies.values()) {
    if(!group.visible)continue;
    const radius=entry.radius*group.scale.x;
    if(radius<=0)continue;
    relative.subVectors(ray.origin,position);
    const h=entry.rings ? relative.dot(pole) : 0;
    const slope=entry.rings ? ray.direction.dot(pole) : 0;
    const a=1+flattening*slope*slope;
    const b=relative.dot(ray.direction)+flattening*h*slope;
    if(b>=0)continue;
    const c=relative.lengthSq()+flattening*h*h-radius*radius;
    const discriminant=b*b-a*c;
    if(discriminant<0)continue;
    const t=(-b-Math.sqrt(discriminant))/a;
    if(t>=0 && t<distance){distance=t;id=entry.id;}
  }
  return {id,distance};
}

const sample=new Vector3();
export function atlasPick(entries,camera,ray,mouse,width,height,surface,touch) {
  // On touch screens keep large planet tap targets. A precise pointer can
  // also pick the actual glyph crossing in front of the disc.
  if(touch && surface.id)return surface.id;
  const reach=touch ? 13 : surface.id ? 3.6 : 7;
  let nearest=surface.id, best=reach*reach;
  for(const entry of entries.values()) {
    if(!entry.visible)continue;
    sample.copy(entry.position).project(camera);
    if(sample.z>1||sample.z< -1)continue;
    const dx=(mouse.x-sample.x)*width*.5,dy=(mouse.y-sample.y)*height*.5;
    const r=dx*dx+dy*dy;
    if(r>=best)continue;
    const depth=sample.subVectors(entry.position,ray.origin).dot(ray.direction);
    if(depth<=0 || depth>=surface.distance)continue;
    best=r;
    nearest=entry.id;
  }
  return nearest;
}
