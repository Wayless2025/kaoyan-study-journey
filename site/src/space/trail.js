import * as THREE from 'three';
import { orbitDay, physicalBodies } from './ephemeris.js';
import { ephemerisAt } from './worlds.js';

const axis=physicalBodies.english.displayAxis;
const GOLD=new THREE.Color('#f3bc82'),SILVER=new THREE.Color('#bedcf7');

export function earthAt(day) {
  const p=ephemerisAt('english',day);
  return new THREE.Vector3(p.x,p.y,p.z).multiplyScalar(axis/p.semiMajorAU);
}

// A dot represents a dated entry. Missing dates have no dot. The faint
// reference curve is sampled separately, never interpolated from attendance.
export function createTrail(scene,checkins,epoch,onMonths) {
  const path=new THREE.Group();
  const samples=checkins.map(({date})=>earthAt(orbitDay(date)));
  const orbit=Array.from({length:367},(_,i)=>earthAt(epoch-365.25*(1-i/366)));
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbit),
    new THREE.LineBasicMaterial({color:'#9db7ce',transparent:true,opacity:.44,depthWrite:false}));
  const positions=new THREE.BufferGeometry().setFromPoints(samples);
  const colors=new THREE.Float32BufferAttribute(new Float32Array(checkins.length*3),3);
  const months=[];
  for(const [i,entry] of checkins.entries()) {
    const tint=entry.counts[3]!=='—' ? GOLD : SILVER;
    colors.setXYZ(i,tint.r,tint.g,tint.b);
    if(!i || entry.date.slice(0,7)!==checkins[i-1].date.slice(0,7))
      months.push({index:i,label:Number(entry.date.slice(5,7))+' 月'});
  }
  positions.setAttribute('color',colors);
  const points=new THREE.Points(positions,new THREE.PointsMaterial({
    vertexColors:true,transparent:true,opacity:.96,depthWrite:false,sizeAttenuation:false,
    size:3.6,toneMapped:false,depthTest:false,
  }));
  points.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a*=1.-smoothstep(.26,.49,length(gl_PointCoord-.5));');
  };
  points.renderOrder=6;
  const guide=new THREE.Mesh(new THREE.RingGeometry(1.28,1.34,80),new THREE.MeshBasicMaterial({
    color:'#ffcc94',side:THREE.DoubleSide,transparent:true,opacity:.94,depthTest:false,depthWrite:false,toneMapped:false,
  }));
  guide.renderOrder=7;
  path.add(line,points,guide);
  scene.add(path);
  path.visible=false;
  let count=checkins.length, selected=count-1;
  const last=checkins.at(-1)?.date;
  const mid=last ? earthAt((orbitDay(checkins[0].date)+orbitDay(last))/2) : orbit[180];
  const projected=new THREE.Vector3();
  const tag=new THREE.Vector3();
  const screen=samples.map(()=>new THREE.Vector2());
  const labels=[];
  return {
    yaw:Math.atan2(mid.x,mid.z),
    get day(){return selected>=0 ? orbitDay(checkins[selected].date) : null;},
    get selected(){return selected;},
    get count(){return count;},
    screen(){return screen.slice(0,count).map(p=>p.toArray());},
    set(index,limit) {
      count=THREE.MathUtils.clamp(limit,0,checkins.length);
      selected=count ? THREE.MathUtils.clamp(index,0,count-1) : -1;
      positions.setDrawRange(0,count);
    },
    update(fade,camera,width,height,earth,arrived) {
      path.visible=fade>.001;
      if(!path.visible){
        if(labels.length){labels.length=0;onMonths(labels);}
        return;
      }
      line.material.opacity=.44*fade;
      points.material.opacity=.96*fade;
      guide.material.opacity=.94*fade;
      guide.visible=selected>=0;
      guide.position.copy(earth.position);
      guide.quaternion.copy(camera.quaternion);
      guide.scale.setScalar(earth.entry.radius*earth.group.scale.x);
      points.material.size=width<620 ? 3.3 : 4.2;
      labels.length=0;
      if(arrived) {
        for(let i=0;i<count;i++){
          projected.copy(samples[i]).project(camera);
          screen[i].set((1+projected.x)*width*.5,(1-projected.y)*height*.5);
        }
        for(const {index,label} of months) {
          if(index>=count)break;
          tag.copy(samples[index]).multiplyScalar(.82).project(camera);
          const x=(1+tag.x)*width*.5,y=(1-tag.y)*height*.5;
          if(x<24 || x>width-24 || y<61 || y>height-90 ||
            labels.some(l=>Math.abs(l.x-x)<42&&Math.abs(l.y-y)<22))continue;
          labels.push({label,x:Math.round(x),y:Math.round(y)});
        }
      }
      onMonths(labels);
    },
    pick(x,y,radius) {
      let best=-1, distance=radius**2;
      for(let i=0;i<count;i++) {
        const p=screen[i], d=(x-p.x)**2+(y-p.y)**2;
        if(d<distance){best=i;distance=d;}
      }
      return best;
    },
    dispose() {
      scene.remove(path);
      for(const obj of path.children){obj.geometry.dispose();obj.material.dispose();}
    },
  };
}
