import * as THREE from 'three';
import { orbitFor, subjectOrbits, workDate, workTarget } from '../records.js';

const palette = [0x9fa9b2,0xc6ad96,0x878480];
const spinAxis = new THREE.Vector3(.4,.85,.31).normalize();

function stone(shape, close=false) {
  const geometry = close ? new THREE.SphereGeometry(1,112,64) : new THREE.IcosahedronGeometry(1,1);
  const positions = geometry.attributes.position;
  const dust = new THREE.Color();
  const colors = [];
  for (let i=0; i<positions.count; i++) {
    const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i);
    const ridge=Math.sin(9*x+shape*3)*Math.cos(7*z+4*y);
    const crater=Math.max(0,1-Math.hypot(x-.37,y+.36,z-.8)*2.4);
    const basin=Math.max(0,1-Math.hypot(x+.7,y-.65,z+.28)*3.7);
    const gravel=Math.sin(23*x+21*y)*Math.cos(19*z-13*y);
    const height=1+.068*ridge+.019*gravel-.18*crater*crater-.14*basin*basin;
    positions.setXYZ(i,x*height*(1.09+shape*.07),y*height,z*height*(1-shape*.08));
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
    const material=new THREE.MeshLambertMaterial({color:new THREE.Color(color).lerp(new THREE.Color(0xffffff),.65),vertexColors:true});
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
  function loadClose(index) {
    if(loaded.has(index)) return;
    loaded.add(index);
    const material=closeMaterials[index];
    textures.get(index===2 ? 'mars' : 'mercury').then((map)=>{
      material.map=map;material.needsUpdate=true;redraw();
    }).catch(()=>{});
  }
  const dummy=new THREE.Object3D();
  const marker=new THREE.Sphere();
  const hitPoint=new THREE.Vector3();

  for (const [subject,id] of subjectOrbits) {
    const parent=planets.get(id);
    const entries=records.filter((record)=>record.subject===subject).map((record)=>({
      id:workTarget(record.id), parent, record, date:workDate(record), position:new THREE.Vector3(),
      orbit:orbitFor(record,parent.entry.radius,parent.entry.rings),
    }));
    for (const body of entries) bodies.set(body.id,body);
    const meshes=materials.map((material,shape)=>{
      const matching=entries.filter((body)=>body.orbit.shape===shape);
      const display=new THREE.InstancedMesh(far[shape],material,matching.length);
      display.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      display.frustumCulled=false;
      world.add(display);
      return {display, matching, shape};
    });
    clusters.set(id,{entries,meshes});
  }

  let date='', group='', visibleCount=0;
  let eligible=null;
  const bandPoints=new Float32Array(65*3);
  const bandGeometry=new THREE.BufferGeometry();
  bandGeometry.setAttribute('position',new THREE.BufferAttribute(bandPoints,3));
  const band=new THREE.Line(bandGeometry,new THREE.LineBasicMaterial({color:0xacc3da,transparent:true,opacity:.32}));
  band.frustumCulled=false;
  world.add(band);

  function draw(time, active, show) {
    const selected=bodies.get(active);
    visibleCount=0;
    focus.visible=Boolean(selected) && show;
    band.visible=false;
    for (const [id,{meshes}] of clusters) {
      const close=id===active || selected?.parent.entry.id===id;
      for (const {display,matching,shape} of meshes) {
        let count=0;
        for (const body of matching) {
          const {orbit,parent}=body;
          const angle=orbit.phase+time*(.0035+orbit.spin*.012);
          const across=Math.sin(angle)*orbit.radius;
          body.position.set(Math.cos(angle)*orbit.radius, across*Math.sin(orbit.tilt), across*Math.cos(orbit.tilt)*.84).add(parent.position);
          body.visible=show && (!date || (body.date && body.date<=date)) && (body===selected || !close ||
            ((!group || body.record.orbitGroup===group) && (!eligible || eligible.has(body.record.id))));
          if (!body.visible) continue;
          visibleCount++;
          const rotation=time*orbit.spin+orbit.phase;
          if (body===selected) {
            loadClose(shape);
            focus.geometry=near[shape];
            focus.material=closeMaterials[shape];
            focus.position.copy(body.position);
            focus.quaternion.setFromAxisAngle(spinAxis,rotation);
            focus.scale.setScalar(orbit.size);
            continue;
          }
          dummy.position.copy(body.position);
          dummy.quaternion.setFromAxisAngle(spinAxis,rotation);
          dummy.scale.setScalar(orbit.size * (close ? 1 : 1.24));
          dummy.updateMatrix();
          display.setMatrixAt(count++,dummy.matrix);
        }
        display.visible=count>0;
        display.count=count;
        if (count) display.instanceMatrix.needsUpdate=true;
      }
      if (id===active && group) {
        const selectedGroup=clusters.get(id).entries.filter((body)=>body.record.orbitGroup===group);
        if (selectedGroup.some((body)=>body.visible)) {
          const radius=selectedGroup.reduce((total,body)=>total+body.orbit.radius,0)/selectedGroup.length;
          const tilt=selectedGroup.reduce((total,body)=>total+body.orbit.tilt,0)/selectedGroup.length;
          const center=selectedGroup[0].parent.position;
          for(let index=0;index<65;index++) {
            const angle=index*Math.PI/32;
            const depth=Math.sin(angle)*radius;
            bandGeometry.attributes.position.setXYZ(index,center.x+Math.cos(angle)*radius,
              center.y+depth*Math.sin(tilt),center.z+depth*Math.cos(tilt)*.84);
          }
          bandGeometry.attributes.position.needsUpdate=true;
          band.visible=true;
        }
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

  draw(0,'home',false);
  return {bodies, draw, pick,
    lightNear(camera) {
      relayLight.intensity=focus.visible ? .76 : 0;
      if(focus.visible) relayLight.position.copy(camera.position).add(new THREE.Vector3(-.6,.8,.5));
    },
    filter(cutoff, series, ids) { date=cutoff; group=series; eligible=ids; },
    count() {return visibleCount;},
    dispose() {
      for (const {meshes} of clusters.values()) for (const {display} of meshes) {
        world.remove(display); display.dispose();
      }
      world.remove(focus,light,ambient,relayLight,band);
      for (const asset of [...near,...far,...materials,...closeMaterials,bandGeometry,band.material]) asset.dispose();
    },
  };
}
