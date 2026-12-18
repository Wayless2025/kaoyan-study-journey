import * as THREE from 'three';
import { learningRecord, orbitFor, recordHash, subjectOrbits, workDate, workTarget } from '../records.js';
import { moonPosition } from './ephemeris.js';
import { releaseModel } from './models.js';

const spinAxis=new THREE.Vector3(0,1,0);
const tiltAxis=new THREE.Vector3(1,0,0);
const lowerScore=new THREE.Color('#5491c4');
const upperScore=new THREE.Color('#efc284');
const neutral=new THREE.Color('#c4c7ce');
const hues=['#bcd1e4','#dec0a0','#c4cbd0','#c3ced8','#e4d1b7'].map((hex)=>new THREE.Color(hex));
const terrain={
  真题:{model:'study-rock',color:'#bcc2c5',roughness:.78,profile:[.99,.97,1.02]},
  模拟题:{model:'deimos',color:'#a7a099',roughness:.93,profile:[1.19,.79,.97]},
  错题集:{model:'study-rock',color:'#888e97',roughness:.97,profile:[1.06,.71,1.17]},
};

function appearance(record) {
  const seed=recordHash(`shape:${record.id}`);
  const surface=terrain[record.kind] ?? (learningRecord(record) ? null : terrain.真题);
  const axes=(surface?.profile ?? [1,1,1]).map((base,index)=>base*(.93+.14*recordHash(`${record.id}:axis:${index}`)));
  return {surface,axes,seed,spin:.034+.060*recordHash(`${record.id}:spin`)};
}

export function createStudyMarkers(world,planets,records,models,requestFrame) {
  const bodies=new Map(),clusters=new Map();
  const marker=new THREE.Sphere(),point=new THREE.Vector3();
  const rotation=new THREE.Quaternion();
  const tint=new THREE.Color();
  const focus=new THREE.Group();
  const stoneMaterial=new THREE.MeshStandardMaterial({color:'#b3a99e',roughness:.96});
  const placeholder=new THREE.Mesh(new THREE.IcosahedronGeometry(.66,2),stoneMaterial);
  const signalBody=new THREE.Mesh(new THREE.CylinderGeometry(.29,.41,.88,10),
    new THREE.MeshStandardMaterial({color:'#9ca6b3',metalness:.48,roughness:.55}));
  const signalRing=new THREE.Mesh(new THREE.TorusGeometry(.52,.04,6,32),
    new THREE.MeshStandardMaterial({color:'#e2c49b',emissive:'#a06228',emissiveIntensity:.24,metalness:.44,roughness:.46}));
  signalRing.rotation.x=Math.PI/2;
  const signal=new THREE.Group();
  signal.add(signalBody,signalRing);
  signal.visible=false;
  focus.add(placeholder,signal);
  focus.visible=false;
  world.add(focus);
  const surfaces=new Map(),requests=new Map();
  let focused=null, disposed=false;
  function prefetchRock(key) {
    if(!key || requests.has(key))return;
    const request=models.load(key).then((model)=>{
      if(disposed){releaseModel(model);return;}
      surfaces.set(key,model);
      model.visible=false;
      focus.add(model);
      focused=null;
      requestFrame();
    }).catch(()=>requests.delete(key));
    requests.set(key,request);
  }

  function showAppearance(item) {
    if(focused===item.id)return;
    focused=item.id;
    const {surface}=item.look;
    const model=surfaces.get(surface?.model);
    for(const current of surfaces.values())current.visible=current===model;
    signal.visible=!surface;
    placeholder.visible=Boolean(surface && !model);
    if(surface) {
      stoneMaterial.color.set(surface.color);
      model?.traverse((part)=>{
        if(!part.isMesh)return;
        for(const material of [].concat(part.material)) {
          material.color.set(surface.color);
          material.roughness=surface.roughness;
          material.metalness=0;
        }
      });
    }
  }

  for(const [subject,id] of subjectOrbits) {
    const parent=planets.get(id);
    const frame=new THREE.Quaternion();
    const entries=records.filter((record)=>record.subject===subject).map((record)=>({
      id:workTarget(record.id),parent,record,date:workDate(record),visible:false,
      position:new THREE.Vector3(),orbit:orbitFor(record,parent.entry.radius,parent.entry.rings),
      look:appearance(record),color:hues[Math.floor(recordHash(record.orbitGroup)*hues.length)],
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
        'mark = glyph;\n gl_PointSize = size * (glyph < -.5 ? 4.8 : glyph > 2.5 ? 1.5 : glyph > .5 ? 1.20 : 1.);');
      shader.fragmentShader=`varying float mark;\n${shader.fragmentShader}`;
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
        `#include <alphatest_fragment>
        vec2 edge = abs(gl_PointCoord-.5);
        float shape = mark > 2.5 ? (edge.x+edge.y)*1.12 : mark > .5 && mark < 1.5 ? max(edge.x,edge.y)*1.17 : length(edge);
        if(mark<-.5) {
          float r=length(edge);
          float circle=1.-smoothstep(.023,.084,abs(r-.395));
          diffuseColor=vec4(1.,.848,.618,max(circle,.98-smoothstep(.08,.155,r)));
        } else diffuseColor.a *= 1.-smoothstep(.30,.52,shape);`);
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
        new THREE.LineBasicMaterial({color:hues[Math.floor(recordHash(record.orbitGroup)*hues.length)],transparent:true,opacity:.09,depthWrite:false}));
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

  function draw(time,active,show,localView,perspective,atlasBlend,highlighted,visibility=1) {
    const selected=bodies.get(active);
    const hovered=bodies.get(highlighted);
    visibleCount=0;
    focus.visible=Boolean(selected)&&show;
    for(const [id,{entries,parent,dots,lanes,frame,atlasLanes}] of clusters) {
      const near=id===active || selected?.parent===parent;
      const opacity=visibility*(localView&&localView!==id ? 1-perspective : 1);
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
          showAppearance(item);
          const {axes,seed,spin}=item.look;
          focus.position.copy(position);
          focus.scale.set(...axes).multiplyScalar(item.orbit.size);
          focus.rotation.set(.27+seed*.92,time*spin+seed*Math.PI*2,.12+seed*.35);
          continue;
        }
        tint.copy(comparable ? neutral : item.color);
        if(comparable && record.group===comparable && record.max && record.score!=null) {
          tint.copy(lowerScore).lerp(upperScore,THREE.MathUtils.clamp(record.score/record.max,0,1));
        }
        dots.geometry.attributes.position.setXYZ(count,position.x,position.y,position.z);
        dots.geometry.attributes.color.setXYZ(count,tint.r,tint.g,tint.b);
        dots.geometry.attributes.glyph.setX(count++,item===hovered ? -1 : atlasBlend>.35 ? item.glyph : 0);
      }
      dots.visible=count>0;
      dots.material.size=near || highlighted===id ? 3.7 : 2.65;
      const inspected=near || highlighted===id || hovered?.parent===parent;
      dots.material.opacity=(inspected ? .91 : .59-.30*atlasBlend)*opacity;
      dots.geometry.setDrawRange(0,count);
      if(count){
        dots.geometry.attributes.position.needsUpdate=true;
        dots.geometry.attributes.color.needsUpdate=true;
        dots.geometry.attributes.glyph.needsUpdate=true;
      }
      for(const [name,line] of lanes) {
        const prominent=atlasLanes.includes(name);
        const inspected=(highlighted===id&&prominent) || (hovered?.parent===parent&&hovered.record.orbitGroup===name);
        const inAtlas=active==='map'&&atlasBlend>.15&&(inspected || series===name);
        const emphasized=inspected || series===name || selected?.record.orbitGroup===name;
        line.visible=((near&&emphasized) || inAtlas) && show && visibleLanes.has(name);
        if(!line.visible)continue;
        const {orbit,basis}=line.userData;
        line.position.copy(parent.position);
        line.scale.setScalar(spread);
        line.quaternion.copy(frame).multiply(rotation.setFromAxisAngle(spinAxis,orbit.nodeRate*time))
          .multiply(basis).multiply(rotation.setFromAxisAngle(spinAxis,orbit.apsisRate*time));
        line.material.opacity=inAtlas ? .24*atlasBlend : series===name ? .29 : .19;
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
      prefetchRock(body.look.surface?.model);
      const frame=clusters.get(body.parent.entry.id).frame.setFromUnitVectors(spinAxis,body.parent.pole);
      move(body,time,frame);
    },
    filter(cutoff,group,ids){date=cutoff;series=group;eligible=ids;},
    scoreGroup(group){comparable=group;},
    count(){return visibleCount;},
    hasDetail(){return focus.visible && [signal,...surfaces.values()].some((object)=>object.visible);},
    dispose(){
      disposed=true;
      for(const {dots,lanes} of clusters.values())for(const item of [dots,...lanes.values()]) {
        world.remove(item);item.geometry.dispose();item.material.dispose();
      }
      world.remove(focus);
      for(const surface of surfaces.values())releaseModel(surface);
      releaseModel(signal);
      placeholder.geometry.dispose();stoneMaterial.dispose();
    },
  };
}
