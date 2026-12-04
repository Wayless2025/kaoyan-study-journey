import * as THREE from 'three';
import { byPlanet, catalog, createTextureCache, createWorlds } from './worlds.js';
import { Flight, pose } from './flight.js';
import { Quality } from './quality.js';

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
    for(let i=0; i<[180,800,1450][layer]; i++){
      const phi = random() * Math.PI * 2;
      const inclination = Math.acos(2 * random() - 1);
      const r = (layer===0 ? 18 : layer===1 ? 40 : 82) + random() * 30;
      vertices.push(r*Math.sin(inclination)*Math.cos(phi),r*Math.cos(inclination),r*Math.sin(inclination)*Math.sin(phi));
      const brightness = .25 + .72 * random()**2;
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
  light.addColorStop(.35,'rgba(255,255,255,.7)');
  light.addColorStop(1,'rgba(255,255,255,0)');
  context.fillStyle=light;context.fillRect(0,0,32,32);
  return new THREE.Points(geometry,new THREE.PointsMaterial({
    map:new THREE.CanvasTexture(stamp), vertexColors:true, size:.081, sizeAttenuation:true, transparent:true, opacity:.86, depthWrite:false,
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
  return path;
}

function circularCamera(target, yaw, pitch, distance, horizontal=0, vertical=0) {
  const reach = Math.cos(pitch)*distance;
  return pose(target.x + Math.sin(yaw)*reach,target.y + Math.sin(pitch)*distance,target.z + Math.cos(yaw)*reach,
    target.x,target.y,target.z,horizontal,vertical);
}

export function startSpace({canvas, labels, checkins, onSelect, onHover, onReady, onQuality, onLost}) {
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
    mood.material.color.set('#7887ae');
    mood.material.needsUpdate=true;
    schedule();
  }).catch(()=>{ mood.material.color.set('#05070c'); });
  mood.material.color.set('#05070c');
  const path = traceTrajectory(checkins);
  world.add(path);

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 700px)');
  const listener = new AbortController();
  const events = {signal:listener.signal};
  let frame = 0, previous = 0, time = 0, width=1, height=1;
  let active = 'home', arrived = 'home', paused = false, disposed = false;
  let yaw=.18, pitch=.49, distance=79;
  const overview = {yaw,pitch,distance};
  const mouse = new THREE.Vector2();
  const hover = new THREE.Vector2();
  const center = new THREE.Vector3(-1,1.3,-12);
  const projected = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointers = new Map();
  let drag=null;
  let pinch=0;
  let offsetX=Infinity, offsetY=Infinity;
  const quality = new Quality(size,onQuality,/swiftshader|llvmpipe|software|warp/i.test(gpu));
  const planets = createWorlds(world,assets,schedule);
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
    const item = planets.bodies.get(id);
    if (!item) return pose(12,21,48,0,0,0);
    const radius = item.entry.radius;
    const target = item.position;
    return pose(target.x+Math.sin(yaw)*radius*3.42,target.y+Math.sin(pitch)*radius*2.25,
      target.z+Math.cos(yaw)*radius*3.65,target.x,target.y,target.z,mobile.matches ? -.16 : -.23,mobile.matches ? -.15 : .02);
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
    for (const def of catalog) {
      const button = labels.get(def.id);
      if (arrived!=='map' || controller.flying) {
        if (!button.hidden) button.hidden=true;
        continue;
      }
      projected.copy(planets.bodies.get(def.id).position).project(camera);
      const x=(projected.x+1)*width*.5;
      const y=(1-projected.y)*height*.5 + (mobile.matches ? 15 : 25);
      const outside=x<34 || x>width-34 || y<88 || y>height-118 || projected.z>1;
      if (button.hidden!==outside) button.hidden=outside;
      if (!outside) button.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translateX(-50%)`;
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
    controller.update(dt,desired(active),!motion.matches);
    if (Math.abs(offsetX-controller.offsetX)>.00012 || Math.abs(offsetY-controller.offsetY)>.00012) {
      offsetX=controller.offsetX; offsetY=controller.offsetY;
      camera.setViewOffset(width,height,width*offsetX,height*offsetY,width,height);
    }
    mood.position.copy(camera.position);
    mood.visible = !quality.software || quality.tier > 0;
    path.visible=active==='trail';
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
    if (active!=='map' || controller.flying) return null;
    const rect=canvas.getBoundingClientRect();
    mouse.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    raycaster.setFromCamera(mouse,camera);
    return raycaster.intersectObjects(planets.pickables,false)[0]?.object.userData.body;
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
    if(active==='map' && pointers.size===2) {
      const [a,b]=[...pointers.values()];
      const next=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
      distance=clamp(distance*pinch/next,45,130);
      pinch=next; schedule(); return;
    }
    if (!drag) {
      hover.set(event.clientX/width*2-1,event.clientY/height*2-1);
      if(active==='map') reportHover(hit(event),event);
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

  canvas.addEventListener('wheel',(event)=>{
    if(active!=='map' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    distance=clamp(distance*Math.exp(event.deltaY*.0011),45,130);
    schedule();
  },{...events,passive:false});
  canvas.addEventListener('keydown',(event)=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(event.key) || active==='home') return;
    event.preventDefault();
    if(event.key==='ArrowLeft') yaw-=radians(7);
    if(event.key==='ArrowRight') yaw+=radians(7);
    if(event.key==='ArrowUp') pitch=clamp(pitch+.09,.12,1.17);
    if(event.key==='ArrowDown') pitch=clamp(pitch-.09,.12,1.17);
    if(event.key==='-' && active==='map') distance=clamp(distance*1.11,45,130);
    if(['+','='].includes(event.key) && active==='map') distance=clamp(distance*.9,45,130);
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
    active=id;
    hover.set(0,0);
    if(id==='map') ({yaw,pitch,distance}=overview);
    else {yaw=.15;pitch=.14;}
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
    skip(){controller.skip();schedule();},
    reset(){Object.assign(overview,{yaw:.18,pitch:.49,distance:79});({yaw,pitch,distance}=overview);schedule();},
    pause(value){paused=value;previous=0;if(!value)schedule();},
    setQuality(value){quality.setMode(value);},
    stats(){
      return { ...quality.report(), active, arrived, flying:controller.flying,
        position:camera.position.toArray(), pixelWidth:canvas.width,pixelHeight:canvas.height,
        gpu };
    },
    dispose(){
      disposed=true; cancelAnimationFrame(frame); if(precompile)cancelIdle(precompile);
      listener.abort();observer.disconnect();
      planets.dispose();assets.dispose();
      world.traverse((object)=>{
        if(!object.isMesh && object.geometry){object.geometry.dispose();object.material?.map?.dispose();object.material?.dispose();}
      });
      mood.geometry.dispose();mood.material.dispose();renderer.dispose();
    },
  };
}
