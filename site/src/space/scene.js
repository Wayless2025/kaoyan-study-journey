import * as THREE from 'three';
import { byPlanet, catalog, createTextureCache, createWorlds } from './worlds.js';
import { Flight, pose } from './flight.js';
import { Quality } from './quality.js';
import { createSatellites } from './satellites.js';

export { catalog };

const { clamp } = THREE.MathUtils;
const radians = THREE.MathUtils.degToRad;

function makeLayeredStars() {
  const vertices = [];
  const colors = [];
  let seed = 11408;
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed / 4294967296;
  }
  for(let layer=0; layer<3; layer++){
    for(let i=0; i<[88,410,1650][layer]; i++){
      const phi = random() * Math.PI * 2;
      const inclination = Math.acos(2 * random() - 1);
      const r = (layer===0 ? 18 : layer===1 ? 40 : 82) + random() * 30;
      vertices.push(r*Math.sin(inclination)*Math.cos(phi),r*Math.cos(inclination),r*Math.sin(inclination)*Math.sin(phi));
      const brightness = .14 + .76 * random()**3;
      colors.push(brightness*(.85+random()*.15),brightness*(.86+random()*.14),brightness);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const stamp=document.createElement('canvas');stamp.width=stamp.height=32;
  const context=stamp.getContext('2d');
  const light=context.createRadialGradient(16,16,0,16,16,16);
  light.addColorStop(0,'rgba(255,255,255,1)');
  light.addColorStop(.24,'rgba(255,255,255,.62)');
  light.addColorStop(1,'rgba(255,255,255,0)');
  context.fillStyle=light;context.fillRect(0,0,32,32);
  return new THREE.Points(geometry,new THREE.PointsMaterial({
    map:new THREE.CanvasTexture(stamp), vertexColors:true, size:.056, sizeAttenuation:true, transparent:true, opacity:.84, depthWrite:false,
  }));
}

function traceTrajectory(checkins) {
  const path = new THREE.Group();
  const count = Math.max(1,checkins.length-1);
  const points = checkins.map((_,index) => {
    const t = index/count;
    return new THREE.Vector3(10+t*29, -.8+Math.sin(t*8)*1.6+t*3.8, 1-t*36);
  });
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: '#b0c8de', transparent:true, opacity:.66 }));
  const dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.PointsMaterial({color:'#e1ecf6',size:.19,sizeAttenuation:true,transparent:true,opacity:.8}));
  path.add(line,dots);
  path.visible = false;
  return {path, show(cutoff) {
    const visible=cutoff ? checkins.filter(({date})=>date<=cutoff).length : checkins.length;
    line.geometry.setDrawRange(0,visible); dots.geometry.setDrawRange(0,visible);
  }};
}

function circularCamera(target, yaw, pitch, distance, horizontal=0, vertical=0) {
  const reach = Math.cos(pitch)*distance;
  return pose(target.x + Math.sin(yaw)*reach,target.y + Math.sin(pitch)*distance,target.z + Math.cos(yaw)*reach,
    target.x,target.y,target.z,horizontal,vertical);
}

export function startSpace({canvas, labels, checkins, records, onSelect, onHover, onReady, onQuality, onLost}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias:false, powerPreference:'high-performance', alpha:false });
  } catch {
    return null;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.19;
  renderer.setClearColor(0x04050a);
  const gl=renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(43,1,.08,270);
  const assets = createTextureCache(renderer);
  const mood = new THREE.Mesh(new THREE.SphereGeometry(230,32,20),new THREE.MeshBasicMaterial({
    color:'#64738c',side:THREE.BackSide,depthWrite:false,toneMapped:false,
  }));
  mood.renderOrder = -10;
  mood.rotation.set(0,-.9,.2);
  world.add(mood,makeLayeredStars());
  assets.get('sky').then((texture)=>{
    mood.material.map=texture;
    mood.material.color.set('#5d6e92');
    mood.material.needsUpdate=true;
    schedule();
  }).catch(()=>{ mood.material.color.set('#05070c'); });
  mood.material.color.set('#05070c');
  const trail = traceTrajectory(checkins);
  const path = trail.path;
  world.add(path);

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 700px)');
  const listener = new AbortController();
  const events = {signal:listener.signal};
  let frame = 0, previous = 0, time = 0, width=1, height=1;
  let active = 'home', arrived = 'home', paused = false, disposed = false;
  let yaw=.14, pitch=.51, distance=94;
  const overview = {yaw,pitch,distance};
  const subjectViews = new Map();
  let zoom=1;
  const mouse = new THREE.Vector2();
  const hover = new THREE.Vector2();
  const center = new THREE.Vector3(-2,2,-13);
  const projected = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointers = new Map();
  let drag=null;
  let pinch=0;
  let offsetX=Infinity, offsetY=Infinity;
  const quality = new Quality(size,onQuality,/swiftshader|llvmpipe|software|warp/i.test(gpu));
  const planets = createWorlds(world,assets,schedule);
  const satellites = createSatellites(world,planets.bodies,records,assets,schedule);
  const guidePoints=[];
  const sun=planets.bodies.get('exam').position;
  for (const {entry,position} of planets.bodies.values()) {
    if (!entry.subject) continue;
    const direction=position.clone().sub(sun).normalize();
    guidePoints.push(sun.clone().addScaledVector(direction,byPlanet.get('exam').radius*2.4),
      position.clone().addScaledVector(direction,-entry.radius*1.3));
  }
  const guides=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(guidePoints),
    new THREE.LineBasicMaterial({color:0x6c8199,transparent:true,opacity:.14}));
  world.add(guides);
  const controller = new Flight(camera,desired('home'));
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 150));
  const cancelIdle = window.cancelIdleCallback ?? clearTimeout;
  let precompile;

  function desired(id) {
    if (id==='home') return pose(.22+hover.x*.27,.38-hover.y*.13,8.1,0,0,0,mobile.matches ? -.225 : -.254,mobile.matches ? -.195 : .013);
    if (id==='map') return circularCamera(center,yaw,pitch,distance*(mobile.matches?1.58:1));
    if (id==='trail') return pose(38+hover.x,22.5,26,23,.65,-14,mobile.matches ? -.15 : -.12,-.035);
    const moon=satellites.bodies.get(id);
    if (moon) {
      const target=moon.position;
      const azimuth=Math.atan2(target.x-moon.parent.position.x,target.z-moon.parent.position.z);
      return circularCamera(target,azimuth+yaw,pitch,moon.orbit.size*7.8*zoom,mobile.matches ? 0 : -.18,mobile.matches ? -.14 : .01);
    }
    const item = planets.bodies.get(id);
    if (!item) return pose(12,21,48,0,0,0);
    const radius = item.entry.radius;
    const target = item.position;
    if (item.entry.subject) return circularCamera(target,yaw,pitch,radius*(mobile.matches?9.1:6.4)*zoom,
      mobile.matches ? -.04 : -.12,mobile.matches ? -.1 : .01);
    return circularCamera(target,yaw,pitch,radius*4.6*zoom,mobile.matches ? 0 : -.2);
  }

  function avoid(position) {
    for (const {entry,position:center} of planets.bodies.values()) {
      const buffer=entry.radius*1.16+.13;
      const offset=position.clone().sub(center);
      const distance=offset.length();
      if (distance>0 && distance<buffer) position.addScaledVector(offset,buffer/distance-1);
    }
  }

  function size() {
    if (disposed) return;
    width=Math.max(1,canvas.clientWidth);
    height=Math.max(1,canvas.clientHeight);
    renderer.setPixelRatio(quality.ratio());
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    offsetX=offsetY=Infinity;
    planets.quality(quality.tier===0);
    schedule();
  }

  function layoutLabels() {
    const assigned=[];
    for (const def of catalog) {
      const button = labels.get(def.id);
      if (arrived!=='map' || controller.flying) {
        if (!button.hidden) button.hidden=true;
        continue;
      }
      projected.copy(planets.bodies.get(def.id).position).project(camera);
      const x=(projected.x+1)*width*.5;
      const y=(1-projected.y)*height*.5 + (mobile.matches ? 15 : 25);
      const outside=x<41 || x>width-41 || y<58 || y>height-65 || projected.z>1
        || assigned.some(({x:lastX,y:lastY})=>Math.abs(x-lastX)<66 && Math.abs(y-lastY)<32);
      if (button.hidden!==outside) button.hidden=outside;
      if (!outside) {
        assigned.push({x,y});
        button.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
      }
    }
  }

  function render(timestamp) {
    frame=0;
    if(disposed || document.hidden || paused) return;
    const milliseconds=previous ? timestamp-previous : 16.7;
    previous=timestamp;
    const dt=Math.min(.2,milliseconds/1000);
    time+=dt;
    quality.record(milliseconds,!motion.matches);
    planets.update(time,!motion.matches);
    const inSpace=active!=='home' || controller.flying;
    satellites.draw(time, active, inSpace);
    controller.update(dt,desired(active),!motion.matches,avoid);
    if (Math.abs(offsetX-controller.offsetX)>.00012 || Math.abs(offsetY-controller.offsetY)>.00012) {
      offsetX=controller.offsetX; offsetY=controller.offsetY;
      camera.setViewOffset(width,height,width*offsetX,height*offsetY,width,height);
    }
    mood.position.copy(camera.position);
    mood.visible = !quality.software || quality.tier > 0;
    path.visible=active==='trail';
    guides.visible=active==='map'&&!controller.flying;
    satellites.lightNear(camera);
    const overviewVisible=controller.position.length()>13 && (active!=='home' || controller.flying);
    for(const {entry,group} of planets.bodies.values())group.visible=entry.id==='english'||overviewVisible||active!=='home'&&!controller.flying;
    renderer.render(world,camera);
    layoutLabels();
    if (!motion.matches || controller.flying || drag) schedule();
  }

  function schedule() {
    if (!frame && !disposed) frame=requestAnimationFrame(render);
  }

  function hit(event) {
    if (controller.flying || active==='home') return null;
    const rect=canvas.getBoundingClientRect();
    mouse.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    raycaster.setFromCamera(mouse,camera);
    const planet=raycaster.intersectObjects(planets.pickables,false)[0];
    if (active==='map') return planet?.object.userData.body;
    const parent=satellites.bodies.get(active)?.parent.entry.id ?? active;
    return satellites.pick(raycaster.ray,parent,controller.position.distanceTo(controller.target)*(mobile.matches ? .031 : .014),planet?.distance ?? Infinity);
  }

  function reportHover(id,event) {
    canvas.classList.toggle('picking',Boolean(id));
    onHover(id,{x:event.clientX,y:event.clientY});
  }

  canvas.addEventListener('pointerdown',(event)=>{
    if(event.button!==0 && event.pointerType!=='touch') return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size===2){
      const [a,b]=[...pointers.values()];
      pinch=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
      if(drag) drag.moved=true;
    }else if(pointers.size===1) {
      drag={x:event.clientX,y:event.clientY,yaw,pitch,moved:false};
    }
    canvas.setPointerCapture(event.pointerId);
  },events);

  canvas.addEventListener('pointermove',(event)=>{
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(active!=='home' && pointers.size===2 && !controller.flying) {
      const [a,b]=[...pointers.values()];
      const next=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
      magnify(pinch/next);
      pinch=next; schedule(); return;
    }
    if (!drag) {
      hover.set(event.clientX/width*2-1,event.clientY/height*2-1);
      if(active!=='home') reportHover(hit(event),event);
      schedule(); return;
    }
    if(controller.flying || ['home','trail'].includes(active)) return;
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    if(Math.hypot(dx,dy)<6 && !drag.moved) return;
    drag.moved=true;
    canvas.classList.add('grabbing');
    yaw=drag.yaw-dx*.006;
    pitch=clamp(drag.pitch+dy*.004,.12,1.17);
    schedule();
  },events);

  function release(event) {
    const tap=drag && !drag.moved && pointers.size===1;
    pointers.delete(event.pointerId);
    if(tap && event.type==='pointerup') {
      const id=hit(event);
      if(id) onSelect(id);
    }
    if(!pointers.size) drag=null;
    canvas.classList.remove('grabbing');
  }
  canvas.addEventListener('pointerup',release,events);
  canvas.addEventListener('pointercancel',release,events);
  canvas.addEventListener('pointerleave',(event)=>{
    hover.set(0,0);
    reportHover(null,event);
    schedule();
  },events);

  function magnify(factor) {
    if (active==='map') distance=clamp(distance*factor,50,150);
    else zoom=clamp(zoom*factor,.62,1.64);
  }
  canvas.addEventListener('wheel',(event)=>{
    if(active==='home' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    magnify(Math.exp(event.deltaY*.0011));
    schedule();
  },{...events,passive:false});
  canvas.addEventListener('keydown',(event)=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(event.key) || active==='home') return;
    event.preventDefault();
    if(event.key==='ArrowLeft') yaw-=radians(7);
    if(event.key==='ArrowRight') yaw+=radians(7);
    if(event.key==='ArrowUp') pitch=clamp(pitch+.09,.12,1.17);
    if(event.key==='ArrowDown') pitch=clamp(pitch-.09,.12,1.17);
    if(event.key==='-') magnify(1.11);
    if(['+','='].includes(event.key)) magnify(.9);
    schedule();
  },events);

  const handleMotion = ()=>{if(motion.matches)controller.skip();schedule();};
  motion.addEventListener('change',handleMotion,events);
  document.addEventListener('visibilitychange',()=>{previous=0;schedule();},events);
  canvas.addEventListener('webglcontextlost',(event)=>{ event.preventDefault(); paused=true; onLost(); },events);
  size();
  onQuality(quality.mode,quality.tier);
  planets.initial.then(()=>{
    if(disposed)return;
    onReady();
    schedule();
    precompile=idle(()=>{
      if (disposed) return;
      renderer.compileAsync(world,camera).catch(()=>{});
      for(const id of ['politics','math','computing']) planets.load(id);
      if(quality.tier===2 && !navigator.connection?.saveData) planets.load('english',true);
    });
  });

  function flyTo(id, callback) {
    if(id===active && !controller.flying){ callback(); return; }
    if(active==='map') Object.assign(overview,{yaw,pitch,distance});
    if(byPlanet.get(active)?.subject) subjectViews.set(active,{yaw,pitch,zoom});
    active=id;
    hover.set(0,0);
    if(id==='map') ({yaw,pitch,distance}=overview);
    else ({yaw,pitch,zoom}=subjectViews.get(id) ?? {yaw:.22,pitch:.44,zoom:1});
    if(byPlanet.has(id)) planets.load(id,quality.tier>0);
    const resolve=()=>{
      arrived=id;
      callback();
    };
    controller.start(()=>desired(id),resolve,motion.matches);
    layoutLabels();
    schedule();
  }

  return {
    flyTo,
    filter(cutoff, group, ids) { satellites.filter(cutoff,group,ids); trail.show(cutoff); schedule(); },
    skip(){controller.skip();schedule();},
    reset(){Object.assign(overview,{yaw:.14,pitch:.51,distance:94});({yaw,pitch,distance}=overview);schedule();},
    pause(value){paused=value;previous=0;if(!value)schedule();},
    setQuality(value){quality.setMode(value);},
    stats(options={}){
      const report={ ...quality.report(), active, arrived, flying:controller.flying,
        position:camera.position.toArray(), pixelWidth:canvas.width,pixelHeight:canvas.height,
        gpu, satellites:satellites.bodies.size, visibleSatellites:satellites.count(), drawCalls:renderer.info.render.calls };
      if(options.subject) {
        const point=new THREE.Vector3();
        report.targets=[...satellites.bodies.values()].filter((body)=>body.visible&&body.record.subject===options.subject).map((body)=>{
          point.copy(body.position).project(camera);
          return { id:body.id, x:(point.x+1)*width*.5, y:(1-point.y)*height*.5, z:point.z };
        });
      }
      return report;
    },
    dispose(){
      disposed=true; cancelAnimationFrame(frame); if(precompile)cancelIdle(precompile);
      listener.abort();observer.disconnect();
      satellites.dispose();planets.dispose();assets.dispose();
      world.traverse((object)=>{
        if(!object.isMesh && object.geometry){object.geometry.dispose();object.material?.map?.dispose();object.material?.dispose();}
      });
      mood.geometry.dispose();mood.material.dispose();renderer.dispose();
    },
  };
}
