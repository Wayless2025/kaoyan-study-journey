import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { astronomicalUnitKm, chartUnitsPerAU, eclipseLight, obliquity, physicalBodies, rotationAngles } from './ephemeris.js';
import { alignSphere } from './frames.js';
import { createMoon } from './lunar.js';
import { createTitanHaze } from './titan-haze.js';
import { releaseModel } from './models.js';

export const observedCatalog=[
  {id:'moon', parent:'english', name:'月球', radius:1737.4, period:27.32*24},
  {id:'iss', parent:'english', name:'国际空间站', artificial:true, period:1.55},
  {id:'hubble', parent:'english', name:'哈勃空间望远镜', artificial:true, period:93.97/60},
  {id:'bepi', parent:'math', name:'贝皮科伦坡号', artificial:true, period:9},
  {id:'phobos', parent:'politics', name:'火卫一', radius:11.1, shape:[1.22,.84,.90], period:7.65},
  {id:'deimos', parent:'politics', name:'火卫二', radius:6.2, shape:[1.25,.84,.98], period:30.3},
  {id:'mro', parent:'politics', name:'火星勘测轨道飞行器', artificial:true, period:1.88},
  {id:'mimas', parent:'computing', name:'土卫一', radius:198.2, period:22.6},
  {id:'enceladus', parent:'computing', name:'土卫二', radius:252.1, texture:'enceladus', period:32.9},
  {id:'titan', parent:'computing', name:'土卫六', radius:2574.7, period:382.7},
];

const cos=Math.cos(obliquity),sin=Math.sin(obliquity);
const earthEquator=physicalBodies.english.radiusKm;
const earthPole=earthEquator*(1-1/298.257223563);
const eccentricity=1-(earthPole/earthEquator)**2;

export function earthFootprint(point) {
  const longitude=Math.atan2(-point.z,point.x);
  const horizontal=Math.hypot(point.x,point.z);
  const theta=Math.atan2(point.y*earthEquator,horizontal*earthPole);
  const latitude=Math.atan2(point.y+eccentricity/(1-eccentricity)*earthPole*Math.sin(theta)**3,
    horizontal-eccentricity*earthEquator*Math.cos(theta)**3);
  const radius=Math.cos(latitude);
  return point.set(radius*Math.cos(longitude),Math.sin(latitude),-radius*Math.sin(longitude));
}
function inertialFrame(series,vector,x,y,z) {
  if(series.frame==='equatorial')vector.set(x,z*cos-y*sin,-y*cos-z*sin);
  else vector.set(x,z,-y);
}

export function interpolateObserved(series, stamp, vector, velocity) {
  if(!series)return false;
  const rows=series.rows;
  if(!Number.isFinite(stamp) || !rows || rows.length<2)return false;
  if(stamp<rows[0][0] || stamp>rows.at(-1)[0])return false;
  let left=0,right=rows.length-1;
  while(right-left>1) {
    const mid=(left+right)>>1;
    if(stamp<rows[mid][0])right=mid;
    else left=mid;
  }
  const start=rows[left],end=rows[right];
  const span=end[0]-start[0];
  if(span<=0 || (start[7]!==end[7] && stamp!==start[0] && stamp!==end[0]))return false;
  const t=(stamp-start[0])/span;
  const a=(1+2*t)*(1-t)**2,b=t*(1-t)**2,c=t*t*(3-2*t),d=t*t*(t-1);
  const coordinate=(axis)=>a*start[axis]+b*span*start[axis+3]+c*end[axis]+d*span*end[axis+3];
  inertialFrame(series,vector,coordinate(1),coordinate(2),coordinate(3));
  if(velocity) {
    // Derivative of the same Hermite curve, in km/s. No forward difference
    // beyond a maneuver boundary, even at the last available sample.
    const slope=6*t*(1-t)/span;
    const rate=axis=>slope*(end[axis]-start[axis])+
      (1-4*t+3*t*t)*start[axis+3]+(3*t*t-2*t)*end[axis+3];
    inertialFrame(series,velocity,rate(1),rate(2),rate(3));
  }
  return true;
}

export function lunarAppearance(series,stamp,earth) {
  const moon=new THREE.Vector3();
  if(!interpolateObserved(series,stamp,moon))return null;
  const sun=new THREE.Vector3(earth.x,earth.y,earth.z).multiplyScalar(-astronomicalUnitKm).sub(moon);
  const phase=THREE.MathUtils.clamp((1-moon.dot(sun)/moon.length()/sun.length())/2,0,1);
  return {phase,waxing:sun.z*moon.x>sun.x*moon.z};
}

function spacecraft(id) {
  const group=new THREE.Group();
  const metal=new THREE.MeshStandardMaterial({color:'#dbd8d2',roughness:.63,metalness:.35});
  const foil=new THREE.MeshStandardMaterial({color:'#bc9564',roughness:.49,metalness:.35});
  const panels=new THREE.MeshStandardMaterial({color:'#263d5e',roughness:.82,side:THREE.DoubleSide});
  function box(mat,x,y,z,dx,dy,dz) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(x,y,z),mat);
    mesh.position.set(dx,dy,dz);
    group.add(mesh);
  }
  function cylinder(radius,length,x,y,z) {
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,length,16),metal);
    mesh.rotation.x=Math.PI/2;
    mesh.position.set(x,y,z);
    group.add(mesh);
  }
  if(id==='iss') {
    box(metal,2.03,.075,.075,0,0,0);
    cylinder(.18,.85,0,0,0);
    cylinder(.126,.44,-.28,0,.1);
    cylinder(.12,.54,.27,0,-.12);
    cylinder(.1,.57,0,0,.52);
    for(const side of [-1,1]) {
      for(const section of [.57,.92]) {
        for(const bank of [-1,1]) {
          const x=side*section,z=bank*.28;
          box(panels,.20,.023,.53,x,0,z);
          for(const line of [-.066,0,.066])box(foil,.006,.025,.53,x+line,0,z);
        }
      }
    }
  } else if(id==='hubble') {
    cylinder(.245,1.03,0,0,.03);
    cylinder(.22,.30,0,0,.55);
    const top=new THREE.Mesh(new THREE.CircleGeometry(.183,24),panels);
    top.position.z=.707;
    group.add(top);
    for(const side of [-1,1]) {
      box(metal,.20,.035,.035,side*.31,0,-.06);
      box(panels,.47,.026,.38,side*.62,0,-.06);
      box(foil,.014,.027,.39,side*.62,0,-.06);
    }
  } else if(id==='bepi') {
    const blanket=new THREE.MeshStandardMaterial({color:'#dfdace',roughness:.86,metalness:.18,side:THREE.DoubleSide});
    box(blanket,.58,.40,.49,0,0,0);
    box(foil,.49,.045,.43,0,-.20,0);
    box(metal,.12,.06,.34,.12,.15,.25);
    const sunshield=new THREE.Mesh(new THREE.CylinderGeometry(.28,.232,.33,20,1,true),blanket);
    sunshield.position.y=.33;
    group.add(sunshield);
    const mio=new THREE.Mesh(new THREE.CylinderGeometry(.225,.225,.17,8),panels);
    mio.position.y=.386;
    group.add(mio);
    const silverDeck=new THREE.Mesh(new THREE.CylinderGeometry(.224,.224,.025,8),metal);
    silverDeck.position.y=.476;
    group.add(silverDeck);
    box(metal,.31,.034,.038,.40,0,0);
    for(const x of [.77,1.31,1.85]) {
      box(metal,.53,.017,.32,x,0,0);
      for(const lane of [-.116,-.038,.038,.116])box(panels,.512,.018,.067,x,.012,lane);
      for(const brace of [-.17,0,.17])box(foil,.007,.020,.31,x+brace,.012,0);
    }
    box(metal,.61,.018,.018,-.56,-.06,-.20);
    box(foil,.064,.033,.038,-.86,-.06,-.20);
    const dish=new THREE.Mesh(new THREE.SphereGeometry(.16,24,12,0,Math.PI*2,0,Math.PI*.46),metal);
    dish.scale.y=.27;
    dish.rotation.z=.56;
    dish.position.set(-.34,-.016,.18);
    group.add(dish);
  } else {
    box(foil,.53,.42,.52,0,0,0);
    for(const side of [-1,1]) {
      box(metal,.23,.04,.04,side*.32,0,0);
      box(panels,.64,.022,.26,side*.75,0,0);
      for(const line of [-1,0,1])box(metal,.007,.026,.26,side*.75+line*.16,0,0);
    }
    const dish=new THREE.Mesh(new THREE.SphereGeometry(.27,20,10,0,Math.PI*2,0,Math.PI*.48),metal);
    dish.scale.y=.27;
    dish.position.set(0,.33,0);
    group.add(dish);
  }
  const byMaterial=new Map();
  for(const mesh of group.children) {
    mesh.updateMatrix();
    mesh.geometry.applyMatrix4(mesh.matrix);
    const batch=byMaterial.get(mesh.material) ?? [];
    batch.push(mesh.geometry);
    byMaterial.set(mesh.material,batch);
  }
  group.clear();
  for(const [material,batch] of byMaterial) {
    const geometry=batch.length>1 ? mergeGeometries(batch) : batch[0];
    if(batch.length>1)for(const original of batch)original.dispose();
    group.add(new THREE.Mesh(geometry,material));
  }
  return group;
}

export function createObservedOrbits(world, planets, assets, redraw, terrestrialFrame, models) {
  const entries=new Map();
  const sphere=new THREE.SphereGeometry(1,48,30);
  const moon=createMoon(assets,redraw);
  const vector=new THREE.Vector3(), previous=new THREE.Vector3();
  const solarDirection=new THREE.Vector3(),velocity=new THREE.Vector3();
  const sunRay=new THREE.Vector3(), penumbraNormal=new THREE.Vector3();
  const subjects=[...planets.values()].filter(({entry})=>entry.subject);
  const ground=new THREE.Group();
  const groundFrame=new THREE.Quaternion();
  const groundLine=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({
    color:'#bedafb',transparent:true,opacity:.61,depthWrite:false,
  }));
  groundLine.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(97*3),3));
  groundLine.frustumCulled=false;
  groundLine.renderOrder=6;
  const subpoint=new THREE.Mesh(new THREE.RingGeometry(.006,.010,24),new THREE.MeshBasicMaterial({color:'#e2f2ff',side:THREE.DoubleSide}));
  const ringNormal=new THREE.Vector3(0,0,1);
  ground.add(groundLine,subpoint);
  ground.visible=false;
  world.add(ground);
  let groundSource;
  let trajectories, request, lunarArchive, lunarRequest;
  const lifetime=new AbortController();
  let disposed=false;
  function load() {
    if(request)return request;
    const timeout=AbortSignal.timeout(15000);
    const signal=AbortSignal.any ? AbortSignal.any([lifetime.signal,timeout]) : timeout;
    request=fetch('./assets/observation/orbits.json',{signal,cache:'no-cache'})
      .then((response)=>{if(!response.ok)throw Error('Ephemeris unavailable');return response.json();})
      .then(({bodies})=>{
        if(disposed || !bodies?.moon?.rows?.length)return false;
        trajectories=bodies;
        redraw();
        return true;
      })
      .catch(()=>false)
      .finally(()=>{request=undefined;});
    return request;
  }
  async function loadLunarArchive(stamp) {
    if(!lunarArchive) {
      lunarRequest??=fetch('./assets/observation/lunar-journal.json',{signal:lifetime.signal})
        .then(response=>response.ok ? response.json() : null)
        .catch(()=>null).finally(()=>{lunarRequest=null;});
      lunarArchive=await lunarRequest;
    }
    return !disposed && interpolateObserved(lunarArchive,stamp,vector) ? lunarArchive : null;
  }
  function sample(id,stamp) {
    const current=trajectories?.[id];
    if(id==='moon' && lunarArchive && (!current || stamp<current.rows[0][0] || stamp>current.rows.at(-1)[0]))return lunarArchive;
    return current;
  }
  for(const info of observedCatalog) {
    const color=info.id==='titan' ? '#be986d' : info.id==='enceladus' ? '#c0c9d4' : '#b1ada6';
    const mesh=info.id==='moon' ? moon.mesh : info.artificial ? spacecraft(info.id) :
      new THREE.Mesh(sphere,new THREE.MeshLambertMaterial({color}));
    const group=new THREE.Group();
    group.add(mesh);
    const haze=info.id==='titan' ? createTitanHaze(sphere,group.position) : null;
    if(haze)group.add(haze);
    if(info.shape)mesh.scale.set(...info.shape);
    group.visible=false;
    world.add(group);
    const guide=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({
      color:'#baccdf',opacity:.32,transparent:true,vertexColors:true,depthWrite:false,
    }));
    guide.geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(97*4),4));
    guide.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(97*3),3));
    guide.geometry.setDrawRange(0,0);
    guide.visible=false;
    guide.frustumCulled=false;
    world.add(guide);
    entries.set(info.id,{info,group,guide,mesh,haze,palette:materialColors(mesh),trailStep:null,distance:0});
  }

  const detailed=new Set(['iss','hubble','mro','phobos','deimos','mimas']);
  function detail(item) {
    if(item.detail || !detailed.has(item.info.id))return;
    item.detail=models.load(item.info.id).then((centered)=>{
      if(disposed){releaseModel(centered);return;}
      item.mesh.visible=false;
      item.group.add(centered);
      item.model=centered;
      item.palette.push(...materialColors(centered));
      item.appliedLight=undefined;
      redraw();
    }).catch(()=>{item.detail=null;item.retryAt=performance.now()+10_000;});
  }

  function relativeRadius(body,info) {
    if(info.artificial)return .095;
    const ratio=info.radius/physicalBodies[body.entry.id].radiusKm;
    return Math.max(.067,body.entry.radius*ratio*(info.id==='moon'?1:.79));
  }

  function toDisplay(body, kilometers, exact, physicalSpacing) {
    if(exact)return kilometers.multiplyScalar(chartUnitsPerAU/astronomicalUnitKm).add(body.position);
    const ratio=kilometers.length()/physicalBodies[body.entry.id].radiusKm;
    const display=ratio<=1.4 ? ratio : 1.4+1.18*Math.log(ratio/1.4);
    return kilometers.setLength(body.entry.radius*THREE.MathUtils.lerp(display,ratio,physicalSpacing)).add(body.position);
  }

  function materialColors(root) {
    const palette=new Map();
    root.traverse((object)=>{
      for(const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if(material?.color && !palette.has(material))palette.set(material,material.color.clone());
      }
    });
    return [...palette];
  }

  function satelliteLighting(item,body,relativeKm) {
    const distanceKm=relativeKm.length();
    const radius=physicalBodies[body.entry.id].radiusKm;
    sunRay.copy(body.lightOrigin).sub(body.position).setLength(body.distanceAU*astronomicalUnitKm).sub(relativeKm);
    const sunDistance=sunRay.length();
    penumbraNormal.crossVectors(sunRay,relativeKm);
    const separation=Math.atan2(penumbraNormal.length(),-sunRay.dot(relativeKm));
    const transmission=eclipseLight(separation,Math.asin(Math.min(1,radius/distanceKm)),Math.asin(695700/sunDistance));
    item.solarVisibility=transmission;
    if(item.appliedLight===transmission)return;
    item.appliedLight=transmission;
    for(const [material,base] of item.palette)material.color.copy(base).multiplyScalar(.035+.965*transmission);
    if(item.haze)item.haze.material.uniforms.solarVisibility.value=transmission;
  }

  function update(stamp, days, parent, visible, exact, tracked, physicalSpacing, showGuides, fromEarth=false) {
    const moonlight=planets.get('english').globe.material.uniforms.moonlight.value;
    moonlight.set(0,0,0);
    for(const item of entries.values()) {
      const {info,group,guide,haze}=item;
      const body=planets.get(info.parent);
      const data=sample(info.id,stamp);
      group.visible=visible && (!fromEarth || info.id==='moon') && (parent===info.parent || parent==='map') && interpolateObserved(data,stamp,vector,velocity);
      const focused=tracked===info.id;
      guide.visible=showGuides && group.visible && parent===info.parent && (!tracked || focused) && !exact && !fromEarth;
      if(!guide.visible)item.trailStep=null;
      if(!group.visible)continue;
      if(!(item.retryAt>performance.now()))detail(item);
      if(info.texture && !item.texture) {
        item.texture=assets.get(info.texture).then((texture)=>{
          if(disposed)return;
          item.mesh.material.map=texture;
          item.mesh.material.needsUpdate=true;
          redraw();
        }).catch(()=>{item.texture=undefined;});
      }
      item.distance=vector.length();
      item.speed=velocity.length();
      satelliteLighting(item,body,vector);
      if(info.id==='moon') {
        const cosine=THREE.MathUtils.clamp(-vector.dot(sunRay)/(sunRay.length()*item.distance),-1,1);
        item.phase=(1+cosine)/2;
        alignSphere(group.quaternion,rotationAngles('moon',days));
        moon.update(group.quaternion,sunRay,vector,item.solarVisibility,item.phase,tracked==='moon');
        const angle=Math.acos(cosine);
        const phase=(Math.sin(angle)+(Math.PI-angle)*cosine)/Math.PI;
        moonlight.copy(vector).setLength(phase*item.solarVisibility*(384400/item.distance)**2);
      }
      toDisplay(body,vector,exact,physicalSpacing);
      group.position.copy(vector);
      if(info.artificial) {
        if(interpolateObserved(data,stamp-20,previous))group.lookAt(toDisplay(body,previous,exact,physicalSpacing));
      } else if(info.id!=='moon')group.lookAt(body.position);
      const physical=physicalBodies[info.parent];
      const radius=exact ? (info.radius??.045)*chartUnitsPerAU/astronomicalUnitKm :
        tracked===info.id ? info.artificial ? .34 : Math.max(.19,body.entry.radius*info.radius/physical.radiusKm) :
          relativeRadius(body,info);
      group.scale.setScalar(fromEarth ? body.entry.radius*info.radius/physical.radiusKm : radius);
      if(haze) {
        haze.visible=tracked===info.id && !exact;
        haze.material.uniforms.radius.value=radius;
      }
      // An unselected object leaves a short fading arc of its actual
      // positions. The focused view adds the available forward segment.
      const step=Math.floor(stamp/(focused ? 300 : Math.min(120,info.period*3.6)));
      if(item.focused!==focused) {
        item.focused=focused;
        item.trailStep=null;
        const tint=guide.geometry.attributes.color;
        for(let i=0;i<=96;i++)tint.setXYZW(i,1,1,1,focused?.85:Math.pow(i/96,1.55));
        tint.needsUpdate=true;
      }
      if(guide.visible && (item.trailStep!==step || item.trailSpacing!==physicalSpacing)) {
        if(item.trailStep!==step) {
          const [from,to]=segmentBounds(data,stamp);
          const start=Math.max(from,stamp-info.period*(focused ? 1800 : 372));
          const end=focused ? Math.min(to,stamp+info.period*1800) : stamp;
          item.trail=[];
          item.trailFirst=start;
          item.trailLast=end;
          for(let index=0;index<=96;index++) {
            const instant=THREE.MathUtils.lerp(start,end,index/96);
            if(!interpolateObserved(data,instant,previous))break;
            item.trail.push(previous.clone());
          }
          item.trailStep=step;
        }
        const attribute=guide.geometry.attributes.position;
        for(const [index,point] of item.trail.entries()) {
          toDisplay(body,previous.copy(point),false,physicalSpacing).sub(body.position);
          attribute.setXYZ(index,previous.x,previous.y,previous.z);
        }
        guide.geometry.setDrawRange(0,item.trail.length);
        attribute.needsUpdate=true;
        item.trailSpacing=physicalSpacing;
      }
      if(guide.visible && !focused && item.trail.length) {
        // Pin the tail to the interpolated current position between samples.
        previous.subVectors(group.position,body.position);
        const attribute=guide.geometry.attributes.position;
        attribute.setXYZ(item.trail.length-1,previous.x,previous.y,previous.z);
        attribute.needsUpdate=true;
      }
      guide.position.copy(body.position);
    }
    const target=entries.get(tracked);
    ground.visible=Boolean(target?.guide.visible && target.info.artificial && target.info.parent==='english');
    if(ground.visible)drawGroundTrack(target,stamp);
  }

  function footprint(stamp,coordinate) {
    terrestrialFrame(stamp,groundFrame);
    return earthFootprint(coordinate.applyQuaternion(groundFrame.invert()));
  }

  function drawGroundTrack(target,stamp) {
    const earth=planets.get('english');
    ground.position.copy(earth.position);
    ground.quaternion.copy(earth.globe.quaternion);
    ground.scale.setScalar(earth.globe.material.uniforms.radius.value*1.004);
    if(groundSource!==target.trail) {
      groundSource=target.trail;
      const attribute=groundLine.geometry.attributes.position;
      for(const [index,point] of target.trail.entries()) {
        const time=THREE.MathUtils.lerp(target.trailFirst,target.trailLast,index/96);
        footprint(time,previous.copy(point));
        attribute.setXYZ(index,previous.x,previous.y,previous.z);
      }
      groundLine.geometry.setDrawRange(0,target.trail.length);
      attribute.needsUpdate=true;
    }
    if(interpolateObserved(trajectories[target.info.id],stamp,previous)) {
      subpoint.position.copy(footprint(stamp,previous));
      subpoint.quaternion.setFromUnitVectors(ringNormal,subpoint.position);
    }
  }
  function illuminate(stamp,parent,visible) {
    for(const body of subjects) {
      const uniforms=body.globe.material.uniforms;
      uniforms.casterCount.value=0;
      if(!visible || body.entry.id!==parent || !trajectories)continue;
      const radius=uniforms.radius.value;
      const unitsPerKm=radius/physicalBodies[parent].radiusKm;
      const sun=planets.get('exam').position;
      const disc=Math.tan(uniforms.solarDisc.value);
      solarDirection.copy(sun).sub(body.position).normalize();
      for(const {info} of entries.values()) {
        if(info.parent!==parent || info.artificial || !interpolateObserved(sample(info.id,stamp),stamp,vector))continue;
        vector.multiplyScalar(unitsPerKm);
        const axial=vector.dot(solarDirection);
        const moonRadius=info.radius*unitsPerKm;
        const penumbra=radius+moonRadius+disc*axial;
        if(axial<=0 || vector.lengthSq()-axial*axial>penumbra*penumbra)continue;
        const index=uniforms.casterCount.value++;
        vector.add(body.position);
        uniforms.satelliteShadow.value[index].set(vector.x,vector.y,vector.z,moonRadius);
        if(uniforms.casterCount.value===uniforms.satelliteShadow.value.length)break;
      }
    }
  }

  function segmentBounds(series,stamp) {
    const rows=series.rows;
    const first=rows.findIndex(([time])=>time>=stamp);
    const next=rows.findIndex((row,index)=>index>first && row[7]!==rows[first][7]);
    let start=first;
    while(start>0 && rows[start-1][7]===rows[first][7])start--;
    return [rows[start][0],rows[next<0 ? rows.length-1 : next-1][0]];
  }

  return {entries,load,loadLunarArchive,update,illuminate,
    prepare(id) {
      const item=entries.get(id);
      if(item && !(item.retryAt>performance.now()))detail(item);
    },
    companions(parent,stamp) {
      const body=planets.get(parent),result=[];
      for(const {info} of entries.values()) {
        if(info.parent!==parent || !interpolateObserved(trajectories?.[info.id],stamp,vector))continue;
        const position=toDisplay(body,vector,false,0).clone().sub(body.position).divideScalar(body.entry.radius);
        result.push({id:info.id,artificial:info.artificial,position,radius:relativeRadius(body,info)/body.entry.radius});
      }
      return result;
    },
    series(id){return trajectories?.[id];},
    segmentEnd(id,stamp) {
      const series=sample(id,stamp);
      return interpolateObserved(series,stamp,vector) ? segmentBounds(series,stamp)[1] : stamp;
    },
    groundTrack(){return ground.visible ? groundLine.geometry.drawRange.count : 0;},
    groundFootprint(){return ground.visible ? subpoint.position.toArray() : null;},
    available(id,stamp){return interpolateObserved(sample(id,stamp),stamp,vector);},dispose(){
    disposed=true;
    lifetime.abort();
    moon.dispose();
    world.remove(ground);
    for(const object of [subpoint,groundLine]){object.geometry.dispose();object.material.dispose();}
    const geometries=new Set([sphere]),materials=new Set();
    for(const {group,guide,model} of entries.values()) {
      if(model){model.removeFromParent();releaseModel(model);}
      world.remove(group,guide);
      group.traverse((object)=>{
        if(object.geometry)geometries.add(object.geometry);
        if(object.material)materials.add(object.material);
      });
      guide.geometry.dispose();guide.material.dispose();
    }
    for(const geometry of geometries)geometry.dispose();
    for(const material of materials)material.dispose();
  }};
}
