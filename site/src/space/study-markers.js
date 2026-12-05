import * as THREE from 'three';
import { orbitFor, subjectOrbits, workDate, workTarget } from '../records.js';
import { moonPosition } from './ephemeris.js';

const spinAxis=new THREE.Vector3(0,1,0);
const tiltAxis=new THREE.Vector3(1,0,0);
const lowerScore=new THREE.Color('#5491c4');
const upperScore=new THREE.Color('#efc284');
const neutral=new THREE.Color('#c4c7ce');

export function createStudyMarkers(world,planets,records) {
  const bodies=new Map(),clusters=new Map();
  const marker=new THREE.Sphere(),point=new THREE.Vector3();
  const rotation=new THREE.Quaternion();
  const tint=new THREE.Color();
  const focus=new THREE.Mesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({color:'#edd4ae',wireframe:true,toneMapped:false}));
  const core=new THREE.Mesh(new THREE.OctahedronGeometry(.28),
    new THREE.MeshBasicMaterial({color:'#f4dfc2',toneMapped:false}));
  focus.add(core);
  focus.visible=false;
  world.add(focus);

  for(const [subject,id] of subjectOrbits) {
    const parent=planets.get(id);
    const frame=new THREE.Quaternion();
    const entries=records.filter((record)=>record.subject===subject).map((record)=>({
      id:workTarget(record.id),parent,record,date:workDate(record),visible:false,
      position:new THREE.Vector3(),orbit:orbitFor(record,parent.entry.radius,parent.entry.rings),
    }));
    for(const entry of entries)bodies.set(entry.id,entry);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(entries.length*3),3));
    geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(entries.length*3),3));
    const dots=new THREE.Points(geometry,new THREE.PointsMaterial({
      size:3,sizeAttenuation:false,vertexColors:true,transparent:true,opacity:.86,depthWrite:false,
    }));
    dots.material.onBeforeCompile=(shader)=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
        '#include <alphatest_fragment>\n diffuseColor.a *= 1.-smoothstep(.14,.25,dot(gl_PointCoord-.5,gl_PointCoord-.5));');
    };
    dots.visible=false;
    dots.frustumCulled=false;
    world.add(dots);
    const lanes=new Map();
    for(const {record} of entries) {
      if(lanes.has(record.orbitGroup))continue;
      const orbit=orbitFor(record,parent.entry.radius,parent.entry.rings,true);
      const plane={...orbit,phase:0,node:0,tilt:0};
      const points=Array.from({length:101},(_,i)=>moonPosition(plane,orbit.periodDays*i/100,new THREE.Vector3(),0));
      const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({color:0x98b1cf,transparent:true,opacity:.09,depthWrite:false}));
      line.userData={orbit,basis:new THREE.Quaternion().setFromAxisAngle(spinAxis,orbit.node)
        .multiply(rotation.setFromAxisAngle(tiltAxis,orbit.tilt))};
      line.visible=false;
      lanes.set(record.orbitGroup,line);
      world.add(line);
    }
    clusters.set(id,{entries,parent,dots,lanes,frame});
  }

  let date='',series='',visibleCount=0,eligible=null,comparable=null;
  function move(body,time,frame) {
    moonPosition(body.orbit,time,body.position).applyQuaternion(frame).add(body.parent.position);
  }

  function draw(time,active,show,localView,perspective) {
    const selected=bodies.get(active);
    visibleCount=0;
    focus.visible=Boolean(selected)&&show;
    for(const [id,{entries,parent,dots,lanes,frame}] of clusters) {
      const near=id===active || selected?.parent===parent;
      const opacity=localView&&localView!==id ? 1-perspective : 1;
      const visible=show&&opacity>.001;
      frame.setFromUnitVectors(spinAxis,parent.pole);
      let count=0;
      for(const item of entries) {
        const {record,position}=item;
        item.visible=visible && (!date || (item.date && item.date<=date)) && (item===selected || !near ||
          ((!series || record.orbitGroup===series) && (!eligible || eligible.has(record.id))));
        if(item.visible || item===selected)move(item,time,frame);
        if(!item.visible)continue;
        visibleCount++;
        if(item===selected) {
          focus.position.copy(position);
          focus.scale.setScalar(item.orbit.size);
          focus.rotation.set(.56,time*.055,.22);
          continue;
        }
        tint.copy(neutral);
        if(comparable && record.group===comparable && record.max && record.score!=null) {
          tint.copy(lowerScore).lerp(upperScore,THREE.MathUtils.clamp(record.score/record.max,0,1));
        }
        dots.geometry.attributes.position.setXYZ(count,position.x,position.y,position.z);
        dots.geometry.attributes.color.setXYZ(count++,tint.r,tint.g,tint.b);
      }
      dots.visible=count>0;
      dots.material.size=near ? 3.7 : 2.2;
      dots.material.opacity=.86*opacity;
      dots.geometry.setDrawRange(0,count);
      if(count){
        dots.geometry.attributes.position.needsUpdate=true;
        dots.geometry.attributes.color.needsUpdate=true;
      }
      for(const [name,line] of lanes) {
        line.visible=id===active && show && entries.some((item)=>item.visible&&item.record.orbitGroup===name);
        if(!line.visible)continue;
        const {orbit,basis}=line.userData;
        line.position.copy(parent.position);
        line.quaternion.copy(frame).multiply(rotation.setFromAxisAngle(spinAxis,orbit.nodeRate*time))
          .multiply(basis).multiply(rotation.setFromAxisAngle(spinAxis,orbit.apsisRate*time));
        line.material.opacity=series===name ? .36 : series ? .035 : .09;
      }
    }
  }

  function pick(ray,parent,radius,closerThan) {
    let best=null;
    for(const item of clusters.get(parent)?.entries ?? []) {
      if(!item.visible)continue;
      marker.set(item.position,Math.max(item.orbit.size,radius));
      if(!ray.intersectSphere(marker,point))continue;
      const distance=ray.origin.distanceTo(point);
      if(distance<closerThan){best=item.id;closerThan=distance;}
    }
    return best;
  }

  return {bodies,draw,pick,
    locate(id,time) {
      const body=bodies.get(id);
      if(!body)return;
      const frame=clusters.get(body.parent.entry.id).frame.setFromUnitVectors(spinAxis,body.parent.pole);
      move(body,time,frame);
    },
    filter(cutoff,group,ids){date=cutoff;series=group;eligible=ids;},
    scoreGroup(group){comparable=group;},
    count(){return visibleCount;},
    dispose(){
      for(const {dots,lanes} of clusters.values())for(const item of [dots,...lanes.values()]) {
        world.remove(item);item.geometry.dispose();item.material.dispose();
      }
      world.remove(focus);
      for(const item of [focus,core]){item.geometry.dispose();item.material.dispose();}
    },
  };
}
