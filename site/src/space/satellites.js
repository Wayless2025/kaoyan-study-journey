import * as THREE from 'three';
import { orbitFor, subjectOrbits, workDate, workTarget } from '../records.js';
import { eclipseLight, moonPosition } from './ephemeris.js';

const palette = [0xabb0b5,0xc4d0db,0x83817b,0xc1b5a1];
const spinAxis = new THREE.Vector3(0,1,0);
const tiltAxis = new THREE.Vector3(1,0,0);
const pointColors=palette.map((color)=>new THREE.Color(color).lerp(new THREE.Color(0xffffff),.20));
const lowerScore=new THREE.Color('#5491c4');
const upperScore=new THREE.Color('#efc284');
const naturalColor=new THREE.Color(0xffffff);

function stone(shape, close=false) {
  const geometry = close ? new THREE.SphereGeometry(1,112,64) : new THREE.SphereGeometry(1,18,12);
  const positions = geometry.attributes.position;
  const dust = new THREE.Color();
  const colors = [];
  for (let i=0; i<positions.count; i++) {
    const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i);
    const ridge=Math.sin(9*x+shape*3)*Math.cos(7*z+4*y);
    const crater=Math.max(0,1-Math.hypot(x-.37,y+.36,z-.8)*2.4);
    const basin=Math.max(0,1-Math.hypot(x+.7,y-.65,z+.28)*3.7);
    const gravel=Math.sin(23*x+21*y)*Math.cos(19*z-13*y);
    const rim=Math.exp(-Math.pow((Math.hypot(x-.37,y+.36,z-.8)-.34)*18,2));
    const rough=shape===1 ? .48 : shape===2 ? 1.3 : .7;
    const height=1+rough*(.052*ridge+.012*gravel)-.22*crater*crater-.16*basin*basin+.023*rim;
    positions.setXYZ(i,x*height*(shape===2 ? 1.22 : 1.045),y*height,z*height*(shape===2 ? .82 : 1.01));
    dust.setScalar(.74+.18*ridge+.045*gravel-.18*crater-.14*basin);
    colors.push(dust.r,dust.g,dust.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createSatellites(world, planets, records, textures, redraw) {
  const bodies=new Map();
  const clusters=new Map();
  const origin=planets.get('exam').position;
  const light=new THREE.PointLight(0xffe0b7,2.4,0,0);
  light.position.copy(origin);
  const ambient=new THREE.HemisphereLight(0xd3e2f5,0x8d8191,.53);
  const relayLight=new THREE.PointLight(0xb5c6df,0,0,0);
  world.add(light,ambient,relayLight);

  const materials=palette.map((color)=>new THREE.MeshLambertMaterial({color,vertexColors:true}));
  const closeMaterials=palette.map((color)=>{
    const material=new THREE.MeshStandardMaterial({color:new THREE.Color(color).lerp(new THREE.Color(0xffffff),.65),
      vertexColors:true,roughness:.94,metalness:0});
    material.onBeforeCompile=(shader)=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\nfloat dust = dot(diffuseColor.rgb,vec3(.25,.63,.12)); diffuseColor.rgb = mix(diffuseColor.rgb,vec3(dust),.54);');
    };
    return material;
  });
  const near=palette.map((_,index)=>stone(index,true));
  const far=palette.map((_,index)=>stone(index));
  const focus=new THREE.Mesh(near[0],closeMaterials[0]);
  focus.visible=false;
  world.add(focus);
  const loaded=new Set();
  let texturedClusters=false;
  function loadClusters() {
    if(texturedClusters) return;
    texturedClusters=true;
    for(const [index,texture] of ['moon-orbit','enceladus-orbit','mercury-low','moon-orbit'].entries()) {
      textures.get(texture).then((map)=>{
        materials[index].map=map;
        materials[index].needsUpdate=true;
        redraw();
      }).catch(()=>{});
    }
  }

  function loadClose(index) {
    if(loaded.has(index)) return;
    loaded.add(index);
    const material=closeMaterials[index];
    textures.get(['moon-lroc','enceladus','mercury','moon-lroc'][index]).then((map)=>{
      material.map=map;material.needsUpdate=true;redraw();
    }).catch(()=>{});
    if(index===0 || index===3) textures.get('moon-lola-normal',false).then((normalMap)=>{
      material.normalMap=normalMap;material.needsUpdate=true;redraw();
    }).catch(()=>{});
  }
  const dummy=new THREE.Object3D();
  const marker=new THREE.Sphere();
  const hitPoint=new THREE.Vector3();
  const solarDirection=new THREE.Vector3();
  const planetDirection=new THREE.Vector3();
  const phaseRotation=new THREE.Quaternion();

  function orbitBasis(orbit) {
    return new THREE.Quaternion().setFromAxisAngle(spinAxis,orbit.node)
      .multiply(phaseRotation.setFromAxisAngle(tiltAxis,orbit.tilt));
  }

  function orient(target, body, frame, time, rotation=0) {
    const {orbit,orientation}=body;
    target.copy(frame)
      .multiply(phaseRotation.setFromAxisAngle(spinAxis,orbit.nodeRate*time))
      .multiply(orientation)
      .multiply(phaseRotation.setFromAxisAngle(spinAxis,rotation+orbit.apsisRate*time));
  }

  for (const [subject,id] of subjectOrbits) {
    const parent=planets.get(id);
    const frame=new THREE.Quaternion();
    const entries=records.filter((record)=>record.subject===subject).map((record)=>{
      const orbit=orbitFor(record,parent.entry.radius,parent.entry.rings);
      return {id:workTarget(record.id),parent,record,date:workDate(record),position:new THREE.Vector3(),orbit,orientation:orbitBasis(orbit)};
    });
    for (const body of entries) bodies.set(body.id,body);
    const meshes=materials.map((material,shape)=>{
      const matching=entries.filter((body)=>body.orbit.shape===shape);
      const display=new THREE.InstancedMesh(far[shape],material,matching.length);
      display.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if(matching.length) display.setColorAt(matching.length-1,naturalColor);
      display.frustumCulled=false;
      world.add(display);
      return {display, matching, shape};
    });
    const glowGeometry=new THREE.BufferGeometry();
    glowGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(entries.length*3),3));
    glowGeometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(entries.length*3),3));
    const dots=new THREE.Points(glowGeometry,new THREE.PointsMaterial({size:1.5,sizeAttenuation:false,vertexColors:true,transparent:true,opacity:.87,depthWrite:false}));
    dots.frustumCulled=false;
    world.add(dots);
    const lanes=new Map();
    for (const body of entries) {
      if (lanes.has(body.record.orbitGroup)) continue;
      const orbit=orbitFor(body.record,parent.entry.radius,parent.entry.rings,true);
      const plane={...orbit,phase:0,node:0,tilt:0};
      const points=Array.from({length:101},(_,i)=>moonPosition(plane,orbit.periodDays*i/100,new THREE.Vector3(),0));
      const lane=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({color:0x98b1cf,transparent:true,opacity:.09,depthWrite:false}));
      lane.userData={orbit,orientation:orbitBasis(orbit)};
      lane.visible=false;
      lanes.set(body.record.orbitGroup,lane);
      world.add(lane);
    }
    clusters.set(id,{entries,meshes,dots,lanes,frame});
  }

  let date='', group='', visibleCount=0;
  let eligible=null;
  let comparable;
  const tint=new THREE.Color();
  const closeTint=closeMaterials.map(({color})=>color.clone());
  let observing=null;

  function move(body, time, frame) {
    moonPosition(body.orbit,time,body.position).applyQuaternion(frame).add(body.parent.position);
  }

  function daylight(body, starRadius) {
    const {parent,position}=body;
    planetDirection.copy(parent.position).sub(position);
    const size=Math.asin(Math.min(.99,parent.entry.radius/planetDirection.length()));
    const angular=planetDirection.angleTo(solarDirection);
    return eclipseLight(angular,size,starRadius);
  }

  function draw(time, active, show, economy=false, localView=null, perspective=0) {
    const selected=bodies.get(active);
    observing=selected;
    const litParent=selected?.parent ?? planets.get(active);
    light.intensity=2.4*(litParent?.globe.material.uniforms?.sunlightGain?.value ?? 1);
    if(show && !economy && (selected || clusters.has(active))) loadClusters();
    visibleCount=0;
    focus.visible=Boolean(selected) && show;
    for (const [id,{entries,meshes,dots,lanes,frame}] of clusters) {
      const parent=planets.get(id);
      const close=id===active || selected?.parent.entry.id===id;
      const pointsOnly=!close || economy;
      const opacity=localView && localView!==id ? 1-perspective : 1;
      const visibleCluster=show && opacity>.001;
      frame.setFromUnitVectors(spinAxis,parent.pole);
      const starRadius=parent.globe.material.uniforms.solarDisc.value;
      if(close) solarDirection.copy(origin).sub(parent.position).normalize();
      let pointCount=0;
      for (const {display,matching,shape} of meshes) {
        let count=0;
        for (const body of matching) {
          body.visible=visibleCluster && (!date || (body.date && body.date<=date)) && (body===selected || !close ||
            ((!group || body.record.orbitGroup===group) && (!eligible || eligible.has(body.record.id))));
          if (body.visible || body===selected) move(body,time,frame);
          if (!body.visible) continue;
          const {orbit}=body;
          visibleCount++;
          const rated=comparable && comparable===body.record.group && body.record.max && body.record.score!=null;
          if(rated) tint.copy(lowerScore).lerp(upperScore,THREE.MathUtils.clamp(body.record.score/body.record.max,0,1));
          const lightFraction=close ? daylight(body,starRadius) : 1;
          if (body===selected) {
            const rotation=time/orbit.periodDays*Math.PI*2+orbit.phase;
            loadClose(shape);
            focus.geometry=near[shape];
            focus.material=closeMaterials[shape];
            focus.material.color.copy(closeTint[shape]).multiplyScalar(.23+.77*lightFraction);
            focus.position.copy(body.position);
            orient(focus.quaternion,body,frame,time,rotation);
            focus.scale.setScalar(orbit.size);
            continue;
          }
          if (pointsOnly) {
            dots.geometry.attributes.position.setXYZ(pointCount,body.position.x,body.position.y,body.position.z);
            if(!rated) tint.copy(pointColors[shape]);
            tint.multiplyScalar(.24+.76*lightFraction);
            dots.geometry.attributes.color.setXYZ(pointCount++,tint.r,tint.g,tint.b);
            continue;
          }
          const rotation=time/orbit.periodDays*Math.PI*2+orbit.phase;
          dummy.position.copy(body.position);
          orient(dummy.quaternion,body,frame,time,rotation);
          dummy.scale.setScalar(orbit.size * (close ? 1 : 1.24));
          dummy.updateMatrix();
          if(!rated) tint.copy(naturalColor);
          display.setColorAt(count,tint.multiplyScalar(.24+.76*lightFraction));
          display.setMatrixAt(count++,dummy.matrix);
        }
        display.visible=count>0;
        display.count=count;
        if (count) {display.instanceMatrix.needsUpdate=true;display.instanceColor.needsUpdate=true;}
      }
      dots.visible=pointCount>0;
      dots.material.size=close ? 2 : 1.5;
      dots.material.opacity=.87*opacity;
      dots.geometry.setDrawRange(0,pointCount);
      if(pointCount) {
        dots.geometry.attributes.position.needsUpdate=true;
        dots.geometry.attributes.color.needsUpdate=true;
      }
      for (const [name,line] of lanes) {
        line.visible=id===active && show && entries.some((body)=>body.date && (!date || body.date<=date) && body.record.orbitGroup===name);
        if(!line.visible) continue;
        line.position.copy(parent.position);
        orient(line.quaternion,line.userData,frame,time);
        line.material.opacity=group===name ? .44 : group ? .035 : .095;
      }
    }
  }

  function pick(ray, parent, radius, closerThan) {
    let best=null;
    for (const item of clusters.get(parent)?.entries ?? []) {
      if (!item.visible) continue;
      marker.set(item.position, Math.max(item.orbit.size, radius));
      if (!ray.intersectSphere(marker,hitPoint)) continue;
      const distance=ray.origin.distanceTo(hitPoint);
      if (distance<closerThan) { best=item.id; closerThan=distance; }
    }
    return best;
  }

  function illuminate(active, body) {
    if(!body?.entry.subject) return;
    const uniforms=body.globe.material.uniforms;
    uniforms.casterCount.value=0;
    if(!active) return;
    const cluster=clusters.get(body.entry.id);
    const angularRadius=uniforms.solarDisc.value;
    solarDirection.copy(origin).sub(body.position).normalize();
    for(const moon of cluster.entries) {
      if(!moon.visible) continue;
      planetDirection.copy(moon.position).sub(body.position);
      const axial=planetDirection.dot(solarDirection);
      if(axial<=0) continue;
      const radial=planetDirection.addScaledVector(solarDirection,-axial).length();
      if(radial>body.entry.radius+moon.orbit.shadowRadius+angularRadius*axial) continue;
      const slot=uniforms.casterCount.value++;
      uniforms.satelliteShadow.value[slot].set(moon.position.x,moon.position.y,moon.position.z,moon.orbit.shadowRadius);
      if(slot===3) break;
    }
  }

  draw(0,'home',false);
  return {bodies, draw, pick, illuminate,
    locate(id,time) {
      const body=bodies.get(id);
      if(!body)return;
      const frame=clusters.get(body.parent.entry.id).frame.setFromUnitVectors(spinAxis,body.parent.pole);
      move(body,time,frame);
    },
    lightNear() {
      relayLight.intensity=focus.visible ? .54 : 0;
      if(focus.visible && observing) relayLight.position.copy(observing.parent.position);
    },
    filter(cutoff, series, ids) { date=cutoff; group=series; eligible=ids; },
    scoreGroup(group) {comparable=group;},
    count() {return visibleCount;},
    dispose() {
      for (const {meshes,dots,lanes} of clusters.values()) {
        for (const {display} of meshes) { world.remove(display); display.dispose(); }
        for (const item of [dots,...lanes.values()]) {
          world.remove(item);item.geometry.dispose();item.material.dispose();
        }
      }
      world.remove(focus,light,ambient,relayLight);
      for (const asset of [...near,...far,...materials,...closeMaterials]) asset.dispose();
    },
  };
}
