import * as THREE from 'three';
import { orbitFor, recordHash, subjectOrbits, workDate, workTarget } from '../records.js';
import { moonPosition } from './ephemeris.js';
import { releaseModel } from './models.js';

const spinAxis=new THREE.Vector3(0,1,0);
const tiltAxis=new THREE.Vector3(1,0,0);
const lowerScore=new THREE.Color('#5491c4');
const upperScore=new THREE.Color('#efc284');
const neutral=new THREE.Color('#c4c7ce');
const hues=['#bcd1e4','#dec0a0','#c4cbd0','#c3ced8','#e4d1b7'].map((hex)=>new THREE.Color(hex));

export function createStudyMarkers(world,planets,records,models,requestFrame) {
  const bodies=new Map(),clusters=new Map();
  const marker=new THREE.Sphere(),point=new THREE.Vector3();
  const rotation=new THREE.Quaternion();
  const tint=new THREE.Color();
  const focus=new THREE.Group();
  const stoneMaterial=new THREE.MeshStandardMaterial({color:'#b3a99e',roughness:.96});
  const placeholder=new THREE.Mesh(new THREE.IcosahedronGeometry(.66,2),stoneMaterial);
  focus.add(placeholder);
  focus.visible=false;
  world.add(focus);
  let surface,surfaceRequest,disposed=false;
  function prefetchRock() {
    surfaceRequest ??= models.load('study-rock').then((model)=>{
      if(disposed){releaseModel(model);return;}
      model.traverse((object)=>{
        if(!object.isMesh)return;
        object.material.color.set('#bdb2a5');
        object.material.roughness=.94;
        object.material.metalness=0;
        object.material.emissive?.set(0x000000);
      });
      surface=model;
      focus.add(model);
      placeholder.visible=false;
      requestFrame();
    }).catch(()=>{surfaceRequest=undefined;});
  }

  for(const [subject,id] of subjectOrbits) {
    const parent=planets.get(id);
    const frame=new THREE.Quaternion();
    const entries=records.filter((record)=>record.subject===subject).map((record)=>({
      id:workTarget(record.id),parent,record,date:workDate(record),visible:false,
      position:new THREE.Vector3(),orbit:orbitFor(record,parent.entry.radius,parent.entry.rings),
      seed:recordHash(`shape:${record.id}`),color:hues[Math.floor(recordHash(record.orbitGroup)*hues.length)],
      glyph:record.kind==='真题' ? 1 : record.kind==='模拟题' ? 2 : 3,
    }));
    for(const entry of entries)bodies.set(entry.id,entry);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(entries.length*3),3));
    geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(entries.length*3),3));
    geometry.setAttribute('glyph',new THREE.BufferAttribute(new Float32Array(entries.length),1));
    const dots=new THREE.Points(geometry,new THREE.PointsMaterial({
      size:3,sizeAttenuation:false,vertexColors:true,transparent:true,opacity:.86,depthWrite:false,
    }));
    dots.material.onBeforeCompile=(shader)=>{
      shader.vertexShader=`attribute float glyph;\n varying float mark;\n${shader.vertexShader}`.replace('gl_PointSize = size;',
        'mark = glyph;\n gl_PointSize = size * (glyph > 2.5 ? 1.5 : glyph > .5 ? 1.20 : 1.);');
      shader.fragmentShader=`varying float mark;\n${shader.fragmentShader}`;
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
        `#include <alphatest_fragment>
        vec2 edge = abs(gl_PointCoord-.5);
        float shape = mark > 2.5 ? (edge.x+edge.y)*1.12 : mark > .5 && mark < 1.5 ? max(edge.x,edge.y)*1.17 : length(edge);
        diffuseColor.a *= 1.-smoothstep(.30,.52,shape);`);
    };
    dots.visible=false;
    dots.frustumCulled=false;
    world.add(dots);
    const lanes=new Map();
    const members=new Map();
    for(const {record} of entries) {
      members.set(record.orbitGroup,(members.get(record.orbitGroup) ?? 0)+1);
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
    const atlasLanes=[...members.keys()].sort((a,b)=>members.get(b)-members.get(a)).slice(0,2);
    clusters.set(id,{entries,parent,dots,lanes,frame,atlasLanes});
  }

  let date='',series='',visibleCount=0,eligible=null,comparable=null;
  function move(body,time,frame,spread=1) {
    moonPosition(body.orbit,time,body.position).applyQuaternion(frame).multiplyScalar(spread).add(body.parent.position);
  }

  function draw(time,active,show,localView,perspective,atlasBlend,highlighted) {
    const selected=bodies.get(active);
    visibleCount=0;
    focus.visible=Boolean(selected)&&show;
    for(const [id,{entries,parent,dots,lanes,frame,atlasLanes}] of clusters) {
      const near=id===active || selected?.parent===parent;
      const opacity=localView&&localView!==id ? 1-perspective : 1;
      const visible=show&&opacity>.001;
      frame.setFromUnitVectors(spinAxis,parent.pole);
      const spread=THREE.MathUtils.lerp(1,parent.group.scale.x*(parent.entry.rings?.65:.59),atlasBlend);
      const visibleLanes=new Set();
      let count=0;
      for(const item of entries) {
        const {record,position}=item;
        item.visible=visible && (!date || (item.date && item.date<=date)) && (item===selected || (!near && active!=='map') ||
          ((!series || record.orbitGroup===series) && (!eligible || eligible.has(record.id))));
        if(item.visible || item===selected)move(item,time,frame,spread);
        if(!item.visible)continue;
        visibleCount++;
        visibleLanes.add(record.orbitGroup);
        if(item===selected) {
          focus.position.copy(position);
          focus.scale.set(item.orbit.size*(.94+item.seed*.18),item.orbit.size*(.88+item.seed*.15),item.orbit.size);
          focus.rotation.set(.27+item.seed*.92,time*.065+item.seed*Math.PI*2,.12+item.seed*.35);
          continue;
        }
        tint.copy(comparable ? neutral : item.color);
        if(comparable && record.group===comparable && record.max && record.score!=null) {
          tint.copy(lowerScore).lerp(upperScore,THREE.MathUtils.clamp(record.score/record.max,0,1));
        }
        dots.geometry.attributes.position.setXYZ(count,position.x,position.y,position.z);
        dots.geometry.attributes.color.setXYZ(count,tint.r,tint.g,tint.b);
        dots.geometry.attributes.glyph.setX(count++,atlasBlend>.35 ? item.glyph : 0);
      }
      dots.visible=count>0;
      dots.material.size=near || highlighted===id ? 3.7 : 2.65;
      dots.material.opacity=.86*opacity;
      dots.geometry.setDrawRange(0,count);
      if(count){
        dots.geometry.attributes.position.needsUpdate=true;
        dots.geometry.attributes.color.needsUpdate=true;
        dots.geometry.attributes.glyph.needsUpdate=true;
      }
      for(const [name,line] of lanes) {
        const inAtlas=active==='map'&&atlasBlend>.15&&(series===name || atlasLanes.includes(name)) &&
          (!parent.entry.rings || highlighted===id || series===name);
        line.visible=(near || inAtlas) && show && visibleLanes.has(name);
        if(!line.visible)continue;
        const {orbit,basis}=line.userData;
        line.position.copy(parent.position);
        line.scale.setScalar(spread);
        line.quaternion.copy(frame).multiply(rotation.setFromAxisAngle(spinAxis,orbit.nodeRate*time))
          .multiply(basis).multiply(rotation.setFromAxisAngle(spinAxis,orbit.apsisRate*time));
        line.material.opacity=inAtlas ? (highlighted===id || series===name ? .28 : .105)*atlasBlend
          : series===name ? .31 : series ? .035 : .10;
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
      prefetchRock();
      const frame=clusters.get(body.parent.entry.id).frame.setFromUnitVectors(spinAxis,body.parent.pole);
      move(body,time,frame);
    },
    filter(cutoff,group,ids){date=cutoff;series=group;eligible=ids;},
    scoreGroup(group){comparable=group;},
    count(){return visibleCount;},
    hasDetail(){return Boolean(surface && focus.visible);},
    dispose(){
      disposed=true;
      for(const {dots,lanes} of clusters.values())for(const item of [dots,...lanes.values()]) {
        world.remove(item);item.geometry.dispose();item.material.dispose();
      }
      world.remove(focus);
      if(surface)releaseModel(surface);
      placeholder.geometry.dispose();stoneMaterial.dispose();
    },
  };
}
