import * as THREE from 'three';
import { ephemerisAt, byPlanet, catalog, createTextureCache, createWorlds, orbitalPath } from './worlds.js';
import { createOrbitalPass } from './orbital-pass.js';
import { createTrail } from './trail.js';
import { atlasPick, frontSurface } from './selection.js';
import { atlasLabel } from './atlas-labels.js';
import { createSolarOptics } from './solar-optics.js';
import { createSunrise } from './sunrise.js';
import { createOrbitClock } from './orbit-clock.js';
import { Flight, pose } from './flight.js';
import { textureSlot } from './texture-slot.js';
import { frameMetrics, nativeRatio } from './quality.js';
import { createStudyMarkers } from './study-markers.js';
import { createModelLoader } from './models.js';
import { createLocators } from './locators.js';
import { frameCompanions, phaseOf, subjectLens } from './companion-view.js';
import { craftPortraits } from './portraits.js';
import { createObservedOrbits, lunarAppearance } from './observed-orbits.js';
import { createStarField } from './stars.js';
import { createZodiacalSky } from './zodiacal.js';
import { atlasDistance, atlasHeading, createHorizonCamera, createRecordCamera, positionAtlas } from './compositions.js';
import { astronomicalUnitKm, chartUnitsPerAU, obliquity, orbitCalendarDate, orbitDay, physicalBodies, tdbFromUtc, utcFromTdb } from './ephemeris.js';

export { catalog };

const { clamp } = THREE.MathUtils;
const radians = THREE.MathUtils.degToRad;
const orbitPitchLimit = radians(79);
const viewPresets={
  study:{yaw:atlasHeading,pitch:0,distance:1},
  cinema:{yaw:-.57,pitch:.29,distance:1.06},
  exact:{yaw:-.31,pitch:.91,distance:1},
};
const cinemaFraming={
  english:{phase:1.33,range:4.45,center:0},
  math:{phase:.87,range:4.9,center:.06},
  politics:{phase:.92,range:4.62,center:-.02},
  computing:{phase:.19,range:6.16,center:0},
};
const initialOrbit=(id)=>({yaw:.22,pitch:id==='computing'?.87:.44,zoom:id==='computing'?.93:1});
const albedo={math:.142,english:.434,politics:.170,computing:.499};
const observedFraming={
  moon:{distance:5.05,center:-.10},
  iss:{yaw:.37,pitch:.16,distance:5.8,center:-.065,sunward:.57},
  hubble:{yaw:.63,pitch:.31,distance:5.2,center:-.105,sunward:.29},
  titan:{yaw:.28,pitch:.35,distance:6.5,center:-.095,sunward:.72},
};
const tdbDayNow=()=>tdbFromUtc(Date.now()/1000);

function circularCamera(target, yaw, pitch, distance, horizontal=0, vertical=0) {
  const reach = Math.cos(pitch)*distance;
  return pose(target.x + Math.sin(yaw)*reach,target.y + Math.sin(pitch)*distance,target.z + Math.cos(yaw)*reach,
    target.x,target.y,target.z,horizontal,vertical);
}

function makeDistanceRings() {
  const points=[];
  for(const au of [1,5,10]) {
    const radius=au*chartUnitsPerAU;
    for(let segment=0;segment<144;segment++) {
      for(const value of [segment,segment+.56]) {
        const angle=value*Math.PI/72;
        points.push(new THREE.Vector3(radius*Math.cos(angle),0,radius*Math.sin(angle)));
      }
    }
  }
  const shape=new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.LineSegments(shape,new THREE.LineBasicMaterial({
    color:0x8daabd, opacity:0, transparent:true, depthWrite:false,
  }));
}

export function startSpace({canvas, portraits, finder, onTrack, labels, checkins, records, epoch, priority, onSelect, onHover, onVantage, onMonths, onSolar, onReady, onCruise, onLost, onSkyDate, onObserved, onObservedClock, onPass, onRover}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias:true, powerPreference:'high-performance', alpha:false });
  } catch {
    return null;
  }
  renderer.info.autoReset=false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.setClearColor(0x020306);
  const gl=renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const world = new THREE.Scene();
  const sunlight = new THREE.PointLight(0xffe0b7,2.4,0,0);
  world.add(sunlight,new THREE.HemisphereLight(0xd3e2f5,0x8d8191,.53));
  const camera = new THREE.PerspectiveCamera(41,canvas.clientWidth/Math.max(1,canvas.clientHeight),.065,700);
  const assets = createTextureCache(renderer);
  const mood = new THREE.Mesh(new THREE.SphereGeometry(230,32,20),new THREE.MeshBasicMaterial({
    color:'#64738c',side:THREE.BackSide,depthWrite:false,toneMapped:false,
  }));
  mood.renderOrder = -10;
  mood.rotation.x=-obliquity;
  world.add(mood);
  const stars=createStarField(world,schedule);
  const sunrise=createSunrise(world);
  const dust=createZodiacalSky(world,renderer);
  let skyLevel=0;
  const selectSky=textureSlot(assets,true,(texture,level)=>{
    if(disposed)return;
    skyLevel=level;
    mood.material.map=texture;
    mood.material.needsUpdate=true;
    schedule();
  });
  function loadSky(asset,level) {
    selectSky(asset,level).catch(()=>{});
  }

  function loadFullResolution() {
    const width=[8192,4096,2048,1024].find(w=>assets.supportsSize(w));
    planets.setEarthResolution(width);
    if(width>1024)loadSky('field-'+width,4);
  }
  mood.material.color.set('#020306');
  const trail=createTrail(world,checkins,orbitDay(epoch),onMonths);

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let cruise=!motion.matches;
  let cruisePhase=0, studyDrift=0;
  const mobile = matchMedia('(max-width: 700px)');
  const listener = new AbortController();
  const events = {signal:listener.signal};
  let frame = 0, previous = 0, time = 0, width=1, height=1;
  let didRender=false, warming=true;
  let active = 'home', arrived = 'home', paused = false, disposed = false, inspecting = false;
  let studyMarkers=false, usesArchiveDate=false, tracked=null;
  let observedReplay=null, replayLastReport=0;
  let memoryStamp=null, memoryTransition=null, memoryRequest=0;
  let pass=null, passReport=-Infinity, passShift=null;
  const epochDay=orbitDay(epoch);
  let day=tdbDayNow(), dateOffset=0;
  let scaleBlend=0, perspective=1, perspectiveFocus='english', mapMode='study', showRings=true;
  let atlasBlend=0, trailBlend=0, crossing=null, snapNextFrame=false;
  const atlas=new Map(), atlasOrigin=new THREE.Vector3();
  const horizonCamera=createHorizonCamera();
  const ground=new THREE.Vector3(), inverse=new THREE.Quaternion();
  const homeView={yaw:0,tilt:0};
  let vantageStamp=-Infinity;
  let ultraviolet=false, lastSolarSource;
  const recordCamera=createRecordCamera();
  let physicalSpacing=false, spacingBlend=0;
  let quiet=false;
  let roverSite=null, roverActive=false;
  const solarClock=createOrbitClock();
  let orbitalDay=day, orbitalPlaying=false, simulated=false, reportedDate='', chartAmount=0;
  const overview=Object.fromEntries(Object.entries(viewPresets).map(([mode,view])=>[mode,{...view}]));
  let {yaw,pitch,distance}=overview.study;
  const subjectViews = new Map();
  const followView={yaw:0,pitch:0,zoom:1};
  let zoom=1;
  const mouse = new THREE.Vector2();
  const hover = new THREE.Vector2();
  const center = new THREE.Vector3();
  const box = new THREE.Box3();
  const eye = new THREE.Vector3();
  const horizontal = new THREE.Vector3();
  const vertical = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const clearanceProbe=new THREE.Vector3();
  const clearanceOffset=new THREE.Vector3();
  const orbitNormal=new THREE.Vector3();
  const projected = new THREE.Vector3();
  const solarObserver = new THREE.Vector3();
  const nearPlanet = new THREE.Vector3();
  const viewDirection=new THREE.Vector3(), eyeFromWorld=new THREE.Vector3(), sunlightVector=new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointers = new Map();
  let drag=null, holdTimer=0;
  function cancelPreview() {
    clearTimeout(holdTimer);
    if(drag?.preview) {
      reportHover(null,{clientX:0,clientY:0});
      drag.preview=false;
      schedule();
    }
  }
  let pinch=0;
  let hoverProbe=null, hoverTime=0;
  let offsetX=Infinity, offsetY=Infinity;
  const renderbufferLimit=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  const maximumViewport=Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS),(limit)=>Math.min(limit,renderbufferLimit));
  const metrics=frameMetrics();
  const models=createModelLoader(model=>renderer.compileAsync(model,camera,world).catch(()=>{}));
  const planets = createWorlds(world,assets,schedule,models,priority);
  const optics=createSolarOptics(world,planets.bodies);
  planets.update(day,0,0);
  const siteDirection=new THREE.Vector3(), siteNormal=new THREE.Vector3(), arrowAxis=new THREE.Vector3(0,0,1);
  const roverSiteMarker=new THREE.Mesh(new THREE.RingGeometry(.010,.016,28),new THREE.MeshBasicMaterial({color:'#ffe0a7',side:THREE.DoubleSide}));
  roverSiteMarker.visible=false;
  world.add(roverSiteMarker);
  const satellites = createStudyMarkers(world,planets.bodies,records,models,schedule);
  const distanceRings=makeDistanceRings();
  distanceRings.visible=false;
  world.add(distanceRings);
  const observed=createObservedOrbits(world,planets.bodies,assets,schedule,planets.terrestrialFrame,models);
  const exhibits=craftPortraits(portraits,observed,schedule);
  const locators=createLocators(finder,observed,onTrack,schedule);
  const guides=new Map();
  let guideEpoch=day;
  for (const {entry} of planets.bodies.values()) {
    if (!entry.subject) continue;
    const points=orbitalPath(entry.id,guideEpoch);
    const curve=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({color:0x8aa0bb,transparent:true,opacity:.12}));
    guides.set(entry.id,curve); world.add(curve);
  }
  let highlighted=null;
  const chartPoints=new THREE.BufferGeometry();
  const markerBodies=[...planets.bodies.values()].filter(({entry})=>entry.sun||entry.subject);
  chartPoints.setAttribute('position',new THREE.BufferAttribute(new Float32Array(markerBodies.length*3),3));
  const astrometry=new THREE.Points(chartPoints,new THREE.PointsMaterial({color:0xb4ccf3,size:3,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false}));
  astrometry.frustumCulled=false;
  world.add(astrometry);
  const controller = new Flight(camera,desired('home'));
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  // A switch between displays may leave the CSS viewport unchanged.
  let layoutDpr;
  const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 150));
  const cancelIdle = window.cancelIdleCallback ?? clearTimeout;
  let precompile,linkJob;
  function primeMarkers() {
    if(disposed)return;
    // r180 defers attribute and uniform discovery until the first draw even
    // after KHR_parallel_shader_compile succeeds. Resolve the study glyphs
    // before arrival, when the render queue is still short.
    linkJob=idle(()=>{
      if(disposed || gl.isContextLost())return;
      world.traverse(object=>{
        if(object.isPoints && object.geometry.hasAttribute('glyph'))
          renderer.properties.get(object.material).currentProgram?.getUniforms?.();
      });
    },{timeout:900});
  }
  let skyExposure=.38;
  let starExposure=.84;

  function meteredStars(id) {
    const body=planets.bodies.get(id);
    if(!body || (!body.entry.sun && !body.entry.subject))return .92;
    eyeFromWorld.copy(camera.position).sub(body.position);
    const range=eyeFromWorld.length();
    eyeFromWorld.normalize();
    const halfField=radians(camera.fov/2);
    const radius=body.entry.radius*body.group.scale.x;
    const angular=Math.asin(Math.min(1,radius/range));
    const fraction=Math.min(1,(angular/halfField)**2);
    camera.getWorldDirection(viewDirection);
    const inFrame=THREE.MathUtils.smoothstep(-eyeFromWorld.dot(viewDirection),Math.cos(halfField+angular+.11),Math.cos(halfField*.50));
    if(!inFrame)return .92;
    sunlightVector.copy(body.emitter).sub(body.position).normalize();
    const cosine=clamp(eyeFromWorld.dot(sunlightVector),-1,1);
    const angle=Math.acos(cosine);
    const phase=(Math.sin(angle)+(Math.PI-angle)*cosine)/Math.PI;
    const intensity=body.entry.sun ? 3.8 : albedo[id]*phase/body.distanceAU**2;
    return .92/(1+2.8*fraction*intensity*inFrame);
  }

  function updateGuides(epoch) {
    if(Math.abs(guideEpoch-epoch)<.1) return;
    guideEpoch=epoch;
    for (const [id,guide] of guides) {
      guide.geometry.setFromPoints(orbitalPath(id,epoch));
      guide.geometry.computeBoundingSphere();
    }
  }

  function overviewPose() {
    if(mapMode==='study')return circularCamera(atlasOrigin,yaw+(motion.matches?0:hover.x*.012),
      pitch+(motion.matches?0:hover.y*.009),atlasDistance*distance);
    box.makeEmpty();
    for (const {position,entry} of planets.bodies.values()) if(!entry.marker) box.expandByPoint(position);
    box.getCenter(center);
    const heading=yaw+(mapMode==='cinema' && mobile.matches ? 1.28 : 0);
    eye.set(Math.sin(heading)*Math.cos(pitch),Math.sin(pitch),Math.cos(heading)*Math.cos(pitch));
    horizontal.set(Math.cos(heading),0,-Math.sin(heading));
    vertical.crossVectors(eye,horizontal);
    const fov=Math.tan(camera.fov*Math.PI/360);
    let fit=0;
    for (const {position,entry} of planets.bodies.values()) {
      if(entry.marker)continue;
      delta.copy(position).sub(center);
      const extent=entry.radius*(entry.rings ? 2.4 : entry.subject && studyMarkers ? 2.6 : 1.26)*(1-scaleBlend)+1.75*scaleBlend;
      const onX=(Math.abs(delta.dot(horizontal))+extent)/(Math.max(.3,camera.aspect)*fov*(mapMode==='cinema'?.90:.86));
      const onY=(Math.abs(delta.dot(vertical))+extent)/(fov*(mobile.matches ? .69 : .76));
      fit=Math.max(fit,delta.dot(eye)+Math.max(onX,onY));
    }
    const offset=mapMode==='cinema' ? (mobile.matches ? .015 : .018) : (mobile.matches ? .037 : .099);
    return circularCamera(center,heading,pitch,fit*distance,0,offset);
  }

  let composition,manualOrbit=false;
  function compose(id,solarAngle,body) {
    if(manualOrbit || physicalSpacing || usesArchiveDate || composition?.aspect===camera.aspect)return;
    const companions=observed.companions(id,utcFromTdb(day));
    if(!companions.length)return;
    const initial=initialOrbit(id);
    const result=frameCompanions({id,solarAngle,initial,companions,aspect:camera.aspect,height,fov:camera.fov,pole:body.pole});
    composition={aspect:camera.aspect,shift:result.shift,yaw:result.yaw-initial.yaw,pitch:result.pitch-initial.pitch,zoom:result.zoom/initial.zoom};
  }

  function desired(id) {
    if(pass && id==='english') {
      const frame=pass.pose(planets.bodies.get('english'));
      if(frame)return frame;
    }
    if (id==='home') {
      return horizonCamera(planets.bodies.get('english'),camera.aspect,hover,cruisePhase,homeView);
    }
    if (id==='map') return overviewPose();
    if (id==='trail') {
      const portrait=camera.aspect<1;
      const span=physicalBodies.english.displayAxis/(Math.tan(radians(camera.fov*.5))*.83);
      const short=!portrait && height<=520;
      const distance=span*zoom/Math.min(1,camera.aspect*(short?.55:1));
      return circularCamera(atlasOrigin,trail.yaw+yaw-.22,pitch+.39,distance,
        portrait?0:short?-.205:-.14,portrait?.184:short?.035:.07);
    }
    const moon=satellites.bodies.get(id);
    if(moon)return recordCamera(moon,yaw,pitch,zoom,mobile.matches,inspecting);
    const item = planets.bodies.get(id);
    if (!item) return pose(12,21,48,0,0,0);
    const tracking=observed.entries.get(tracked);
    if(tracking?.group.visible && tracking.info.parent===id) {
      const target=tracking.group.position;
      const azimuth=Math.atan2(target.x-item.position.x,target.z-item.position.z);
      const frame=observedFraming[tracked] ?? {yaw:.16,pitch:.29,distance:7.2,center:-.09,sunward:.8};
      const portrait=camera.aspect<1;
      const pad=portrait ? (tracked==='moon' ? Math.max(height<650?1.77:1.52,.70/camera.aspect) : 1.29) : 1;
      const distance=Math.max(1.72,tracking.group.scale.x*frame.distance)*pad*followView.zoom;
      // Begin at the sub-Earth point. The phase in the readout and the
      // visible hemisphere now share the same origin before free orbit.
      const latitude=tracked==='moon' ? Math.atan2(item.position.y-target.y,
        Math.hypot(item.position.x-target.x,item.position.z-target.z)) : frame.pitch;
      const slope=clamp(latitude+followView.pitch,-orbitPitchLimit,orbitPitchLimit);
      const sunlight=Math.atan2(-target.x,-target.z)-azimuth;
      const litAngle=clamp(Math.atan2(Math.sin(sunlight),Math.cos(sunlight)),-.92,.92);
      const offset=tracked==='moon' ? Math.PI : frame.sunward ? litAngle*frame.sunward : frame.yaw;
      return circularCamera(target,azimuth+offset+followView.yaw,slope,distance,portrait ? 0 : frame.center,
        portrait ? .073 : 0);
    }
    const radius = item.entry.radius;
    const target = item.position;
    if(id==='politics' && roverActive) {
      siteNormal.copy(siteDirection).applyQuaternion(item.globe.quaternion);
      const longitude=Math.atan2(siteNormal.x,siteNormal.z);
      const latitude=Math.asin(clamp(siteNormal.y,-1,1));
      return circularCamera(target,longitude+yaw*.45,clamp(latitude+pitch*.22,-orbitPitchLimit,orbitPitchLimit),
        radius*(mobile.matches?4.8:4.05)*zoom,mobile.matches ? -.04 : -.15,mobile.matches ? -.1 : .01);
    }
    const solarAngle=item.entry.subject
      ? Math.atan2(item.lightOrigin.x-target.x,item.lightOrigin.z-target.z)
      : Math.atan2(-target.x,-target.z);
    if (item.entry.subject) {
      const framed=mapMode==='cinema' ? cinemaFraming[id] : null;
      if(framed)return circularCamera(target,solarAngle+yaw+framed.phase-.22,pitch,
        radius*framed.range*(mobile.matches ? 1.45 : 1)*zoom,mobile.matches?0:framed.center,mobile.matches?.115:-.045);
      compose(id,solarAngle,item);
      const lens=subjectLens(id,camera.aspect);
      const rotation=yaw+(composition?.yaw ?? 0);
      const tilt=clamp(pitch+(composition?.pitch ?? 0),-orbitPitchLimit,orbitPitchLimit);
      return circularCamera(target,solarAngle+rotation+phaseOf[id],tilt,
        radius*lens.range*zoom*(composition?.zoom ?? 1),lens.x+(composition?.shift ?? 0),lens.y);
    }
    const portrait=camera.aspect<1;
    if(item.entry.marker) return circularCamera(target,solarAngle+yaw+(id==='logs' ? 1.13 : .72),pitch*.72,
      radius*(id==='logs' ? (portrait?Math.max(4.5,2.94/camera.aspect):height<520?3.92:3.42) : 5.85)*zoom,
      portrait ? 0 : height<520?-.218:-.15,portrait ? (height<660?.221:.18) : 0);
    if(item.entry.sun) {
      const earth=planets.bodies.get('english').ephemeris;
      const cinema=mapMode==='cinema';
      const range=portrait ? Math.max(6.6,3.85/camera.aspect) : cinema ? 5.7 : 4.9;
      return circularCamera(target,Math.atan2(earth.x,earth.z)+yaw-.22,pitch-.44,
        radius*range*zoom,portrait || cinema ? 0 : -.145,portrait?.13:.025);
    }
    return circularCamera(target,yaw,pitch,radius*4.6*zoom,mobile.matches ? 0 : -.2);
  }

  function avoid(position) {
    for (const {entry,group,position:center} of planets.bodies.values()) {
      const buffer=entry.radius*group.scale.x*1.16+.13;
      const offset=clearanceOffset.copy(position).sub(center);
      const distance=offset.length();
      if (distance>0 && distance<buffer) position.addScaledVector(offset,buffer/distance-1);
    }
  }

  function clearance(start,finish) {
    const span=start.distanceTo(finish);
    let height=Math.min(13,span*.075);
    for(let attempt=0;attempt<12;attempt++) {
      let clear=true;
      for(let step=1;step<30 && clear;step++) {
        const along=step/30;
        clearanceProbe.copy(start).lerp(finish,along);
        clearanceProbe.y+=height*16*along*along*(1-along)*(1-along);
        for(const {entry,group,position,rings} of planets.bodies.values()) {
          const radius=entry.radius*group.scale.x;
          clearanceOffset.copy(clearanceProbe).sub(position);
          if(clearanceOffset.length()<radius*1.22) { clear=false;break; }
          if(rings) {
            orbitNormal.set(0,1,0).applyEuler(rings.orbit.rotation);
            const above=clearanceOffset.dot(orbitNormal);
            const radial=clearanceOffset.addScaledVector(orbitNormal,-above).length();
            if(Math.abs(above)<radius*.12 && radial>radius*1.21 && radial<radius*2.43) {
              clear=false;break;
            }
          }
        }
      }
      if(clear) return height;
      height=height*1.22+1.4;
    }
    return Math.min(height,42);
  }

  function size() {
    if (disposed) return;
    width=Math.max(1,canvas.clientWidth);
    height=Math.max(1,canvas.clientHeight);
    layoutDpr=window.devicePixelRatio;
    renderer.setDrawingBufferSize(width,height,nativeRatio(layoutDpr,width,height,maximumViewport));
    exhibits.measure();
    locators.measure();
    camera.aspect=width/height;
    positionAtlas(atlas,planets.bodies,camera.aspect,camera.fov,height);
    offsetX=offsetY=Infinity;
    schedule();
  }

  function layoutLabels() {
    const assigned=[];
    const portrait=camera.aspect<1;
    for (const def of catalog) {
      const button = labels.get(def.id);
      if (arrived!=='map' || controller.flying || (def.marker&&mapMode!=='study')) {
        if (!button.hidden) button.hidden=true;
        continue;
      }
      const body=planets.bodies.get(def.id);
      projected.copy(body.position).project(camera);
      const x=(projected.x+1)*width*.5;
      if(mapMode==='study') {
        const tag=projected.z<1 && x>=5 && x<=width-5 && atlasLabel(body,camera,x,width,height,assigned);
        if(button.hidden===Boolean(tag))button.hidden=!tag;
        if(tag) {
          const move=`translate3d(${Math.round(tag.left)}px, ${Math.round(tag.y)}px, 0px)`;
          if(button.style.transform!==move)button.style.transform=move;
          const lit=highlighted===def.id || satellites.bodies.get(highlighted)?.parent===body;
          if(button.hasAttribute('data-lit')!==lit)button.toggleAttribute('data-lit',lit);
        }
        continue;
      }
      const tagWidth=(portrait?17:22)+def.name.length*15;
      const screenRadius=def.radius*body.group.scale.x*height/(2*Math.tan(radians(camera.fov*.5))*camera.position.distanceTo(body.position));
      const anchorY=(1-projected.y)*height*.5;
      const away=Math.max(screenRadius,6)+(portrait?1:5);
      const y=anchorY+away;
      const left=clamp(x-tagWidth*.5,10,width-tagWidth-10);
      const limit=height-(portrait?170:height<=520?87:96);
      const inside=x>=6 && x<=width-6 && anchorY>=50 && anchorY<=height-65 && projected.z<1;
      let row;
      if(inside)row=[y,anchorY-away-33,y+32,y+64].find((top)=>top>=52 && top<=limit &&
        assigned.every((tag)=>top>=tag.y+32 || top+32<=tag.y || left>=tag.right+6 || left+tagWidth+6<=tag.left));
      if(button.hidden!==(row===undefined))button.hidden=row===undefined;
      if (row!==undefined) {
        assigned.push({y:row,left,right:left+tagWidth});
        const translate=`translate3d(${Math.round(left)}px, ${Math.round(row)}px, 0px)`;
        if(button.style.transform!==translate)button.style.transform=translate;
      }
    }
  }

  function render(timestamp) {
    frame=0;
    if(disposed || document.hidden || paused) return;
    if(layoutDpr!==window.devicePixelRatio)size();
    const milliseconds=previous ? timestamp-previous : 16.7;
    previous=timestamp;
    const dt=Math.min(.2,milliseconds/1000);
    const cruising=active==='home'&&cruise;
    if(cruising)cruisePhase=(cruisePhase+dt*.13)%(Math.PI*4);
    if (!motion.matches) time+=dt;
    metrics.record(milliseconds);
    let replayFinished=false;
    if(observedReplay?.playing) {
      const replay=observedReplay;
      replay.stamp=Math.min(replay.end,replay.stamp+dt*replay.rate);
      replay.playing=replay.stamp<replay.end;
      replayFinished=!replay.playing;
    }
    if(pass && !pass.step(dt,Date.now()/1000,controller.flying,motion.matches)) {
      leavePass(true);
      onObserved();
    }
    const trailVisible=active==='trail';
    let lunarStamp=memoryStamp;
    const memoryMove=memoryTransition;
    if(memoryMove) {
      memoryMove.elapsed+=dt;
      const t=motion.matches ? 1 : THREE.MathUtils.smootherstep(memoryMove.elapsed,0,memoryMove.duration);
      lunarStamp=THREE.MathUtils.lerp(memoryMove.from,memoryStamp ?? Date.now()/1000,t);
      if(t===1){memoryTransition=null;replayFinished=true;}
    }
    const baseDay=lunarStamp!=null ? tdbFromUtc(lunarStamp) : pass ? tdbFromUtc(pass.stamp) : usesArchiveDate ? epochDay+dateOffset : observedReplay ? tdbFromUtc(observedReplay.stamp) : tdbDayNow();
    const preferredDay=trailVisible ? (trail.day ?? baseDay) : baseDay;
    const progress=controller.progressAfter(dt);
    const snap=motion.matches || snapNextFrame;
    if(passShift!=null && controller.flying)day=THREE.MathUtils.lerp(passShift,preferredDay,progress);
    else if(snap || observedReplay || pass || lunarStamp!=null)day=preferredDay;
    else if(crossing?.date!=null)day=THREE.MathUtils.lerp(crossing.date,preferredDay,progress);
    else day=THREE.MathUtils.damp(day,preferredDay,6,dt);
    const inChart=active==='map' && !usesArchiveDate;
    const clock=solarClock.tick(day,dt,inChart && !controller.flying,motion.matches);
    const wasPlaying=orbitalPlaying;
    orbitalPlaying=clock.playing;
    simulated=clock.simulated;
    if(simulated || chartAmount===0)orbitalDay=clock.day;
    if(inChart && !controller.flying) {
      const date=simulated ? orbitCalendarDate(orbitalDay) : '';
      if(date!==reportedDate || wasPlaying!==orbitalPlaying) {
        reportedDate=date;
        updateGuides(simulated ? orbitalDay : day);
        onSkyDate(date,orbitalPlaying);
      }
    }
    chartAmount=inChart && simulated ? 1 : blend('chart',chartAmount,0,6);
    if(!inChart)reportedDate=null;
    if(chartAmount===0 && (!inChart || !simulated)) {
      solarClock.leave();
      simulated=false;
      orbitalDay=day;
    }
    const targetScale=mapMode==='exact'&&active==='map' ? 1 : 0;
    function blend(key,current,goal,rate) {
      if(snap)return goal;
      if(crossing)return THREE.MathUtils.lerp(crossing[key],goal,progress);
      const value=THREE.MathUtils.lerp(current,goal,1-Math.exp(-dt*rate));
      return Math.abs(value-goal)<.002 ? goal : value;
    }
    scaleBlend=blend('scale',scaleBlend,targetScale,7);
    const targetAtlas=active==='map'&&mapMode==='study' ? 1 : 0;
    atlasBlend=blend('atlas',atlasBlend,targetAtlas,5.2);
    trailBlend=blend('trail',trailBlend,trailVisible ? 1 : 0,6);
    const archiveVisible=usesArchiveDate || trailVisible || trailBlend>.001;
    const chartVisibility=1-THREE.MathUtils.smoothstep(trailBlend,0,.52);
    const currentParent=satellites.bodies.get(active)?.parent.entry.id ?? active;
    const nearby=active==='home' ? 'english' : currentParent;
    const targetPerspective=(guides.has(nearby)||nearby==='exam') ? 1 : 0;
    if(targetPerspective) perspectiveFocus=nearby;
    perspective=blend('perspective',perspective,targetPerspective,5);
    planets.update(day,day-epochDay,time,scaleBlend,perspectiveFocus,perspective,!archiveVisible && !observedReplay && lunarStamp==null && (!pass||pass.live),atlas,atlasBlend,crossing?.anchor,chartVisibility,orbitalDay,chartAmount);
    const spectrum=planets.bodies.get('exam').globe.material.uniforms.ultraviolet;
    const modeTarget=active==='exam'&&ultraviolet ? 1 : 0;
    spectrum.value=snap ? modeTarget : THREE.MathUtils.damp(spectrum.value,modeTarget,8,dt);
    if(active==='exam') {
      const sol=planets.bodies.get('exam');
      const source=(ultraviolet ? sol.solarDate : sol.continuumDate) ?? null;
      if(source!==lastSolarSource){lastSolarSource=source;onSolar(source,ultraviolet);}
    }
    const inSpace=active!=='home' || controller.flying;
    const studyVisible=!pass&&chartVisibility>0&&(!quiet && (studyMarkers || usesArchiveDate) || satellites.bodies.has(active)) && inSpace && scaleBlend<.26 && !tracked && !roverActive;
    if(studyVisible && !archiveVisible && !motion.matches)studyDrift+=dt/420;
    satellites.draw(studyTime(),active,studyVisible,perspectiveFocus,perspective,atlasBlend,highlighted,chartVisibility);
    const stamp=lunarStamp ?? observedReplay?.stamp ?? utcFromTdb(inChart && simulated && mapMode!=='study'?orbitalDay:day);
    const targetSpacing=physicalSpacing && guides.has(active) && !archiveVisible ? 1 : 0;
    spacingBlend=motion.matches ? targetSpacing : THREE.MathUtils.lerp(spacingBlend,targetSpacing,1-Math.exp(-dt*4));
    if(Math.abs(spacingBlend-targetSpacing)<.002)spacingBlend=targetSpacing;
    const displayObservations=!archiveVisible&&atlasBlend<.15;
    const earthView=Boolean(pass)||(active==='home'&&!controller.flying);
    observed.update(stamp,simulated && inChart ? orbitalDay : day,nearby,(inSpace||earthView)&&displayObservations,scaleBlend>.95,tracked,
      earthView?1:spacingBlend,!quiet,earthView);
    if(earthView) {
      const earth=planets.bodies.get('english');
      sunlight.position.copy(earth.lightOrigin).sub(earth.position).setLength(100000).add(earth.position);
    }
    roverSiteMarker.visible=active==='politics' && Boolean(roverSite) && !tracked && !archiveVisible && atlasBlend<.15;
    if(roverSiteMarker.visible) {
      const mars=planets.bodies.get('politics');
      const radius=mars.globe.material.uniforms.radius.value;
      siteNormal.copy(siteDirection).applyQuaternion(mars.globe.quaternion);
      roverSiteMarker.position.copy(mars.position).addScaledVector(siteNormal,radius*1.004);
      roverSiteMarker.quaternion.setFromUnitVectors(arrowAxis,siteNormal);
      roverSiteMarker.scale.setScalar(radius);
    }
    if(tracked && !observedReplay && !observed.available(tracked,stamp) && !controller.flying) {
      tracked=null;
      resetObservedClock();
      onObserved();
      controller.start(()=>desired(active),()=>{},motion.matches,clearance);
    }
    if(tracked && (replayFinished || timestamp-replayLastReport>550)) {
      replayLastReport=timestamp;
      reportObservedClock();
    }
    observed.illuminate(stamp,nearby,displayObservations);
    sunlight.intensity=2.4*(planets.bodies.get(nearby)?.globe.material.uniforms?.sunlightGain?.value ?? 1);
    if(pass && timestamp-passReport>=250) {
      onPass(pass.read(planets.bodies.get('english')));
      passReport=timestamp;
    }
    controller.update(dt,desired(active),!memoryMove&&!pass&&!snapNextFrame&&(!motion.matches||cruising),avoid);
    snapNextFrame=false;
    if(!controller.flying){crossing=null;passShift=null;}
    const far=Math.max(700,Math.ceil((camera.position.length()+220)/128)*128);
    // At ISS altitude the upper emitting layer can lie inside the usual
    // near plane. Bring it in only for the low Earth camera.
    const near=pass ? .004 : .065;
    if(far!==camera.far || near!==camera.near) {
      camera.near=near;
      camera.far=far;
      camera.updateProjectionMatrix();
    }
    if (Math.abs(offsetX-controller.offsetX)>.00012 || Math.abs(offsetY-controller.offsetY)>.00012) {
      offsetX=controller.offsetX; offsetY=controller.offsetY;
      camera.setViewOffset(width,height,width*offsetX,height*offsetY,width,height);
    }
    mood.position.copy(camera.position);
    const exposure=active==='map' ? ({exact:.68,study:1.55,cinema:1.18}[mapMode])
      : active==='exam' ? .23 : active==='home' ? .88 : mapMode==='cinema' ? .78 : .53;
    skyExposure=motion.matches ? exposure : THREE.MathUtils.lerp(skyExposure,exposure,1-Math.exp(-dt*4));
    if (skyLevel) mood.material.color.setScalar(skyExposure*(skyLevel>=3?.60:.16));
    solarObserver.copy(camera.position).divideScalar(chartUnitsPerAU);
    const reference=planets.bodies.get(perspectiveFocus);
    if(reference && (reference.ephemeris || reference.entry.sun) && perspective>0) {
      const physicalRadius=physicalBodies[perspectiveFocus]?.radiusKm ?? 695700;
      const conversion=physicalRadius/(reference.entry.radius*astronomicalUnitKm);
      nearPlanet.copy(camera.position).sub(reference.position).multiplyScalar(conversion);
      if(reference.ephemeris)nearPlanet.add(reference.ephemeris);
      solarObserver.lerp(nearPlanet,perspective);
    }
    const visibleStars=meteredStars(nearby);
    starExposure=motion.matches ? visibleStars : THREE.MathUtils.lerp(starExposure,visibleStars,1-Math.exp(-dt*2.6));
    stars.update(day,solarObserver,renderer.getPixelRatio(),starExposure*(mapMode==='cinema' ? 1.16 : 1));
    dust.update(solarObserver,camera.position,didRender);
    trail.update(THREE.MathUtils.smoothstep(trailBlend,.36,.91),camera,width,height,
      planets.bodies.get('english'),trailVisible&&!controller.flying);
    for (const [id,guide] of guides) {
      guide.visible=active==='map'&&!controller.flying&&mapMode!=='study'&&(mapMode!=='cinema'||highlighted===id);
      guide.material.opacity=highlighted===id ? .32 : mapMode==='exact' ? .17 : .095;
      const semiMajor=planets.bodies.get(id).ephemeris.semiMajorAU;
      guide.scale.setScalar(THREE.MathUtils.lerp(1,semiMajor*chartUnitsPerAU/physicalBodies[id].displayAxis,scaleBlend));
    }
    distanceRings.visible=active==='map' && showRings && scaleBlend>.45;
    distanceRings.material.opacity=.15*THREE.MathUtils.smoothstep(scaleBlend,.45,1);
    astrometry.visible=inSpace&&scaleBlend>.12;
    if(astrometry.visible) {
      astrometry.material.opacity=scaleBlend;
      for(const [index,{position}] of markerBodies.entries()) chartPoints.attributes.position.setXYZ(index,position.x,position.y,position.z);
      chartPoints.attributes.position.needsUpdate=true;
    }
    for(const {entry,group,corona} of planets.bodies.values()) {
      const distantSun=entry.sun && perspectiveFocus==='english' && perspective>.62;
      const trailBody=entry.sun || (entry.id==='english'&&trail.count>0);
      group.visible=(!pass || entry.id==='english')&&(chartVisibility>.001 || trailBody)
        && !distantSun&&(entry.id==='english'||inSpace)&&(!entry.marker||active!=='map'||mapMode==='study');
      if(corona) {
        corona.visible=group.visible && scaleBlend<.65;
        corona.material.uniforms.exposure.value=active==='exam' ? 1.18 : 1.85;
      }
    }
    if(active==='home'&&!controller.flying&&(motion.matches||timestamp-vantageStamp>=240)) {
      const earth=planets.bodies.get('english');
      ground.copy(camera.position).sub(earth.position).applyQuaternion(inverse.copy(earth.globe.quaternion).invert());
      const heightKm=(ground.length()/(earth.entry.radius*earth.group.scale.x)-1)*physicalBodies.english.radiusKm;
      onVantage(Math.asin(clamp(ground.normalize().y,-1,1))*180/Math.PI,
        Math.atan2(-ground.z,ground.x)*180/Math.PI,heightKm);
      vantageStamp=timestamp;
    }
    if(!earthView)sunlight.position.copy(planets.bodies.get('exam').position);
    optics.update(camera,atlasBlend);
    sunrise.update(camera,planets.bodies.get('english'),perspectiveFocus==='english' ? perspective : 0);
    renderer.info.reset();
    renderer.render(world,camera);
    const localView=guides.has(active)&&!controller.flying&&!pass&&!archiveVisible;
    locators.update(camera,planets.bodies.get(active),width,height,roverActive?'rover':tracked,localView,roverSiteMarker,roverSite);
    if(active==='english'&&localView&&!tracked)
      exhibits.draw(renderer,height,motion.matches?0:time);
    didRender=true;
    layoutLabels();
    if(hoverProbe && !drag && !controller.flying && timestamp-hoverTime>100) {
      hoverTime=timestamp;
      const next=hit(hoverProbe);
      if((next ?? null)!==highlighted) reportHover(next,hoverProbe);
    }
    if (!motion.matches || cruising || controller.flying || drag || orbitalPlaying || observedReplay?.playing || pass?.playing) schedule();
  }

  function studyTime() {
    return day-epochDay+(usesArchiveDate ? 0 : studyDrift);
  }

  function schedule() {
    if (!frame && !disposed && !warming) frame=requestAnimationFrame(render);
  }

  function hit(event) {
    if(pass)return null;
    if (controller.flying || active==='home') return null;
    const rect=canvas.getBoundingClientRect();
    mouse.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    raycaster.setFromCamera(mouse,camera);
    if(active==='trail') {
      const index=trail.pick(event.clientX-rect.left,event.clientY-rect.top,mobile.matches?19:11);
      return index>=0 ? 'day/'+index : null;
    }
    const nearby=locators.pick(event.clientX-rect.left,event.clientY-rect.top,event.pointerType==='touch');
    if(nearby)return 'observer/'+nearby;
    const surface=frontSurface(raycaster.ray,planets.bodies);
    if (active==='map') {
      if (scaleBlend<.2) {
        if(studyMarkers && mapMode==='study') {
          return atlasPick(satellites.bodies,camera,raycaster.ray,mouse,width,height,surface,event.pointerType==='touch');
        }
        return surface.id;
      }
      let nearest, threshold=26**2;
      for(const {entry,position} of markerBodies) {
        projected.copy(position).project(camera);
        const dx=(projected.x-mouse.x)*width*.5,dy=(projected.y-mouse.y)*height*.5;
        if(projected.z<1 && dx*dx+dy*dy<threshold) {
          threshold=dx*dx+dy*dy;nearest=entry.id;
        }
      }
      return nearest;
    }
    const parent=satellites.bodies.get(active)?.parent.entry.id ?? active;
    return satellites.pick(raycaster.ray,parent,controller.position.distanceTo(controller.target)*(mobile.matches ? .031 : .014),surface.distance);
  }

  function reportHover(id,event) {
    highlighted=id ?? null;
    canvas.classList.toggle('picking',Boolean(id));
    onHover(id,{x:event.clientX,y:event.clientY});
  }

  canvas.addEventListener('pointerdown',(event)=>{
    if(event.button!==0 && event.pointerType!=='touch') return;
    cancelPreview();
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    hoverProbe=null;
    reportHover(null,event);
    if(pointers.size===2){
      const [a,b]=[...pointers.values()];
      pinch=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
      if(drag) drag.moved=true;
    }else if(pointers.size===1) {
      drag={x:event.clientX,y:event.clientY,yaw:tracked?followView.yaw:yaw,pitch:tracked?followView.pitch:pitch,homeYaw:homeView.yaw,tilt:homeView.tilt,aim:pass?.angles,moved:false};
    }
    if(active==='map' && mapMode==='study' && !controller.flying && pointers.size===1 && event.pointerType==='touch') {
      holdTimer=setTimeout(()=>{
        if(!drag || drag.moved || controller.flying)return;
        const id=hit(event);
        if(!id)return;
        drag.preview=true;
        reportHover(id,event);
        schedule();
      },410);
    }
    canvas.setPointerCapture(event.pointerId);
  },events);

  canvas.addEventListener('pointermove',(event)=>{
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(!pass && active!=='home' && pointers.size===2 && !controller.flying) {
      const [a,b]=[...pointers.values()];
      const next=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
      magnify(pinch/next);
      pinch=next; schedule(); return;
    }
    if (!drag) {
      hover.set(event.clientX/width*2-1,event.clientY/height*2-1);
      if(active!=='home' && event.pointerType!=='touch') {
        hoverProbe={clientX:event.clientX,clientY:event.clientY};
        hoverTime=performance.now();
        reportHover(hit(event),event);
      }
      schedule(); return;
    }
    if(controller.flying) return;
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    if(Math.hypot(dx,dy)<6 && !drag.moved) return;
    if(!drag.moved)cancelPreview();
    drag.moved=true;
    canvas.classList.add('grabbing');
    if(pass && drag.aim) {
      pass.aim(drag.aim[0]-dx*.004,drag.aim[1]+dy*.002);
      schedule();return;
    }
    if(active==='home'){
      homeView.yaw=drag.homeYaw-dx*.003;
      homeView.tilt=clamp(drag.tilt+dy*.0008,-.08,.15);
      schedule();
      return;
    }
    if(tracked) {
      followView.yaw=drag.yaw-dx*.006;
      followView.pitch=clamp(drag.pitch+dy*.004,-orbitPitchLimit,orbitPitchLimit);
      schedule();return;
    }
    manualOrbit=true;
    yaw=drag.yaw-dx*.006;
    pitch=active==='trail' ? clamp(drag.pitch+dy*.004,.03,1.05)
      : clamp(drag.pitch+dy*.004,-orbitPitchLimit,orbitPitchLimit);
    schedule();
  },events);

  function release(event) {
    const tap=drag && !drag.moved && !drag.preview && pointers.size===1;
    cancelPreview();
    pointers.delete(event.pointerId);
    if(tap && event.type==='pointerup') {
      const id=hit(event);
      if(id?.startsWith('observer/'))onTrack(id.slice(9));
      else if(id)onSelect(id);
    }
    if(!pointers.size) drag=null;
    canvas.classList.remove('grabbing');
  }
  canvas.addEventListener('pointerup',release,events);
  canvas.addEventListener('pointercancel',release,events);
  canvas.addEventListener('pointerleave',(event)=>{
    hoverProbe=null;
    hover.set(0,0);
    reportHover(null,event);
    schedule();
  },events);

  function magnify(factor) {
    if (active==='map') distance=clamp(distance*factor,.46,2.2);
    else if(tracked)followView.zoom=clamp(followView.zoom*factor,.52,1.8);
    else {manualOrbit=true;zoom=clamp(zoom*factor,.62,1.64);}
  }
  canvas.addEventListener('wheel',(event)=>{
    if(pass || active==='home' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    magnify(Math.exp(event.deltaY*.0011));
    schedule();
  },{...events,passive:false});
  canvas.addEventListener('keydown',(event)=>{
    if(pass) {
      const [x,y]=pass.angles;
      if(!event.key.startsWith('Arrow') && event.key!=='Home')return;
      event.preventDefault();
      if(event.key==='Home')pass.aim(0,0);
      if(event.key==='ArrowLeft')pass.aim(x+.09,y);
      if(event.key==='ArrowRight')pass.aim(x-.09,y);
      if(event.key==='ArrowUp')pass.aim(x,y+.05);
      if(event.key==='ArrowDown')pass.aim(x,y-.05);
      schedule();return;
    }
    if(active==='home') {
      if(!event.key.startsWith('Arrow') && event.key!=='Home')return;
      event.preventDefault();
      if(event.key==='Home'){homeView.yaw=0;homeView.tilt=0;}
      if(event.key==='ArrowLeft')homeView.yaw-=.08;
      if(event.key==='ArrowRight')homeView.yaw+=.08;
      if(event.key==='ArrowUp')homeView.tilt=clamp(homeView.tilt-.02,-.08,.15);
      if(event.key==='ArrowDown')homeView.tilt=clamp(homeView.tilt+.02,-.08,.15);
      schedule();return;
    }
    if(tracked && (event.key==='Home' || event.key.startsWith('Arrow'))) {
      event.preventDefault();
      if(event.key==='Home')Object.assign(followView,{yaw:0,pitch:0,zoom:1});
      if(event.key==='ArrowLeft')followView.yaw-=radians(7);
      if(event.key==='ArrowRight')followView.yaw+=radians(7);
      if(event.key==='ArrowUp')followView.pitch=clamp(followView.pitch+.09,-orbitPitchLimit,orbitPitchLimit);
      if(event.key==='ArrowDown')followView.pitch=clamp(followView.pitch-.09,-orbitPitchLimit,orbitPitchLimit);
      schedule();return;
    }
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(event.key))return;
    event.preventDefault();
    if(event.key.startsWith('Arrow'))manualOrbit=true;
    if(event.key==='ArrowLeft') yaw-=radians(7);
    if(event.key==='ArrowRight') yaw+=radians(7);
    if(event.key==='ArrowUp') pitch=clamp(pitch+.09,-orbitPitchLimit,orbitPitchLimit);
    if(event.key==='ArrowDown') pitch=clamp(pitch-.09,-orbitPitchLimit,orbitPitchLimit);
    if(event.key==='-') magnify(1.11);
    if(['+','='].includes(event.key)) magnify(.9);
    if(active==='trail')pitch=clamp(pitch,.03,1.05);
    schedule();
  },events);

  function setCruise(value) {
    cruise=value;
    onCruise(cruise);
    schedule();
  }
  const handleMotion = ()=>{
    solarClock.motionChanged();
    if(motion.matches)controller.skip();
    setCruise(!motion.matches);
  };
  motion.addEventListener('change',handleMotion,events);
  document.addEventListener('visibilitychange',()=>{previous=0;schedule();},events);
  canvas.addEventListener('webglcontextlost',(event)=>{ event.preventDefault(); paused=true; onLost(); },events);
  size();
  loadSky('sky-catalog-low',1);
  onCruise(cruise);
  // Warm the first visible materials while the network and decoder work.
  // A shader driver with no parallel extension still uses the regular path.
  const warmup=Promise.resolve().then(()=>renderer.compileAsync(planets.bodies.get('english').group,camera,world)).catch(()=>{});
  warmup.then(()=>{warming=false;schedule();});
  planets.initial.then(()=>{
    if(disposed)return;
    onReady();
    schedule();
    refreshOrbits();
    fetch('./assets/observation/mars-waypoint.json',{signal:AbortSignal.timeout(7500)})
      .then(async (response)=>{
        if(!response.ok)return;
        const {latitude,longitude,sol}=await response.json();
        if(disposed || !Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isInteger(sol))return;
        roverSite={latitude,longitude,sol};
        const lat=radians(latitude),lon=radians(longitude);
        siteDirection.set(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
        onRover();
      }).catch(()=>{});
    stars.load();
    loadFullResolution();
    window.addEventListener('online',loadFullResolution,events);
    precompile=idle(()=>{
      if (disposed) return;
      renderer.compileAsync(world,camera).then(primeMarkers).catch(()=>{});
      for(const id of ['politics','math','computing','exam']) planets.load(id);
    },{timeout:1400});
  });
  let nextRefresh=0, failures=0;
  async function refreshOrbits() {
    if(disposed || document.hidden || nextRefresh===Infinity || pass || observedReplay)return;
    nextRefresh=Infinity;
    const ready=await observed.load();
    if(disposed)return;
    failures=ready?0:failures+1;
    nextRefresh=Date.now()+(ready?30*60_000:Math.min(300_000,3000*2**Math.min(7,failures-1)));
    if(!ready)return;
    onObserved();
    schedule();
  }
  window.addEventListener('online',refreshOrbits,events);
  const observationClock=setInterval(()=>{
    if(document.hidden || disposed)return;
    if(Date.now()>=nextRefresh && !pass && !observedReplay)refreshOrbits();
    if(layoutDpr!==window.devicePixelRatio)size();
    else if(motion.matches && !usesArchiveDate)schedule();
  },2200);

  function resetObservedClock() {
    ++memoryRequest;
    if(memoryStamp!=null || memoryTransition)day=tdbDayNow();
    memoryStamp=null;
    memoryTransition=null;
    observedReplay=null;
    reportObservedClock();
  }

  function reportObservedClock() {
    const item=observed.entries.get(tracked);
    const earthSatellite=item?.info.parent==='english' && item.info.artificial;
    onObservedClock(item ? {id:tracked,name:item.info.name,phase:item.phase,speed:item.speed,rate:observedRate(item),distance:item.distance,
      earthSatellite,memory:memoryStamp!=null,...observedReplay} : null);
  }

  function observedRate(item) {
    return clamp(Math.round(item.info.period*2)*60,120,21600);
  }

  function passTransition() {
    passReport=-Infinity;
    passShift=day;
    const body=planets.bodies.get('english');
    controller.start(()=>desired('english'),()=>{},motion.matches,null,{body,duration:1.95});
    schedule();
  }

  function leavePass(animate) {
    if(!pass)return;
    pass=null;
    passShift=null;
    onPass(null);
    if(animate)passTransition();
  }

  function flyTo(id, callback) {
    cancelPreview();
    leavePass(false);
    if(id===active && !controller.flying){
      if(id==='home'){homeView.yaw=0;homeView.tilt=0;schedule();}
      callback();return;
    }
    if(active==='map') Object.assign(overview[mapMode],{yaw,pitch,distance});
    if(byPlanet.get(active)?.subject && manualOrbit)subjectViews.set(active,{yaw,pitch,zoom,composition});
    const previousView=subjectViews.get(id);
    manualOrbit=Boolean(previousView);
    composition=previousView?.composition;
    const departing=active;
    active=id;
    lastSolarSource=undefined;
    tracked=null;
    roverActive=false;
    resetObservedClock();
    onRover();
    hover.set(0,0);
    hoverProbe=null;
    highlighted=null;
    if(id==='map') ({yaw,pitch,distance}=overview[mapMode]);
    else ({yaw,pitch,zoom}=subjectViews.get(id) ?? initialOrbit(id));
    const planet=satellites.bodies.get(id)?.parent.entry.id ?? (id==='home' ? 'english' : id);
    if(byPlanet.has(planet)) planets.load(planet);
    if(id==='map'||id==='trail'){
      planets.load('exam');
      planets.load('english');
      if(id==='map')planets.load('logs');
    }
    const resolve=()=>{
      arrived=id;
      callback();
    };
    satellites.locate(id,studyTime());
    const other=id==='map' ? departing : id;
    const key=other==='home' ? 'english' : other;
    const body=planets.bodies.get(key);
    const locked=body && (body.entry.subject || body.entry.sun) && (departing==='map' || id==='map')
      && mapMode!=='exact' && scaleBlend<.01;
    const anchor=locked ? {body,duration:other==='home'?2.85:2.12,
      finish:id==='map' && mapMode==='study' ? atlas.get(key).position : null} : null;
    if(anchor && mapMode==='study' && body.entry.subject && other!=='home') {
      anchor.atlasSun={position:planets.bodies.get('exam').position,placement:atlas.get('exam').position};
    }
    crossing={atlas:atlasBlend,scale:scaleBlend,perspective,trail:trailBlend,chart:chartAmount,
      date:id==='trail' || trailBlend>0 ? day : null,
      anchor:anchor && mapMode==='study' ? key : null};
    snapNextFrame=motion.matches||!didRender;
    controller.start(()=>desired(id),resolve,snapNextFrame,clearance,anchor);
    layoutLabels();
    schedule();
  }

  return {
    flyTo,
    toggleCruise(){setCruise(!cruise);},
    solarMode(value) {
      ultraviolet=value;
      lastSolarSource=undefined;
      schedule();
    },
    highlight(value){hoverProbe=null;highlighted=value;schedule();},
    trailDate(index,count){trail.set(index,count);schedule();},
    filter(cutoff, group, ids) {
      usesArchiveDate=Boolean(cutoff);
      if(usesArchiveDate && pass)leavePass(true);
      if(usesArchiveDate && tracked){tracked=null;resetObservedClock();}
      if(usesArchiveDate && roverActive){roverActive=false;onRover();}
      dateOffset=cutoff ? orbitDay(cutoff)-epochDay : 0;
      updateGuides(usesArchiveDate ? epochDay+dateOffset : simulated ? orbitalDay : tdbDayNow());
      satellites.filter(cutoff,group,ids); schedule();
    },
    studyMarkers(value){
      if(studyMarkers===value)return;
      studyMarkers=value;
      schedule();
    },
    board(id) {
      if(active!=='english'||usesArchiveDate||pass||!['iss','hubble'].includes(id))return false;
      const now=Date.now()/1000;
      const item=observed.entries.get(id);
      if(!item || !observed.available(id,now))return false;
      pass=createOrbitalPass(observed.series(id),item.info,now,observed.segmentEnd(id,now));
      if(!pass)return false;
      tracked=null;
      resetObservedClock();
      reportHover(null,{clientX:0,clientY:0});
      hoverProbe=null;
      onPass(pass.read(planets.bodies.get('english')));
      passTransition();
      return true;
    },
    changePass(action) {
      if(!pass)return;
      if(action==='exit'){leavePass(true);return;}
      if(action==='reset'){pass.aim(0,0);schedule();return;}
      if(!['live','sunrise','play'].includes(action))return;
      if(pass.seek(action,Date.now()/1000) && action!=='play')passTransition();
      passReport=-Infinity;
      schedule();
    },
    trackObserved(id){
      const item=observed.entries.get(id);
      if(!item || (!item.group.visible && tracked!==id) || item.info.parent!==active)return false;
      Object.assign(followView,{yaw:0,pitch:0,zoom:1});
      tracked=tracked===id ? null : id;
      roverActive=false;
      resetObservedClock();
      onRover();
      controller.start(()=>desired(active),()=>{},motion.matches,clearance);
      schedule();
      return Boolean(tracked);
    },
    async lunarPhases(times) {
      const history=await observed.loadLunarArchive(times[0]);
      if(!history || disposed)return null;
      return times.map(t=>lunarAppearance(history,t,ephemerisAt('english',tdbFromUtc(t))));
    },
    async lunarDate(stamp,times) {
      if(tracked!=='moon' || observedReplay)return false;
      const ticket=++memoryRequest;
      const history=stamp!=null && await observed.loadLunarArchive(stamp);
      if(stamp!=null && !history)return false;
      if(disposed || ticket!==memoryRequest || tracked!=='moon' || observedReplay)return false;
      const from=utcFromTdb(day),span=Math.abs(from-(stamp ?? Date.now()/1000))/86400;
      memoryStamp=stamp;
      memoryTransition={from,elapsed:0,duration:span>12 ? .001 : .48+span*.15};
      reportObservedClock();
      schedule();
      return history && times ? times.map(t=>lunarAppearance(history,t,ephemerisAt('english',tdbFromUtc(t)))) : true;
    },
    playObserved() {
      if(memoryStamp!=null || memoryTransition)return;
      const item=observed.entries.get(tracked);
      if(!item)return;
      if(observedReplay?.playing)observedReplay.playing=false;
      else {
        const stamp=observedReplay?.stamp ?? Date.now()/1000;
        const end=observed.segmentEnd(tracked,stamp);
        observedReplay={stamp,end,playing:stamp<end,rate:observedRate(item)};
      }
      reportObservedClock();
      schedule();
    },
    pauseObserved(){
      if(!observedReplay?.playing)return;
      observedReplay.playing=false;
      reportObservedClock();
    },
    resetObserved(){
      resetObservedClock();
      controller.start(()=>desired(active),()=>{},motion.matches,clearance);
      schedule();
    },
    physicalSpacing(value){
      physicalSpacing=value;
      if(tracked)controller.start(()=>desired(active),()=>{},motion.matches,clearance);
      schedule();
    },
    quiet(value){quiet=value;schedule();},
    roverSite(){return roverSite ? {...roverSite,active:roverActive} : null;},
    focusRover(){
      if(!roverSite || active!=='politics' || usesArchiveDate)return;
      roverActive=!roverActive;
      tracked=null;
      resetObservedClock();
      onObserved();
      onRover();
      controller.start(()=>desired(active),()=>{},motion.matches,clearance);
      schedule();
    },
    observedOptions(parent) {
      return [...observed.entries.values()].filter((item)=>item.info.parent===parent &&
          observed.available(item.info.id,utcFromTdb(day)))
        .map(({info})=>({id:info.id,name:info.name}));
    },
    scoreGroup(group){satellites.scoreGroup(group);schedule();},
    mapMode(value,onArrival) {
      cancelPreview();
      if(value===mapMode)return;
      if(active==='map') {
        Object.assign(overview[mapMode],{yaw,pitch,distance});
        ({yaw,pitch,distance}=overview[value]);
      }
      mapMode=value;
      if(active==='map' && (!controller.flying || controller.pending.chart)) {
        hoverProbe=null;
        highlighted=null;
        hover.set(0,0);
        if(!motion.matches) {
          crossing={atlas:atlasBlend,scale:scaleBlend,perspective,trail:trailBlend,chart:chartAmount};
          controller.switchChart(overviewPose,onArrival);
        } else onArrival();
      }
      schedule();
    },
    distanceRings(value){showRings=value;schedule();},
    reframe(id) {
      if(id!==active || !planets.bodies.has(id))return;
      ({yaw,pitch,zoom}=initialOrbit(id));
      composition=null;
      manualOrbit=false;
      subjectViews.delete(id);
      tracked=null;
      roverActive=false;
      resetObservedClock();
      onObserved();
      controller.start(()=>desired(active),()=>{},motion.matches,clearance);
      schedule();
    },
    ephemeris() {
      return {stamp:utcFromTdb(orbitalDay),objects:[...guides.keys()].map((id)=>{
        const body=planets.bodies.get(id);
        return {id,distance:body.distanceAU,horizons:body.ephemeris.horizons===true};
      })};
    },
    playOrbit(value){solarClock.play(value,day);schedule();},
    resetOrbit(){solarClock.live();schedule();},
    distanceToSun(id){return planets.bodies.get(id)?.distanceAU;},
    skip(){snapNextFrame=true;controller.skip();schedule();},
    projectionDate(id){return planets.projectionDate(id);},
    reset(){Object.assign(overview[mapMode],viewPresets[mapMode]);({yaw,pitch,distance}=overview[mapMode]);schedule();},
    pause(value){paused=value;previous=0;if(!value)schedule();},
    inspect(value){inspecting=value;schedule();},
    stats(options={}){
      const report={ ...metrics.report(), mode:'ultra',tier:3,pixelRatio:renderer.getPixelRatio(), active, arrived, flying:controller.flying,
        position:camera.position.toArray(), rotation:camera.quaternion.toArray(), pixelWidth:canvas.width,pixelHeight:canvas.height,
        gpu, antialias:gl.getContextAttributes()?.antialias, satellites:satellites.bodies.size, visibleSatellites:satellites.count(),
        drawCalls:renderer.info.render.calls, renderResources:{...renderer.info.memory}, scaleBlend, atlasBlend, trailBlend, mapMode,
        distanceRings:distanceRings.visible, orbitalPlaying, simulated, orbitalDay, chartAmount };
      if(options.subject) {
        const point=new THREE.Vector3();
        report.targets=[...satellites.bodies.values()].filter((body)=>body.visible&&body.record.subject===options.subject).map((body)=>{
          point.copy(body.position).project(camera);
          return { id:body.id, x:(point.x+1)*width*.5, y:(1-point.y)*height*.5, z:point.z };
        });
      }
      if(options.physics) {
        if(active==='trail')report.trail={index:trail.selected,dots:trail.screen(),day:trail.day};
        report.observed=[...observed.entries].filter(([,item])=>item.group.visible).map(([id,item])=>({
          id,name:item.info.name,distanceKm:item.distance,position:item.group.position.toArray(),ndc:item.group.position.clone().project(camera).toArray(),
          ...(id==='moon' ? {colorWidth:item.mesh.material.uniforms.albedo.value?.image.width,
            terrainWidth:item.mesh.material.uniforms.terrain.value?.image.width,faces:item.mesh.geometry.index.count/3} : {}),
          arcPoints:item.guide.visible ? item.guide.geometry.drawRange.count : 0,
          officialModel:Boolean(item.model), atmosphere:Boolean(item.haze?.visible), sunVisible:item.solarVisibility,
        }));
        report.catalogueStars=stars.count();
        report.renderedStars=stars.renderedCount();
        report.skyTextureWidth=mood.material.map?.image?.width ?? 0;
        report.zodiacalWidth=dust.resolution();
        report.planetTextureWidths=Object.fromEntries(markerBodies.filter(({entry})=>entry.map).map(({entry,globe})=>[entry.id,globe.material.uniforms.day.value.image?.width ?? 0]));
        const earth=planets.bodies.get('english');
        report.earthNightWidth=earth.globe.material.uniforms.night.value.image?.width ?? 0;
        report.cloudWidth=earth.globe.material.uniforms.cloud.value.image?.width ?? 0;
        report.cloudProjection=earth.globe.material.uniforms.gridTransform.value.x ? 'mercator' : 'equirectangular';
        report.earthSphereSegments=earth.globe.geometry.parameters.widthSegments;
        report.atmosphereSteps=earth.atmosphere.material.defines.AIR_SAMPLES;
        report.earthTextureFiltering=earth.globe.material.uniforms.day.value.anisotropy;
        report.ringSegments=planets.bodies.get('computing').rings.ring.geometry.parameters.thetaSegments;
        report.drawingBuffer=[gl.drawingBufferWidth,gl.drawingBufferHeight];
        report.starExposure=starExposure;
        report.zodiacalUpdates=dust.updates();
        report.moonlight=earth.globe.material.uniforms.moonlight.value.toArray();
        report.lunarMemory=memoryStamp;
        report.lunarPhase=observed.entries.get('moon').phase;
        report.stamp=utcFromTdb(day);
        report.earthCloudDate=planets.projectionDate('english');
        report.measuredEarthFrame=planets.bodies.get('english').measuredOrientation;
        report.ultraviolet=planets.bodies.get('exam').globe.material.uniforms.ultraviolet.value;
        report.solarDiscDate=planets.projectionDate('exam');
        report.solarPhotosphereDate=planets.bodies.get('exam').continuumDate;
        report.earthTextureWidth=planets.bodies.get('english').globe.material.uniforms.day.value.image?.width ?? 0;
        report.solarAtlasReady=planets.bodies.get('exam').globe.material.uniforms.ready.value===1;
        report.pass=pass?.read(planets.bodies.get('english')) ?? null;
        report.observedReplay=observedReplay ? {...observedReplay} : null;
        report.observedSpacing=spacingBlend;
        report.groundTrack=observed.groundTrack();
        report.groundFootprint=observed.groundFootprint();
        report.roverSite=roverSiteMarker.visible ? roverSite : null;
        report.relayModel=Boolean(planets.bodies.get('logs').stationModel);
        report.studyTerrain=satellites.hasDetail();
        report.ephemeris=Object.fromEntries([...guides.keys()].map((id)=>[id,planets.bodies.get(id).ephemeris]));
        report.sunlight=Object.fromEntries([...guides.keys()].map((id)=>[id,planets.bodies.get(id).globe.material.uniforms.sunlightGain.value]));
        report.renderedBodies=Object.fromEntries(markerBodies.map(({entry,position,group})=>[entry.id,
          {position:position.toArray(),radius:entry.radius*group.scale.x,
            sunRay:entry.subject ? planets.bodies.get(entry.id).emitter.clone().sub(position).normalize().toArray() : null,ndc:position.clone().project(camera).toArray()}]));
        report.shadowCasters=Object.fromEntries([...guides.keys()].map((id)=>[id,planets.bodies.get(id).globe.material.uniforms.casterCount.value]));
      }
      return report;
    },
    dispose(){
      disposed=true; clearTimeout(holdTimer); clearInterval(observationClock); cancelAnimationFrame(frame); if(precompile)cancelIdle(precompile);
      if(linkJob)cancelIdle(linkJob);
      listener.abort();observer.disconnect();
      trail.dispose();sunrise.dispose();optics.dispose();stars.dispose();dust.dispose();locators.dispose();exhibits.dispose();observed.dispose();satellites.dispose();planets.dispose();models.dispose();assets.dispose();
      roverSiteMarker.geometry.dispose();roverSiteMarker.material.dispose();
      world.traverse((object)=>{
        if(!object.isMesh && object.geometry){object.geometry.dispose();object.material?.map?.dispose();object.material?.dispose();}
      });
      mood.geometry.dispose();mood.material.dispose();renderer.dispose();
    },
  };
}
