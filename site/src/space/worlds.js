import * as THREE from 'three';

export const catalog = [
  { id:'english', name:'英语一', subject:'英语一', tag:'近地轨道', position:[0,0,0], radius:3.05, map:'earth', atmosphere:'#72a9ff', tilt:-.19, spin:.022, rotation:1.74, period:1180 },
  { id:'politics', name:'政治', subject:'政治', tag:'红砂航区', position:[22,3.3,-6], radius:2.8, map:'mars', atmosphere:'#b87964', tilt:.30, spin:.016, rotation:.9, period:890 },
  { id:'math', name:'数学', subject:'数学', tag:'陨石高原', position:[-28,-3,-28], radius:2.58, map:'mercury', atmosphere:'#ac997d', tilt:-.09, spin:.013, rotation:2.38, period:640 },
  { id:'computing', name:'408', subject:'408', tag:'环面观测站', position:[15,1,-35], radius:4.8, map:'saturn', atmosphere:'#e4b996', rings:true, tilt:-.34, spin:.035, rotation:.3, period:1500 },
  { id:'exam', name:'初试', tag:'航行终点', position:[-16,11,9], radius:1.75, sun:true },
  { id:'trail', name:'航迹', tag:'背诵打卡', position:[27,4,-24], radius:.76, marker:'#92becb' },
  { id:'logs', name:'日志', tag:'备考日记', position:[-26,5,-29], radius:.8, marker:'#d9c4a9' },
];

export const byPlanet = new Map(catalog.map((item) => [item.id, item]));
const sunPosition = new THREE.Vector3(...byPlanet.get('exam').position);
const black = new THREE.DataTexture(new Uint8Array([0,0,0,255]), 1, 1);
black.needsUpdate = true;

const geometry = new THREE.SphereGeometry(1, 72, 44);
const front = new THREE.SphereGeometry(1, 96, 64);
const small = new THREE.SphereGeometry(1, 36, 22);

export function createTextureCache(renderer) {
  const loader = new THREE.TextureLoader();
  const textures = new Map();
  return {
    get(name, color = true) {
      if (!textures.has(name)) {
        const promise = loader.loadAsync(`./assets/worlds/${name}.webp`).then((texture) => {
          texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          texture.wrapS = THREE.RepeatWrapping;
          texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          return texture;
        });
        textures.set(name, promise);
      }
      return textures.get(name);
    },
    dispose() {
      for (const promise of textures.values()) promise.then((texture) => texture.dispose()).catch(() => {});
      textures.clear();
    },
  };
}

const vertex = `
  varying vec2 tex;
  varying vec3 point;
  varying vec3 vNormal;
  void main() {
    tex = uv;
    point = (modelMatrix * vec4(position, 1.)).xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
  }
`;

const planetFragment = `
  uniform sampler2D day;
  uniform sampler2D normalMap;
  uniform sampler2D water;
  uniform sampler2D night;
  uniform sampler2D cloud;
  uniform sampler2D rings;
  uniform vec3 sun;
  uniform vec3 body;
  uniform vec3 ringAxis;
  uniform float radius;
  uniform float earth;
  uniform float hasRings;
  uniform float cloudOffset;
  uniform float economy;
  uniform vec3 baseTone;
  varying vec2 tex;
  varying vec3 point;
  varying vec3 vNormal;

  vec3 bump(vec3 n, vec3 mapN) {
    vec3 px = dFdx(point), py = dFdy(point);
    vec2 tx = dFdx(tex), ty = dFdy(tex);
    vec3 t = normalize(px * ty.y - py * tx.y);
    vec3 b = normalize(py * tx.x - px * ty.x);
    return normalize(mat3(t, b, n) * mapN);
  }

  void main() {
    vec3 baseNormal = normalize(vNormal);
    vec3 surface = texture2D(day, tex).rgb * baseTone;
    vec3 toSun = normalize(sun - point);
    vec3 toEye = normalize(cameraPosition - point);
    vec3 n = baseNormal;
    float smoothness = 0.;
    if (earth > .5) {
      if(economy < .5) {
        vec3 mapN = texture2D(normalMap, tex).rgb * 2. - 1.;
        if (length(mapN.xy) > .004) n = normalize(mix(n, bump(n, mapN), .21));
      }
      smoothness = texture2D(water, tex).r;
    }
    float solar = dot(n, toSun);
    float dawn = smoothstep(-.09, .18, solar);
    float daylight = max(0., solar);
    float shadow = 1.;
    if (earth > .5) {
      float cloudShadow = texture2D(cloud, tex + vec2(cloudOffset - .004, .003)).r;
      shadow *= 1. - .28 * pow(cloudShadow, 1.3) * dawn;
    }
    if (hasRings > .5) {
      float incidence = dot(toSun, ringAxis);
      if (abs(incidence) > .0001) {
        float travel = -dot(point - body, ringAxis) / incidence;
        float across = length(point + toSun * travel - body) / radius;
        if (travel > 0. && across > 1.29 && across < 2.34) {
          shadow *= 1. - texture2D(rings, vec2((across - 1.29) / 1.05,.5)).a * .62;
        }
      }
    }
    float diffuse = (.013 + daylight * 1.18 * shadow);
    float sheen = pow(max(0.,dot(n,normalize(toSun + toEye))), mix(36.,112.,smoothness)) * smoothness * daylight * .16;
    vec3 outColor = surface * diffuse * mix(vec3(1.08,.85,.73), vec3(1.15,1.11,1.), dawn) + sheen;
    if (earth > .5) outColor += texture2D(night,tex).rgb * (1. - dawn) * .19;
    gl_FragColor = vec4(outColor, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const cloudFragment = `
  uniform sampler2D cloud;
  uniform vec3 sun;
  varying vec2 tex;
  varying vec3 point;
  varying vec3 vNormal;
  void main() {
    float mask = texture2D(cloud, tex).r;
    vec3 n = normalize(vNormal);
    float solar = dot(n,normalize(sun-point));
    float light = .02 + .92 * max(0.,solar);
    float alpha = smoothstep(.07,.86,mask) * .85;
    vec3 shading = vec3(.86,.91,1.) * light;
    gl_FragColor = vec4(shading,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const atmosphereFragment = `
  uniform vec3 color;
  uniform vec3 body;
  uniform vec3 sun;
  uniform float radius;
  uniform float shell;
  uniform float economy;
  varying vec3 point;
  vec2 impact(vec3 rayOrigin, vec3 ray, float r) {
    float b = dot(rayOrigin,ray);
    float d = b * b - dot(rayOrigin,rayOrigin) + r*r;
    if (d < 0.) return vec2(1.,-1.);
    float split = sqrt(d);
    return vec2(-b-split,-b+split);
  }
  void main() {
    vec3 eye = cameraPosition - body;
    vec3 ray = normalize(point-cameraPosition);
    vec2 top = impact(eye, ray, shell);
    vec2 ground = impact(eye, ray, radius);
    float start = max(0.,top.x);
    float finish = ground.y >= ground.x && ground.x > start ? min(top.y,ground.x) : top.y;
    float path = max(0.,finish-start);
    float lightDepth = 0.;
    float steps = economy > .5 ? 1. : 6.;
    for(int i=0;i<6;i++){
      if(float(i)>=steps) break;
      vec3 samplePoint = eye + ray * (start + path * (float(i)+.5)/steps);
      float altitude = max(0., length(samplePoint)-radius);
      float density = exp(-altitude / ((shell-radius) * .34));
      float solar = dot(normalize(samplePoint),normalize(sun-body-samplePoint));
      lightDepth += density * smoothstep(-.18,.43,solar);
    }
    float glow = 1.-exp(-lightDepth * 6. / steps * path / (shell-radius) * .038);
    gl_FragColor = vec4(color * .68, glow * .88);
    #include <colorspace_fragment>
  }
`;

function glowTexture() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 128;
  const context = sheet.getContext('2d');
  const g = context.createRadialGradient(64,64,1,64,64,64);
  g.addColorStop(0,'rgba(255,255,255,.87)');
  g.addColorStop(.18,'rgba(255,255,255,.39)');
  g.addColorStop(.45,'rgba(255,255,255,.08)');
  g.addColorStop(1,'rgba(255,255,255,0)');
  context.fillStyle = g;
  context.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(sheet);
}

function ringsMesh(radius, textures, axis) {
  const shape = new THREE.RingGeometry(radius * 1.29, radius * 2.34, 128);
  const dots = shape.attributes.position;
  const uv = shape.attributes.uv;
  for (let i=0; i<dots.count; i++) {
    const r = Math.hypot(dots.getX(i),dots.getY(i)) / radius;
    uv.setXY(i, (r-1.29)/1.05, .5);
  }
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { sun: { value: sunPosition }, body:{ value: new THREE.Vector3() }, radius:{ value: radius }, atlas:{ value: black }, axis:{ value: axis } },
    fragmentShader: `
      varying vec2 tex;
      varying vec3 point;
      uniform vec3 sun;
      uniform vec3 body;
      uniform vec3 axis;
      uniform float radius;
      uniform sampler2D atlas;
      void main() {
        vec4 rings = texture2D(atlas,tex);
        vec3 ray = normalize(sun-point);
        vec3 offset = point-body;
        float t = -dot(offset,ray);
        float shaded = t > 0. && length(offset+t*ray) < radius ? .17 : 1.;
        float opacity = rings.a * .83;
        if (opacity < .013) discard;
        gl_FragColor = vec4(rings.rgb * shaded * (.48 + .33 * abs(dot(axis, ray))), opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ring = new THREE.Mesh(shape, material);
  ring.rotation.x = -Math.PI / 2;
  const orbit = new THREE.Group();
  orbit.rotation.z = -.28;
  orbit.rotation.x = .19;
  orbit.add(ring);
  textures.get('ring').then((asset) => { material.uniforms.atlas.value = asset; }).catch(() => {});
  return { orbit, ring };
}

function starMaterial(textures, requestFrame) {
  const material = new THREE.ShaderMaterial({
    vertexShader:vertex,
    uniforms:{ atlas:{value:black}, clock:{value:0}, ready:{value:0} },
    fragmentShader:
      'varying vec2 tex; varying vec3 point; varying vec3 vNormal; uniform sampler2D atlas; uniform float clock; uniform float ready;\n'+
      'void main(){ vec2 motion=vec2(sin(tex.y*31.+clock*.17)*.004,cos(tex.x*44.-clock*.1)*.002);\n'+
      'vec3 surface=texture2D(atlas,tex+motion).rgb;\n'+
      'float rim=pow(clamp(dot(normalize(cameraPosition-point),normalize(vNormal)),0.,1.),.35);\n'+
      'float arc=.83+.17*sin(tex.x*21.+tex.y*13.+clock*.32);\n'+
      'gl_FragColor=vec4(mix(vec3(2.4,.7,.18),surface*2.7,ready)*(.56+.44*rim)*arc,1.);\n'+
      '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  textures.get('sun').then((asset)=>{material.uniforms.atlas.value=asset;material.uniforms.ready.value=1;requestFrame();}).catch(()=>{});
  return material;
}

export function createWorlds(scene, textures, requestFrame, priority = 'home') {
  const bodies = new Map();
  const halo = glowTexture();
  const pending = new Map();

  for (const entry of catalog) {
    const group = new THREE.Group();
    group.position.set(...entry.position);
    const position = group.position;
    const { radius, sun, marker, map } = entry;
    const ringAxis = new THREE.Vector3(0,1,0);
    const sphereGeometry = marker ? new THREE.IcosahedronGeometry(1,0) : entry.id === 'english' ? front : sun ? small : geometry;
    let globeMaterial, clouds, atmosphere, rings;

    if (sun || marker) {
      globeMaterial = sun ? starMaterial(textures,requestFrame) : new THREE.MeshLambertMaterial({color:marker,flatShading:true});
      const light = new THREE.Sprite(new THREE.SpriteMaterial({
        color: sun ? '#ee9c5b' : marker, map:halo, transparent:true, opacity:sun ? .74 : .13,
        blending:THREE.AdditiveBlending, depthWrite:false,
      }));
      light.scale.setScalar(radius*(sun ? 8.5 : 4));
      group.add(light);
      if(marker) {
        const collar=new THREE.Mesh(new THREE.TorusGeometry(radius*1.4,.031,6,64),new THREE.MeshBasicMaterial({color:marker}));
        collar.rotation.set(1.23,.34,.28);
        group.add(collar);
      }
    } else {
      globeMaterial = new THREE.ShaderMaterial({
        vertexShader: vertex, fragmentShader: planetFragment,
        uniforms:{
          day:{ value:black }, normalMap:{ value:black }, water:{ value:black }, night:{ value:black },
          cloud:{ value:black }, rings:{ value:black }, sun:{ value:sunPosition }, body:{ value:position },
          ringAxis:{ value:ringAxis }, radius:{ value:radius }, earth:{ value: map==='earth' ? 1 : 0 },
          hasRings:{ value:entry.rings ? 1 : 0 }, cloudOffset:{ value:0 }, economy:{ value:0 },
          baseTone:{ value:new THREE.Color(map==='earth' ? '#dbeaff' : map==='mars' ? '#eee2d8' : '#fff9f2') },
        },
      });
      if (entry.atmosphere) {
        const shell = radius * (map==='earth' ? 1.075 : 1.042);
        atmosphere = new THREE.Mesh(sphereGeometry,new THREE.ShaderMaterial({
          vertexShader:vertex, fragmentShader:atmosphereFragment,
          transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
          uniforms:{ sun:{ value:sunPosition }, body:{ value:position }, radius:{ value:radius },
            shell:{ value:shell }, color:{ value:new THREE.Color(entry.atmosphere) }, economy:{ value:0 } },
        }));
        atmosphere.scale.setScalar(shell);
        atmosphere.renderOrder = 3;
        group.add(atmosphere);
      }
      if (map === 'earth') {
        clouds = new THREE.Mesh(sphereGeometry,new THREE.ShaderMaterial({
          vertexShader:vertex, fragmentShader:cloudFragment, transparent:true, depthWrite:false,
          uniforms:{ sun:{ value:sunPosition }, cloud:{ value:black } },
        }));
        clouds.scale.setScalar(radius * 1.012);
        clouds.renderOrder = 2;
        group.add(clouds);
      }
      if (entry.rings) {
        rings = ringsMesh(radius,textures,ringAxis);
        ringAxis.applyEuler(rings.orbit.rotation);
        rings.ring.material.uniforms.body.value = position;
        group.add(rings.orbit);
      }
    }
    const globe = new THREE.Mesh(sphereGeometry, globeMaterial);
    globe.scale.setScalar(radius);
    globe.rotation.set(0,entry.rotation || 0,entry.tilt || 0);
    globe.userData.body = entry.id;
    if (clouds) clouds.rotation.copy(globe.rotation);
    group.add(globe);
    scene.add(group);
    bodies.set(entry.id,{ entry, position, group, globe, clouds, atmosphere, rings });
  }

  async function load(id, high = false) {
    const body = bodies.get(id);
    const map = body?.entry.map;
    if (!map) return;
    const level = high ? 2 : 1;
    if ((body.level || 0) >= level) return;
    const key = id + ':' + level;
    if (pending.has(key)) return pending.get(key);
    const loading = (async () => {
      const { uniforms } = body.globe.material;
      const day = await textures.get(high ? (map==='earth' ? 'earth-high' : map) : map+'-low');
      if ((body.level || 0) <= level) {
        uniforms.day.value = day;
        body.level = level;
      }
      requestFrame();
      if (map === 'earth') {
        await Promise.all([['earth-normal','normalMap',false],['earth-water','water',false],['earth-night','night',true],['cloud','cloud',false]].map(
          async ([asset,key,isColor]) => { uniforms[key].value = await textures.get(asset,isColor); requestFrame(); },
        ));
        body.clouds.material.uniforms.cloud.value = uniforms.cloud.value;
      } else if (body.rings) uniforms.rings.value = await textures.get('ring');
      requestFrame();
    })().catch(() => {}).finally(() => pending.delete(key));
    pending.set(key,loading);
    return loading;
  }
  const initial = priority === 'home' ? load('english') : Promise.all(['english','politics','math','computing'].map((id) => load(id)));

  return {
    bodies,
    initial,
    pickables: [...bodies.values()].map(({ globe }) => globe),
    load,
    update(time, motion) {
      if (!motion) return;
      for (const { entry, globe, clouds, position } of bodies.values()) {
        if(entry.sun) {
          globe.material.uniforms.clock.value=time;
          globe.rotation.y=time*.019;
        }
        if(entry.marker) globe.rotation.set(time*.09,time*.16,.38);
        if (entry.spin) {
          globe.rotation.y = entry.rotation + time * entry.spin;
          const angle = time / entry.period;
          const [x, y, z] = entry.position;
          position.set(x * Math.cos(angle) - z * Math.sin(angle), y, z * Math.cos(angle) + x * Math.sin(angle));
        }
        if (clouds) {
          clouds.rotation.y = entry.rotation + time * entry.spin * 1.28;
          globe.material.uniforms.cloudOffset.value = (clouds.rotation.y - globe.rotation.y) / (2 * Math.PI);
        }
      }
    },
    quality(low) {
      for (const value of bodies.values()) {
        if(value.entry.marker) continue;
        value.globe.geometry = low ? small : value.entry.id==='english' ? front : geometry;
        if (value.globe.material.uniforms?.economy) value.globe.material.uniforms.economy.value = low ? 1 : 0;
        if(value.clouds) value.clouds.geometry = value.globe.geometry;
        if(value.atmosphere) {
          value.atmosphere.geometry = value.globe.geometry;
          value.atmosphere.material.uniforms.economy.value = low ? 1 : 0;
        }
      }
    },
    dispose() {
      halo.dispose();
      for (const { group } of bodies.values()) group.traverse((object) => {
        object.material?.dispose();
        if (object.geometry && ![geometry, front, small].includes(object.geometry)) object.geometry.dispose();
      });
      geometry.dispose(); front.dispose(); small.dispose(); black.dispose();
    },
  };
}
