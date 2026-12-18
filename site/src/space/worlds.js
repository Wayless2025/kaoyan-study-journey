import * as THREE from 'three';
import { astronomicalUnitKm, chartUnitsPerAU, heliocentric, physicalBodies, rotationAngles, sampledOrbit, saturnRingBounds, tdbFromUtc, utcFromTdb } from './ephemeris.js';
import { alignSphere, sampleEarthFrame } from './frames.js';
import { releaseModel } from './models.js';
import { displaceAtlas } from './compositions.js';
import { createUploader } from './upload.js';
import { textureDecoder } from './decoder.js';
import { textureSlot } from './texture-slot.js';
import { earthOptics } from './earth-optics.js';
import referenceVectors from './ephemeris-vectors.json' with {type:'json'};

export const catalog = [
  { id:'english', name:'英语一', subject:'英语一', tag:'近地轨道', radius:3.25, map:'earth', atmosphere:'#70a2eb' },
  { id:'politics', name:'政治', subject:'政治', tag:'红砂航区', radius:2.55, map:'mars', atmosphere:'#b47d61' },
  { id:'math', name:'数学', subject:'数学', tag:'陨石高原', radius:1.9, map:'mercury' },
  { id:'computing', name:'408', subject:'408', tag:'环面观测站', radius:5.1, map:'saturn', atmosphere:'#e0bc91', rings:true },
  { id:'exam', name:'初试', tag:'航行终点', position:[0,0,0], radius:5.3, sun:true },
  { id:'trail', name:'航迹', tag:'背诵打卡', position:[-37,11,-29], radius:.66, marker:'#a9b7c0' },
  { id:'logs', name:'日志', tag:'备考日记', position:[51,13,22], radius:.72, marker:'#bab0a3' },
];

export const byPlanet = new Map(catalog.map((item) => [item.id, item]));
const sunPosition = new THREE.Vector3(...byPlanet.get('exam').position);
const solarCenter = {x:0,y:0,z:0};

export function ephemerisAt(id, days) {
  const sampled=sampledOrbit(referenceVectors,id,days);
  if(sampled) {
    sampled.horizons=true;
    return sampled;
  }
  return heliocentric(id,days);
}

export function orbitalPath(id, days) {
  const asVector=({x,y,z})=>new THREE.Vector3(x,y,z);
  const current=ephemerisAt(id,days);
  const r=asVector(current);
  const dt=.015;
  // Never differentiate across the Horizons / mean-elements boundary.
  // A jump between models would otherwise produce a hyperbolic guide.
  const before=ephemerisAt(id,days-dt),after=ephemerisAt(id,days+dt);
  const left=before.horizons===current.horizons ? before : current;
  const right=after.horizons===current.horizons ? after : current;
  const v=asVector(right).sub(asVector(left)).divideScalar(left===current || right===current ? dt : 2*dt);
  const solarGravity=132712440041.279419*86400**2/astronomicalUnitKm**3;
  const a=1/(2/r.length()-v.lengthSq()/solarGravity);
  const eccentric=r.clone().multiplyScalar(v.lengthSq()/solarGravity-1/r.length()).addScaledVector(v,-r.dot(v)/solarGravity);
  const e=eccentric.length();
  const perihelion=eccentric.normalize();
  const prograde=r.clone().cross(v).normalize().cross(perihelion);
  const scale=physicalBodies[id].displayAxis/current.semiMajorAU;
  return Array.from({length:157},(_,index)=>{
    const E=index*Math.PI/78;
    return perihelion.clone().multiplyScalar((Math.cos(E)-e)*a*scale)
      .addScaledVector(prograde,Math.sin(E)*Math.sqrt(1-e*e)*a*scale);
  });
}

function orientationFrame() {
  const matrix=new THREE.Matrix4();
  const spinAxis=new THREE.Vector3(0,1,0);
  const rotation=new THREE.Quaternion();
  return function align(body, days, drift, earthFrame) {
    body.measuredOrientation=body.entry.id==='english' && sampleEarthFrame(earthFrame,utcFromTdb(days),body.globe.quaternion);
    if(body.measuredOrientation)body.pole.copy(spinAxis).applyQuaternion(body.globe.quaternion);
    else alignSphere(body.globe.quaternion,rotationAngles(body.entry.id,days),body.pole);
    if(body.rings) {
      body.rings.orbit.quaternion.setFromUnitVectors(spinAxis,body.pole);
    }
    if(body.clouds) {
      rotation.setFromAxisAngle(spinAxis,drift);
      body.clouds.quaternion.copy(body.globe.quaternion).multiply(rotation);
      body.globe.material.uniforms.cloudFrame.value.setFromMatrix4(matrix.makeRotationFromQuaternion(body.clouds.quaternion)).transpose();
    }
  };
}
const black = new THREE.DataTexture(new Uint8Array([0,0,0,255]), 1, 1);
black.needsUpdate = true;
const flatNormal = new THREE.DataTexture(new Uint8Array([128,128,255,255]),1,1);
flatNormal.needsUpdate = true;
const clear = new THREE.DataTexture(new Uint8Array([0,0,0,0]),1,1);
clear.needsUpdate = true;

const geometry = new THREE.SphereGeometry(1,160,112);
const small = new THREE.SphereGeometry(1, 36, 22);
const oblate = geometry.clone().scale(1,.902,1);

export function createTextureCache(renderer) {
  const loader = new THREE.TextureLoader();
  const decoder=textureDecoder();
  const lifetime=new AbortController();
  const upload=createUploader(renderer,lifetime.signal);
  const largeMaps=new Set(['earth-detail','cities-8192','field-8192','moon-albedo','moon-terrain','earth-cloud-observed','earth-cloud-grid']);
  async function read(name) {
    const url=`./assets/worlds/${name}.webp`;
    if(typeof createImageBitmap!=='function' || name==='earth-low')return loader.loadAsync(url);
    const {signal}=lifetime;
    let blob;
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const response=await fetch(url,{signal,cache:attempt?'reload':'default'});
        if(!response.ok)throw Error('Could not load '+name);
        blob=await response.blob();
        break;
      } catch(error) {
        if(signal.aborted || attempt || !largeMaps.has(name))throw error;
        await new Promise(resolve=>setTimeout(resolve,850));
      }
    }
    if(largeMaps.has(name)) {
      const texture=await decoder.decode(name,blob);
      if(texture)return texture;
    }
    try {
      // Decode and orient asynchronously, keeping the WebGL upload cheap.
      const image=await createImageBitmap(blob,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'});
      const texture=new THREE.Texture(image);
      texture.flipY=false;
      texture.needsUpdate=true;
      texture.addEventListener('dispose',()=>image.close());
      return texture;
    } catch {
      return loader.loadAsync(url);
    }
  }
  const textures = new Map();
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  return {
    supportsSize(size) { return renderer.capabilities.maxTextureSize>=size; },
    get(name, color = true) {
      if (!textures.has(name)) {
        const promise = read(name).then(texture=>{
          texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          texture.wrapS = THREE.RepeatWrapping;
          texture.anisotropy = anisotropy;
          return upload(texture);
        }).catch((error)=>{
          if(textures.get(name)===promise) textures.delete(name);
          throw error;
        });
        textures.set(name, promise);
      }
      return textures.get(name);
    },
    release(name) {
      const old=textures.get(name);
      textures.delete(name);
      old?.then(texture=>texture.dispose()).catch(()=>{});
    },
    dispose() {
      lifetime.abort();
      decoder.dispose();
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

const discShader = `
  float circularCap(float angle) {
    // Use the series at small angles to keep thin crescents stable in float32.
    float square = angle*angle;
    if (angle<.16) return angle*square*(.66666667-square*(.13333333-square*.01269841));
    return angle-sin(angle)*cos(angle);
  }
  float discVisibility(float separation, float radius, float source) {
    if (separation >= radius+source) return 1.;
    if (separation <= abs(radius-source)) return max(0.,1.-radius*radius/(source*source));
    float r = radius/source;
    float d = separation/source;
    float offset = ((d-r)*(d+r)+1.)/(2.*d);
    float height = sqrt(max(0.,1.-offset*offset));
    float area = circularCap(atan(height,offset))+r*r*circularCap(atan(height,d-offset));
    return clamp(1.-area/3.14159265,0.,1.);
  }
`;

const transitShader = `
  uniform vec4 satelliteShadow[4];
  uniform int casterCount;
  uniform float solarDisc;
  ${discShader}
  float daylightOfDisc(float cosine) {
    // Integrate the positive incidence cosine over a uniform, small solar disc.
    float radius=tan(solarDisc);
    if(abs(cosine)>=radius) return max(0.,cosine);
    float height=cosine/radius;
    float halfChord=sqrt(max(0.,1.-height*height));
    float fraction=.5+(asin(height)+height*halfChord)/3.14159265;
    return cosine*fraction+.21220659*radius*halfChord*halfChord*halfChord;
  }
  float openSun(vec3 samplePoint, vec3 toSun) {
    float light=1.;
    for (int index=0;index<4;index++) {
      if (index>=casterCount) break;
      vec4 caster=satelliteShadow[index];
      vec3 toMoon=caster.xyz-samplePoint;
      float ahead=dot(toMoon,toSun);
      if (ahead>0.) {
        float separation=length(toMoon-ahead*toSun);
        float source=max(.0001,tan(solarDisc)*ahead);
        light*=discVisibility(separation,caster.w,source);
      }
    }
    return light;
  }
`;

const ringDepthShader = `
  float ringDepth(float opacity) {
    return -log(max(.004,1.-opacity));
  }
`;

// Keep cloud shadows and all three atmospheric samples in the same
// coordinate system. NOAA's native Mercator rows get denser near the poles.
const cloudSampling=`
  uniform sampler2D cloud;
  uniform sampler2D referenceMask;
  uniform vec4 gridTransform;
  vec2 periodicGradient(vec2 delta) {
    // Across the antimeridian .999 → .001 spans .002, not -.998.
    return vec2(delta.x-floor(delta.x+.5),delta.y);
  }
  float cloudAt(vec2 uv,float bias) {
    float footprint=exp2(bias);
    vec2 dx=periodicGradient(dFdx(uv))*footprint;
    vec2 dy=periodicGradient(dFdy(uv))*footprint;
    float result=0.;
    if(gridTransform.x==0.)result=textureGrad(cloud,uv,dx,dy).r;
    else {
      float lat=(uv.y-.5)*3.14159265;
      float s=clamp(sin(lat),-.96,.96);
      float mercator=.5*log((1.+s)/(1.-s));
      vec2 grid=vec2(uv.x,mercator)*gridTransform.xz+gridTransform.yw;
      vec2 gx=vec2(dx.x*gridTransform.x,dFdx(grid.y)*footprint);
      vec2 gy=vec2(dy.x*gridTransform.x,dFdy(grid.y)*footprint);
      vec2 sampleRG=textureGrad(cloud,grid,gx,gy).rg;
      float fade=1.-smoothstep(1.134464,1.268854,abs(lat));
      float substitute=textureGrad(referenceMask,uv,dx,dy).r;
      result=fade*sampleRG.r+(1.-fade*sampleRG.g)*substitute;
    }
    return result;
  }
`;

const planetFragment = `
  uniform sampler2D day;
  uniform sampler2D normalMap;
  uniform sampler2D water;
  uniform sampler2D night;
  uniform float cityAtlas;
  ${cloudSampling}
  uniform sampler2D rings;
  uniform vec3 sun;
  uniform vec3 body;
  uniform vec3 ringAxis;
  uniform float radius;
  uniform float earth;
  uniform float measuredTerrain;
  uniform float airless;
  uniform float martian;
  uniform float sunlightGain;
  uniform float hasRings;
  uniform mat3 cloudFrame;
  uniform vec3 moonlight;
  uniform vec3 baseTone;
  varying vec2 tex;
  varying vec3 point;
  varying vec3 vNormal;
  ${transitShader}
  ${ringDepthShader}
  ${earthOptics}

  vec3 bump(vec3 n, vec3 mapN) {
    vec3 px = dFdx(point), py = dFdy(point);
    vec2 tx = dFdx(tex), ty = dFdy(tex);
    float orientation = sign(tx.x*ty.y-tx.y*ty.x);
    vec3 t = normalize(px * ty.y - py * tx.y)*orientation;
    vec3 b = normalize(py * tx.x - px * ty.x)*orientation;
    return normalize(mat3(t, b, n) * mapN);
  }

  vec3 mercuryReflectance(float incidence, float emission, float phase) {
    // MESSENGER WAC E, D and C filters, from red through blue.
    const vec3 albedo=vec3(.21870,.19738,.16969);
    const vec3 asymmetry=vec3(.12916,.13648,.14741);
    const vec3 backward=vec3(.07039,.08182,.10611);
    vec3 b2=asymmetry*asymmetry;
    vec3 forwards=pow(1.+b2+2.*asymmetry*phase,vec3(-1.5));
    vec3 backwards=pow(1.+b2-2.*asymmetry*phase,vec3(-1.5));
    vec3 particles=(1.-b2)*mix(forwards,backwards,backward);
    float halfPhase=sqrt(max(0.,(1.-phase)/max(.0001,1.+phase)));
    float opposition=3.086/(1.+halfPhase/.09);
    vec3 attenuation=sqrt(1.-albedo);
    vec3 incidentScatter=(1.+2.*incidence)/(1.+2.*incidence*attenuation);
    vec3 emergentScatter=(1.+2.*emission)/(1.+2.*emission*attenuation);
    return 3.9*albedo*incidence/max(.001,incidence+emission)
      *((1.+opposition)*particles+incidentScatter*emergentScatter-1.);
  }

  float ringLight(float across,float incidence) {
    const float inner = ${saturnRingBounds[0]};
    const float outer = ${saturnRingBounds[1]};
    if(across<=inner || across>=outer)return 1.;
    float opacity=texture2D(rings,vec2((across-inner)/(outer-inner),.5)).a;
    return exp(-ringDepth(opacity)/max(.02,abs(incidence)));
  }

  void main() {
    vec3 baseNormal = normalize(vNormal);
    vec3 surface = texture2D(day, tex).rgb * baseTone;
    vec3 toSun = normalize(sun - body);
    vec3 toEye = normalize(cameraPosition - point);
    vec3 n = baseNormal;
    float smoothness = 0.;
    if(earth>.5 || measuredTerrain>.5) {
      vec3 mapN = texture2D(normalMap, tex).rgb * 2. - 1.;
      if (length(mapN.xy) > .004) n = normalize(mix(n,bump(n,mapN),earth>.5 ? .21 : .94));
    }
    if (earth > .5) {
      smoothness = texture2D(water, tex).r;
    }
    float solar = dot(n, toSun);
    float dawn = smoothstep(-.09, .18, solar);
    float daylight = daylightOfDisc(solar);
    float transmission = openSun(point,toSun);
    float shadow = transmission;
    float cloudMask = 0.;
    if (earth > .5) {
      vec3 ground = point-body;
      float sunPath = dot(ground,toSun);
      float cloudRadius = radius*1.0026;
      float travel = -sunPath + sqrt(max(0.,sunPath*sunPath+cloudRadius*cloudRadius-dot(ground,ground)));
      vec3 cloudLocation = normalize(cloudFrame*(ground+travel*toSun));
      vec2 cloudUV = vec2(fract(atan(cloudLocation.z,-cloudLocation.x)/6.2831853),.5+asin(cloudLocation.y)/3.14159265);
      cloudMask = cloudAt(cloudUV,0.);
      shadow *= 1. - .49 * smoothstep(.10,.84,cloudMask) * dawn;
      float neutral = dot(surface, vec3(.2126,.7152,.0722));
      surface = mix(surface,vec3(neutral),.10+.08*smoothness);
      surface *= mix(vec3(1.),vec3(.72,.95,1.21),smoothness);
    }
    if (martian > .5) {
      float neutral = dot(surface,vec3(.2126,.7152,.0722));
      surface = mix(surface,vec3(neutral),.14);
    }
    if (hasRings > .5) {
      float incidence = dot(toSun, ringAxis);
      if (abs(incidence) > .0001) {
        float travel = -dot(point - body, ringAxis) / incidence;
        float across = length(point + toSun * travel - body) / radius;
        float footprint=fwidth(across)*.55;
        if(travel>0.) {
          float direct=ringLight(across,incidence);
          float penumbra=tan(solarDisc)*travel/(radius*max(.025,abs(incidence)));
          float spread=max(footprint,penumbra);
          direct=.5*direct+.25*(ringLight(across-spread,incidence)+ringLight(across+spread,incidence));
          shadow*=direct;
        }
      }
    }
    float eyeAngle = max(.0,dot(n,toEye));
    vec3 diffuse = vec3(mix(daylight,daylight/(.15+daylight+eyeAngle),.16*(1.-earth)));
    if (airless > .5) diffuse = mercuryReflectance(daylight,eyeAngle,clamp(dot(toSun,toEye),-1.,1.));
    diffuse=.008+sunlightGain*shadow*diffuse;
    vec3 halfAngle = normalize(toSun+toEye);
    float microfacet = max(.0,dot(n,halfAngle));
    vec3 sunlight = mix(vec3(1.15,.72,.53),vec3(1.16,1.14,1.08),dawn);
    if (airless > .5 || martian > .5) sunlight = vec3(1.08,1.05,1.01);
    vec3 outColor = surface * diffuse * sunlight;
    if (earth > .5) {
      float elevation=dot(baseNormal,toSun);
      vec3 fromSun=earthTransmission(earthColumn(0.,elevation));
      vec3 toCamera=earthTransmission(earthColumn(0.,dot(baseNormal,toEye)));
      // Cox–Munk isotropic slopes for a reference wind of 6 m/s.
      float variance=.003+.00512*6.;
      float m2=max(.012,microfacet*microfacet);
      float distribution=exp(-(1.-m2)/(variance*m2))/(3.14159*variance*m2*m2);
      float waterFresnel=.0204+.9796*pow(1.-max(0.,dot(toEye,halfAngle)),5.);
      float glint=min(.46,distribution*waterFresnel/(4.*max(.075,eyeAngle)));
      glint*=smoothness*shadow*sunlightGain*smoothstep(0.,.038,elevation);
      vec3 skylight=vec3(.042,.082,.145)*smoothstep(-.14,.50,elevation)*(.72+.28*shadow);
      vec3 lit=(surface*daylight*sunlightGain*shadow+glint)*fromSun;
      vec3 cities=texture2D(night,tex).rgb*.35;
      if(cityAtlas>.5){
        float lights=max(0.,texture2D(night,tex).r-.087);
        float haze=max(0.,texture2D(night,tex,2.25).r-.08);
        cities=vec3(1.,.49,.17)*(lights*lights*.95+haze*haze*.45);
      }
      cities*=1.-smoothstep(-.15,-.035,elevation);
      // Exposure is lifted at night. Actual direction, illuminated phase,
      // Earth shadow and inverse squared distance scale the reflected light.
      float lunar=max(0.,dot(baseNormal,moonlight));
      vec3 ambient=vec3(.016,.029,.057)*(.38+surface*1.45)
        +lunar*vec3(.039,.068,.117)*(.36+surface*1.31);
      cities+=ambient*(1.-smoothstep(-.14,.02,elevation));
      outColor=(lit+surface*skylight+cities)*toCamera;
    }
    gl_FragColor = vec4(outColor, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const cloudFragment = `
  ${cloudSampling}
  uniform vec3 sun;
  uniform vec3 body;
  uniform mat3 cloudFrame;
  uniform vec3 moonlight;
  uniform float radius, sunlightGain;
  varying vec3 point;
  ${transitShader}
  ${earthOptics}

  vec2 uvAt(vec3 radial) {
    vec3 local=normalize(cloudFrame*radial);
    return vec2(fract(atan(local.z,-local.x)/6.2831853),.5+asin(clamp(local.y,-1.,1.))/3.14159265);
  }

  void main() {
    vec3 eye=(cameraPosition-body)/radius;
    vec3 ray=normalize(point-cameraPosition);
    vec3 toSun=normalize(sun-body);
    float beam=dot(eye,ray);
    float miss=dot(eye,eye)-beam*beam;
    float forward=pow(max(0.,dot(ray,toSun)),6.);
    vec3 scatter=vec3(0.);
    float transparency=1.;
    // Infrared coverage is projected through three model cloud heights.
    // The cloud mask does not provide measured heights for these layers.
    for(int i=0;i<3;i++) {
      float height=i==0 ? .00235 : i==1 ? .00130 : .00047;
      float shell=1.+height;
      float intersection=shell*shell-miss;
      // Keep the four fragment lanes together for texture derivatives.
      // A divergent continue inside the layer loop can force mip level 0
      // on ANGLE, outlining cloud cells even at a full-disc distance.
      vec3 location=eye+ray*(-beam-sqrt(max(0.,intersection)));
      vec3 n=location/shell;
      float incidence=dot(n,toSun);
      float edge=clamp(-dot(n,ray),.11,1.);
      vec2 sampleUV=uvAt(n);
      float coverage=cloudAt(sampleUV,0.);
      float wide=cloudAt(sampleUV,1.65);
      // Coverage is a pixel average. Convert it to optical depth once,
      // splitting extinction across high, middle and low clouds. In a
      // vertical column the three transmittances multiply to 1 - .955 × coverage.
      float mask=clamp(mix(coverage,wide,.14),0.,1.);
      float high=.08+.29*mask;
      float middle=.26+.13*mask;
      float portion=i==0?high:i==1?middle:1.-high-middle;
      float depth=-log(1.-.955*mask)*portion;
      float alpha=step(0.,intersection)*(1.-exp(-depth*inversesqrt(edge)));
      float lit=smoothstep(-solarDisc,solarDisc,incidence-earthHorizon(height));
      float direct=.93*daylightOfDisc(incidence)+.067*lit*(.35+.65*forward);
      vec3 fromSun=earthTransmission(earthColumn(height,incidence));
      vec3 toCamera=earthTransmission(earthColumn(height,edge));
      vec3 raised=normalize(n+toSun*.0016/max(.17,abs(incidence)));
      float shade=cloudAt(uvAt(raised),0.);
      float occlusion=(1.-.36*(1.-transparency))*(1.-.38*shade);
      // Local contrast and soft self-shadow from the same coverage field.
      occlusion*=clamp(.76+.81*(coverage-wide)+.19*mask,.36,1.18);
      vec3 indirect=vec3(.019,.039,.080)+vec3(.084,.115,.162)*max(0.,dot(n,moonlight));
      vec3 light=indirect*(.58+.42*mask)*occlusion+sunlightGain*openSun(body+location*radius,toSun)*direct*fromSun*occlusion;
      scatter+=transparency*alpha*light*toCamera;
      transparency*=1.-alpha;
    }
    float alpha=1.-transparency;
    if(alpha<.001)discard;
    gl_FragColor=vec4(scatter/alpha,alpha*.97);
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
  uniform float terrestrial;
  uniform float martian;
  uniform vec3 axis;
  uniform float flattening;
  uniform float sunlightGain;
  varying vec3 point;
  ${earthOptics}
  vec3 flatten(vec3 vector) {
    return vector+axis*dot(vector,axis)*flattening;
  }
  vec2 impact(vec3 rayOrigin, vec3 ray, float r) {
    vec3 origin=flatten(rayOrigin);
    vec3 direction=flatten(ray);
    float a=dot(direction,direction);
    float b = dot(origin,direction);
    float d = b * b - a*(dot(origin,origin) - r*r);
    if (d < 0.) return vec2(1.,-1.);
    float split = sqrt(d);
    return vec2(-b-split,-b+split)/a;
  }
  // Optical path through a spherical shell, normalised to its longest chord.
  // Heights are in km. Foreground ground rays only cross the near side.
  float band(float h,float lower,float upper) {
    float halfPath=sqrt(max(0.,upper-h))-sqrt(max(0.,lower-h));
    return halfPath*inversesqrt(upper-lower)*(.5+.5*smoothstep(1.,32.,h));
  }
  vec3 nightEmission(vec3 eye,vec3 ray,vec3 sunlight) {
    float beam=dot(eye,ray);
    float h=(length(cross(eye,ray))-1.)*6378.137;
    vec3 tangent=normalize(eye-ray*beam+eye*.0001);
    float night=1.-smoothstep(-.40,-.085,dot(tangent,sunlight));
    float green=.28*band(h,81.,101.)+.46*band(h,85.,96.)+.26*band(h,88.,93.);
    float red=.32*band(h,188.,326.)+.44*band(h,211.,300.)+.24*band(h,228.,277.);
    float falloff=smoothstep(-240.,75.,h);
    return night*falloff*(green*vec3(.010,.051,.028)+red*vec3(.0085,.0022,.0028));
  }
  void main() {
    vec3 eye = cameraPosition - body;
    vec3 ray = normalize(point-cameraPosition);
    vec2 top = impact(eye,ray,terrestrial>.5 ? radius*1.021 : shell);
    if(terrestrial>.5 && top.y<top.x){
      gl_FragColor=vec4(nightEmission(eye/radius,ray,normalize(sun-body)),.95);
      #include <colorspace_fragment>
      return;
    }
    vec2 ground = impact(eye, ray, radius);
    float start = max(0.,top.x);
    float finish = ground.y >= ground.x && ground.x > start ? min(top.y,ground.x) : top.y;
    float path = max(0.,finish-start);
    vec3 direction = normalize(sun-body);
    if(terrestrial > .5) {
      float phase = dot(ray,direction);
      float rayleigh = .05968 * (1.+phase*phase);
      const float g = .8;
      float mie = (1.-g*g) / (12.56637 * pow(1.+g*g-2.*g*phase,1.5));
      vec3 scaleHeights = vec3(.001254,.000188,.0018);
      vec3 scatter = vec3(0.);
      vec3 optical = vec3(0.);
      float closest=clamp(-dot(eye,ray),start,finish);
      const float halfSteps = 12.;
      for(int i=0;i<24;i++){
        float sampleIndex=float(i);
        if(sampleIndex>=2.*halfSteps) break;
        float part=mod(sampleIndex,halfSteps)/halfSteps;
        float next=part+1./halfSteps;
        float from=sampleIndex<halfSteps ? mix(closest,start,(1.-part)*(1.-part)) : mix(closest,finish,part*part);
        float to=sampleIndex<halfSteps ? mix(closest,start,(1.-next)*(1.-next)) : mix(closest,finish,next*next);
        vec3 p = eye + ray * (.5*(from+to));
        float altitude = max(0.,length(p)/radius-1.);
        float ozone=(altitude-.0039)/scaleHeights.z;
        vec3 local = vec3(exp(-altitude/scaleHeights.xy),exp(-ozone*ozone))*(to-from)/radius;
        optical += local;
        float mu=dot(normalize(p),direction);
        float exposed=smoothstep(-.00465,.00465,mu-earthHorizon(altitude));
        if(exposed<.0001)continue;
        vec3 thickness=optical-local*.5+earthColumn(altitude,mu);
        scatter+=exposed*earthTransmission(thickness)*(earthRayleigh*local.x*rayleigh+earthAerosol*local.y*mie);
      }
      float grazing=length(cross(eye/radius,ray))-1.;
      float airglow=exp(-abs(grazing-.0137)*780.)*(1.-smoothstep(-.28,.04,dot(normalize(eye),direction)));
      vec3 twilight=vec3(.002,.009,.015)*airglow+nightEmission(eye/radius,ray,direction);
      gl_FragColor = vec4(1.-exp(-scatter*vec3(3.8,5.1,6.9)*sunlightGain)+twilight,.95);
    } else if(martian > .5) {
      float depth = 0.;
      const float steps = float(AIR_SAMPLES);
      float scaleHeight = radius*.0031;
      for(int i=0;i<24;i++){
        if(float(i)>=steps) break;
        vec3 p = eye + ray*(start+path*(float(i)+.5)/steps);
        float altitude = max(0.,length(p)-radius);
        float horizon = -sqrt(2.*altitude/radius);
        float sunlight = smoothstep(horizon-.014,horizon+.039,dot(normalize(p),direction));
        depth += exp(-altitude/scaleHeight)*sunlight*path/(steps*scaleHeight);
      }
      // Dust is warm away from the Sun. The narrower forward lobe favors blue.
      float forward = smoothstep(.83,.995,dot(ray,direction));
      vec3 dust = mix(color*.62,vec3(.16,.36,.79),.89*forward);
      gl_FragColor = vec4(dust*sunlightGain,(1.-exp(-.11*depth))*.73);
    } else {
    float lightDepth = 0.;
    const float steps = 18.;
    for(int i=0;i<18;i++){
      if(float(i)>=steps) break;
      vec3 samplePoint = eye + ray * (start + path * (float(i)+.5)/steps);
      float altitude = max(0., length(flatten(samplePoint))-radius);
      float density = exp(-altitude / ((shell-radius) * .34));
      float solar = dot(normalize(samplePoint),direction);
      lightDepth += density * smoothstep(-.18,.43,solar);
    }
    float glow = 1.-exp(-lightDepth * 6. / steps * path / (shell-radius) * .038);
      gl_FragColor = vec4(color*.61*sunlightGain,glow*.60);
    }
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

function ringGeometry(radius, segments) {
  const [inner,outer]=saturnRingBounds;
  const shape = new THREE.RingGeometry(radius*inner, radius*outer, segments);
  const dots = shape.attributes.position;
  const uv = shape.attributes.uv;
  for (let i=0; i<dots.count; i++) {
    const r = Math.hypot(dots.getX(i),dots.getY(i)) / radius;
    uv.setXY(i, (r-inner)/(outer-inner), .5);
  }
  return shape;
}

function ringsMesh(radius, axis, sunlightGain) {
  const shape=ringGeometry(radius,384);
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { sun: { value: sunPosition }, body:{ value: new THREE.Vector3() }, radius:{ value: radius }, atlas:{ value: clear }, axis:{ value: axis }, solarDisc:{value:.00049}, sunlightGain },
    fragmentShader: `
      varying vec2 tex;
      varying vec3 point;
      uniform vec3 sun;
      uniform vec3 body;
      uniform vec3 axis;
      uniform float radius;
      uniform float solarDisc;
      uniform float sunlightGain;
      uniform sampler2D atlas;
      ${discShader}
      ${ringDepthShader}
      void main() {
        vec4 rings = texture2D(atlas,tex);
        if (rings.a < .002) discard;
        vec3 ray = normalize(sun-body);
        vec3 viewRay = normalize(cameraPosition-point);
        vec3 offset = point-body;
        vec3 flattenedOrigin = offset + axis * dot(offset,axis) * .10865;
        vec3 flattenedRay = ray + axis * dot(ray,axis) * .10865;
        float t = -dot(flattenedOrigin,flattenedRay)/dot(flattenedRay,flattenedRay);
        float fromAxis = length(flattenedOrigin+t*flattenedRay);
        float sourceWidth=max(fwidth(fromAxis)*.55,tan(solarDisc)*t);
        float shaded = t > 0. ? mix(.055,1.,discVisibility(fromAxis,radius,max(.0001,sourceWidth))) : 1.;
        float incidence = max(.035,abs(dot(axis,ray)));
        float viewing = max(.06,abs(dot(axis,viewRay)));
        float depth = ringDepth(rings.a);
        float toViewer = exp(-depth/viewing);
        float toSource = exp(-depth/incidence);
        float opacity = 1.-toViewer;
        float reflected = incidence/(incidence+viewing)*(1.-toSource*toViewer);
        float difference = incidence-viewing;
        float transmitted = abs(difference)>.001
          ? incidence*(toSource-toViewer)/difference : depth/viewing*toViewer;
        float light = dot(ray,axis)*dot(viewRay,axis)>0. ? reflected : transmitted;
        float phase=dot(-ray,viewRay);
        float forward=.80+.43*pow(max(0.,phase),5.);
        float indirect=.052+.071*pow(clamp(radius/length(offset),0.,1.),2.);
        gl_FragColor = vec4(rings.rgb*(indirect+2.05*sunlightGain*shaded*light/max(opacity,.001))*forward,opacity);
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
  return { orbit, ring };
}

function starMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader:vertex,
    uniforms:{atlas:{value:black},ultraviolet:{value:0},elapsedDays:{value:0},ready:{value:0},
      disc:{value:black},discReady:{value:0},discRadius:{value:0},discDays:{value:0},
      discView:{value:new THREE.Vector3()},discRight:{value:new THREE.Vector3()},discUp:{value:new THREE.Vector3()},
      continuum:{value:black},continuumReady:{value:0},continuumRadius:{value:0},continuumDays:{value:0},
      continuumView:{value:new THREE.Vector3()},continuumRight:{value:new THREE.Vector3()},continuumUp:{value:new THREE.Vector3()}},
    fragmentShader:`
      varying vec2 tex;
      varying vec3 point;
      varying vec3 vNormal;
      uniform sampler2D atlas;
      uniform float ultraviolet;
      uniform float elapsedDays;
      uniform float ready;
      uniform sampler2D disc;
      uniform float discReady,discRadius,discDays;
      uniform vec3 discView,discRight,discUp;
      uniform sampler2D continuum;
      uniform float continuumReady,continuumRadius,continuumDays;
      uniform vec3 continuumView,continuumRight,continuumUp;
      void main() {
        float latitude = (tex.y-.5)*3.14159265;
        float height = sin(latitude);
        float height2 = height*height;
        // Sidereal photospheric rate, with the rigid IAU rotation already applied by the mesh.
        float speed = 14.713-height2*(2.396+1.787*height2);
        float longitude = tex.x-(speed-14.18440)*elapsedDays/360.;
        float width = cos(latitude);
        vec3 surface = texture2D(atlas,vec2(longitude,tex.y)).rgb;
        float activity=dot(surface,vec3(.24,.73,.03));
        if(discReady>.5) {
          float angle=6.2831853*(tex.x-(speed-14.18440)*discDays/360.);
          vec3 local=vec3(-cos(angle)*width,height,sin(angle)*width);
          float facing=dot(local,discView);
          if(facing>.18) {
            vec2 photoUV=.5+discRadius*vec2(dot(local,discRight),dot(local,discUp));
            activity=mix(activity,texture2D(disc,photoUV).r*.81,smoothstep(.18,.44,facing));
          }
        }
        float view = max(0.,dot(normalize(cameraPosition-point),normalize(vNormal)));
        float limb=.30+.70*pow(view,.76);
        float emission=limb*(.67+.61*activity*ready);
        if(continuumReady>.5) {
          float phi=6.2831853*(tex.x-(speed-14.18440)*continuumDays/360.);
          vec3 local=vec3(-cos(phi)*width,height,sin(phi)*width);
          float facing=dot(local,continuumView);
          if(facing>.26) {
            vec2 projected=.5+continuumRadius*vec2(dot(local,continuumRight),dot(local,continuumUp));
            float measurement=texture2D(continuum,projected).r;
            float measured=(.035+.86*pow(measurement,2.3))*limb/(.24+.76*pow(facing,.70));
            emission=mix(emission,measured,smoothstep(.26,.50,facing));
          }
        }
        vec3 spectrum=mix(vec3(1.,.60,.34),vec3(1.,.88,.73),smoothstep(.02,.8,view));
        // AIA intensity is false-coloured, not a measurement of visible light.
        float activeRegion=clamp((activity-.065)*1.48,0.,1.);
        vec3 extreme=vec3(.22+.97*activeRegion,.023+.24*activeRegion*activeRegion,.006);
        extreme+=vec3(1.35,.87,.26)*pow(activeRegion,4.);
        extreme*=.75+.25*limb;
        gl_FragColor=vec4(mix(spectrum*emission,extreme,ultraviolet),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function solarCorona(radius,pole,body) {
  const size={value:radius};
  const material=new THREE.ShaderMaterial({
    vertexShader:vertex,side:THREE.BackSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    uniforms:{radius:size,pole:{value:pole},body:{value:body},exposure:{value:1}},
    fragmentShader:`
      varying vec3 point;
      uniform vec3 pole,body;
      uniform float radius,exposure;
      void main() {
        vec3 ray=normalize(point-cameraPosition);
        vec3 observer=cameraPosition-body;
        vec3 closest=observer-ray*dot(ray,observer);
        float r=length(closest)/radius;
        // The opaque photosphere handles occultation in the depth buffer.
        // Include a pixel of overlap at the limb, even for tiny distant discs.
        if(r>max(.84,1.-1.25*fwidth(r)-.006) && r<4.15) {
          r=max(r,1.);
          vec3 direction=normalize(closest);
          vec3 basis=normalize(cross(pole,vec3(.0,.0,1.)));
          float longitude=atan(dot(direction,cross(pole,basis)),dot(direction,basis));
          float latitude=dot(direction,pole);
          // Synthetic streamers in the solar frame, with a steep radial falloff.
          float warp=latitude-.17*sin(2.*longitude+.52)-.11*cos(3.*longitude-1.14);
          float streams=exp(-11.*warp*warp)*( .32+.68*pow(.5+.5*cos(5.*longitude+.39),5.));
          float resolved=1.-smoothstep(.012,.053,fwidth(longitude));
          float threads=.73+resolved*(.20*sin(86.*longitude+19.*latitude)+.07*cos(139.*longitude));
          float density=.31*pow(r,-8.)+.085*pow(r,-1.98)+.6*pow(r,-3.9)*streams*threads;
          float envelope=1.-smoothstep(2.20,4.15,r);
          vec3 color=mix(vec3(.65,.74,.89),vec3(1.,.75,.49),exp(-1.5*(r-1.)));
          gl_FragColor=vec4(color,exposure*density*envelope);
        } else discard;
      }
    `,
  });
  const mesh=new THREE.Mesh(small,material);
  mesh.scale.setScalar(radius*4.18);
  mesh.renderOrder=4;
  return mesh;
}

function solarCells() {
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=192;
  const pen=sheet.getContext('2d');
  pen.fillStyle='#292b34';pen.fillRect(0,0,192,192);
  for(let row=0;row<8;row++) for(let column=0;column<8;column++) {
    const x=column*24+2,y=row*24+2;
    const shade=31+((row*29+column*11)%17);
    const gradient=pen.createLinearGradient(x,y,x+22,y+22);
    gradient.addColorStop(0,`rgb(${shade},${shade+15},${shade+35})`);
    gradient.addColorStop(1,`rgb(${shade-8},${shade+8},${shade+22})`);
    pen.fillStyle=gradient;pen.fillRect(x,y,20,21);
    pen.fillStyle='#a8a4a06c';pen.fillRect(x+3,y+1,1,19);pen.fillRect(x+16,y+1,1,19);
  }
  const texture=new THREE.CanvasTexture(sheet);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function relayStation(radius, tint, archive) {
  const relay=new THREE.Group();
  relay.scale.setScalar(radius);
  const alloy=new THREE.MeshStandardMaterial({color:'#b1a99b',roughness:.56,metalness:.23});
  const panelMap=solarCells();
  const panels=new THREE.MeshStandardMaterial({map:panelMap,roughness:.49,metalness:.11});
  const insulator=new THREE.MeshStandardMaterial({color:'#b38a59',roughness:.69,metalness:.13});
  const bolt=new THREE.MeshBasicMaterial({color:tint});
  const add=(geometry,material,x=0,y=0,z=0)=>{
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);relay.add(mesh);return mesh;
  };
  add(new THREE.CylinderGeometry(.38,.43,.77,16),alloy).rotation.z=Math.PI/2;
  add(new THREE.CylinderGeometry(.46,.45,.12,16),insulator,.4).rotation.z=Math.PI/2;
  for (const x of [-.36,-.15,.2,.36]) {
    const brace=add(new THREE.TorusGeometry(.404,.018,5,40),insulator,x);
    brace.rotation.y=Math.PI/2;
  }
  add(new THREE.BoxGeometry(.11,.11,1.55),alloy);
  for(const side of [-1,1]) {
    add(new THREE.BoxGeometry(.84,.045,.92),panels,0,0,side*.92);
    add(new THREE.BoxGeometry(.84,.056,.035),alloy,0,0,side*.46);
  }
  const profile=Array.from({length:9},(_,i)=>new THREE.Vector2(i*.0575,.19*(i/8)**2));
  const dishSurface=new THREE.MeshStandardMaterial({color:'#bfc2c1',roughness:.6,metalness:.15,side:THREE.DoubleSide});
  const dish=add(new THREE.LatheGeometry(profile,32),dishSurface,-.54,.32,0);
  dish.rotation.z=archive ? Math.PI*.78 : Math.PI*.57;
  add(new THREE.CylinderGeometry(.015,.025,.55,8),alloy,-.22,.47,.05).rotation.z=.27;
  add(new THREE.SphereGeometry(.053,8,6),bolt,.48,.08,0);
  relay.userData.texture=panelMap;
  return relay;
}

export function createWorlds(scene, textures, requestFrame, models, priority = 'home') {
  const bodies = new Map();
  const halo = glowTexture();
  const pending = new Map();
  const align=orientationFrame();
  let earthLayers, cloudRequest, cloudSnapshot, earthFrame, orientationRequest;
  let referenceCloud=black;
  let disposed=false;

  for (const entry of catalog) {
    const group = new THREE.Group();
    group.position.set(...(entry.position ?? [0,0,0]));
    const position = group.position;
    const { radius, sun, marker, map } = entry;
    const pole = new THREE.Vector3(0,1,0);
    const emitter=new THREE.Vector3();
    const sunlightGain={value:1};
    const moonlight={value:new THREE.Vector3()};
    const earthDepth={value:black};
    const sphereGeometry = entry.rings ? oblate : marker ? small : geometry;
    let globeMaterial, clouds, atmosphere, rings, station, corona;

    if (sun || marker) {
      if(sun) {
        globeMaterial=starMaterial();
        corona=solarCorona(radius,pole,position);
        group.add(corona);
      } else {
        globeMaterial=new THREE.MeshBasicMaterial({visible:false});
        if(entry.id==='logs') {
          station=new THREE.Sprite(new THREE.SpriteMaterial({color:marker,map:halo,transparent:true,opacity:.78,depthWrite:false}));
          station.scale.setScalar(radius*.38);
        } else station=relayStation(radius,marker,false);
        group.add(station);
      }
    } else {
      globeMaterial = new THREE.ShaderMaterial({
        vertexShader: vertex, fragmentShader: planetFragment,
        uniforms:{
          day:{ value:black }, normalMap:{ value:flatNormal }, water:{ value:black }, night:{ value:black }, cityAtlas:{value:0},
          cloud:{ value:black }, referenceMask:{value:black}, gridTransform:{value:new THREE.Vector4(0,0,0,0)}, rings:{ value:clear }, sun:{ value:emitter }, body:{ value:position },
          ringAxis:{ value:pole }, radius:{ value:radius }, earth:{ value: map==='earth' ? 1 : 0 }, measuredTerrain:{value:0},
          airless:{value:map==='mercury' ? 1 : 0}, martian:{value:map==='mars' ? 1 : 0},
          sunlightGain,earthDepth,moonlight,
          satelliteShadow:{value:Array.from({length:4},()=>new THREE.Vector4())},casterCount:{value:0},solarDisc:{value:.00465},
          hasRings:{ value:entry.rings ? 1 : 0 }, cloudFrame:{ value:new THREE.Matrix3() },
          baseTone:{ value:new THREE.Color(map==='earth' ? '#dbeaff' : map==='mars' ? '#eee2d8' : '#fff9f2') },
        },
      });
      if (entry.atmosphere) {
        const shell = radius * (map==='earth' ? 1.054 : map==='mars' ? 1.025 : 1.018);
        atmosphere = new THREE.Mesh(sphereGeometry,new THREE.ShaderMaterial({
          vertexShader:vertex, fragmentShader:atmosphereFragment, defines:{AIR_SAMPLES:24},
          transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
          uniforms:{ sun:{ value:emitter }, body:{ value:position }, radius:{ value:radius },
            shell:{ value:shell }, color:{ value:new THREE.Color(entry.atmosphere) },
            axis:{value:pole},flattening:{value:entry.rings ? 1/.902-1 : 0},
            terrestrial:{value:map==='earth' ? 1 : 0}, martian:{value:map==='mars' ? 1 : 0}, sunlightGain,earthDepth },
        }));
        atmosphere.scale.setScalar(shell);
        atmosphere.renderOrder = 3;
        group.add(atmosphere);
      }
      if (map === 'earth') {
        const {satelliteShadow,casterCount,solarDisc,cloudFrame,cloud,gridTransform,referenceMask}=globeMaterial.uniforms;
        clouds = new THREE.Mesh(sphereGeometry,new THREE.ShaderMaterial({
          vertexShader:vertex, fragmentShader:cloudFragment, transparent:true, depthWrite:false,
          uniforms:{ sun:{ value:emitter }, body:{ value:position }, cloud,gridTransform,referenceMask,
            radius:globeMaterial.uniforms.radius,cloudFrame,satelliteShadow,casterCount,solarDisc,sunlightGain,earthDepth,moonlight },
        }));
        clouds.scale.setScalar(radius * 1.00265);
        clouds.renderOrder = 2;
        group.add(clouds);
      }
      if (entry.rings) {
        rings = ringsMesh(radius,pole,sunlightGain);
        rings.orbit.rotation.set(0,0,physicalBodies[entry.id].tilt);
        pole.applyEuler(rings.orbit.rotation);
        rings.ring.material.uniforms.body.value = position;
        rings.ring.material.uniforms.sun.value = emitter;
        rings.ring.material.uniforms.solarDisc = globeMaterial.uniforms.solarDisc;
        group.add(rings.orbit);
      }
    }
    const globe = new THREE.Mesh(sphereGeometry, globeMaterial);
    globe.scale.setScalar(radius);
    globe.userData.body = entry.id;
    if (clouds) clouds.rotation.copy(globe.rotation);
    group.add(globe);
    scene.add(group);
    bodies.set(entry.id,{ entry, position, group, globe, clouds, atmosphere, rings, pole, lightOrigin:new THREE.Vector3(), emitter, station, corona });
  }

  const earthUniforms=bodies.get('english').globe.material.uniforms;
  let earthWidth=1024;
  const dayMap=textureSlot(textures,true,texture=>{
    earthUniforms.day.value=texture;
    requestFrame();
  });
  const nightMap=textureSlot(textures,name=>name==='earth-night',(texture,width)=>{
    earthUniforms.cityAtlas.value=width;
    earthUniforms.night.value=texture;
    requestFrame();
  });
  const cloudMap=textureSlot(textures,false,(texture,metadata)=>{
    cloudSnapshot={...metadata,texture};
    requestFrame();
  });
  const dayNames={1024:'earth-low',2048:'earth-medium',4096:'earth-high',8192:'earth-detail'};

  function loadEarth() {
    if(!earthLayers) {
      const layers=[['earth-normal','normalMap'],['earth-water','water'],['cloud','cloud'],['earth-optical-depth','earthDepth']];
      earthLayers=Promise.allSettled(layers.map(async ([asset,uniform])=>{
        const texture=await textures.get(asset,false);
        if(uniform==='cloud')referenceCloud=texture;
        else earthUniforms[uniform].value=texture;
        requestFrame();
      })).then(result=>{
        if(result.some(layer=>layer.status==='rejected'))earthLayers=undefined;
      });
    }
    const night=earthWidth===1024 ? nightMap('earth-night',0) : nightMap('cities-'+earthWidth,earthWidth);
    return Promise.allSettled([earthLayers,dayMap(dayNames[earthWidth]),night]);
  }

  async function load(id) {
    const body = bodies.get(id);
    if(id==='logs') {
      body.stationRequest ??= models.load('logs-relay').then((model)=>{
        if(disposed){releaseModel(model);return;}
        model.scale.multiplyScalar(body.entry.radius*1.23);
        model.traverse((object)=>{
          if(!object.isMesh)return;
          object.material.metalness=Math.min(.38,object.material.metalness);
          object.material.roughness=Math.max(.28,object.material.roughness);
        });
        body.station.visible=false;
        body.stationModel=model;
        body.group.add(model);
        requestFrame();
      }).catch(()=>{body.stationRequest=undefined;});
      return body.stationRequest;
    }
    if(body?.entry.sun) {
      prepareSolarLayer(body,'disc','solar-disc','sun-aia304');
      prepareSolarLayer(body,'continuum','solar-photosphere','sun-hmi');
      body.solarTexture ??= textures.get('sun-euv').then((texture)=>{
        body.globe.material.uniforms.atlas.value=texture;
        body.globe.material.uniforms.ready.value=1;
        requestFrame();
      }).catch(()=>{body.solarTexture=undefined;});
      return body.solarTexture;
    }
    const map = body?.entry.map;
    if (!map) return;
    if(map==='earth')orientationRequest ??= fetch('./assets/observation/earth-orientation.json',{signal:AbortSignal.timeout(7000)})
      .then(async (response)=>{
        if(!response.ok)return;
        const frame=await response.json();
        if(!Number.isFinite(frame.start) || !(frame.step>0) || !Array.isArray(frame.rows) || frame.rows.length<2)return;
        earthFrame=frame;
        requestFrame();
      }).catch(()=>{orientationRequest=undefined;});
    if(body.rings && !body.rings.profile) {
      body.rings.profile=textures.get('ring-profile').then((texture)=>{
        body.rings.ring.material.uniforms.atlas.value=texture;
        body.globe.material.uniforms.rings.value=texture;
        requestFrame();
      }).catch(()=>{body.rings.profile=undefined;});
    }
    if(map==='earth')return loadEarth();
    if(pending.has(id))return pending.get(id);
    const loading=(async()=>{
      const {uniforms}=body.globe.material;
      uniforms.day.value=await textures.get(map);
      requestFrame();
      if(body.rings)await body.rings.profile;
      if(map==='mars') {
        uniforms.normalMap.value=await textures.get('mars-mola-normal',false);
        uniforms.measuredTerrain.value=1;
        requestFrame();
      }
    })().catch(()=>pending.delete(id));
    pending.set(id,loading);
    return loading;
  }
  const atlasRay=new THREE.Vector3(), orbitRay=new THREE.Vector3();
  const atlasRotation=new THREE.Quaternion(), rayRotation=new THREE.Quaternion();
  const atlasShift=new THREE.Vector3(), atlasTranslation=new THREE.Vector3();
  const initial = priority==='map' ? Promise.all(['english','politics','math','computing','exam'].map((id)=>load(id)))
    : load(priority==='home' ? 'english' : priority);

  function prepareObservedClouds() {
    cloudRequest ??= fetch('./assets/observation/earth-clouds.json',{signal:AbortSignal.timeout(7000)})
      .then(async response=>{
        if(!response.ok)throw Error('Cloud snapshot unavailable');
        const {captured,grid}=await response.json();
        return {captured,grid,expires:Date.parse(captured)+36*3600000};
      }).catch(()=>{cloudRequest=undefined;});
    cloudRequest.then(metadata=>{
      if(!metadata || disposed || !(Date.now()<metadata.expires) || Date.now()<Date.parse(metadata.captured))return;
      const asset=earthWidth>=4096 ? 'earth-cloud-observed' : 'earth-cloud-medium';
      const {grid}=metadata;
      const fallback=()=>cloudMap(asset,{...metadata,grid:null}).catch(()=>{});
      if(grid?.transform?.length===4 && grid.transform.every(Number.isFinite) &&
        textures.supportsSize(Math.max(grid.width,grid.height))) {
        cloudMap('earth-cloud-grid',metadata).catch(fallback);
      } else fallback();
    });
  }

  function prepareSolarLayer(body,layer,metadata,asset) {
    const request=`${layer}Request`;
    body[request] ??= fetch(`./assets/observation/${metadata}.json`,{signal:AbortSignal.timeout(7000)})
      .then(async (response)=>{
        if(!response.ok)return;
        const {captured,radiusFraction}=await response.json();
        const stamp=Date.parse(captured);
        const age=Date.now()-stamp;
        if(!Number.isFinite(age) || age<0 || age>18*3600000 || radiusFraction<=0 || radiusFraction>=.5)return;
        const texture=await textures.get(asset,false);
        const captureDay=tdbFromUtc(stamp/1000);
        const {x,y,z}=ephemerisAt('english',captureDay);
        const view=new THREE.Vector3(x,y,z).normalize();
        const pole=new THREE.Vector3(), right=new THREE.Vector3(), up=new THREE.Vector3();
        const inverse=new THREE.Quaternion();
        alignSphere(inverse,rotationAngles('exam',captureDay),pole);
        inverse.invert();
        right.crossVectors(pole,view).normalize();
        up.crossVectors(view,right).normalize();
        const uniforms=body.globe.material.uniforms;
        uniforms[layer].value=texture;
        uniforms[`${layer}Radius`].value=radiusFraction;
        uniforms[`${layer}View`].value.copy(view).applyQuaternion(inverse);
        uniforms[`${layer}Right`].value.copy(right).applyQuaternion(inverse);
        uniforms[`${layer}Up`].value.copy(up).applyQuaternion(inverse);
        body[`${layer}Snapshot`]={captureDay,captured,expires:stamp+18*3600000};
        requestFrame();
      }).catch(()=>{body[request]=undefined;});
  }

  return {
    bodies,
    initial,
    setEarthResolution(width) {
      earthWidth=width;
      prepareObservedClouds();
      return load('english');
    },
    terrestrialFrame(stamp,rotation) {
      if(!sampleEarthFrame(earthFrame,stamp,rotation))alignSphere(rotation,rotationAngles('english',tdbFromUtc(stamp)));
    },
    projectionDate(id){return id==='english' ? bodies.get(id).cloudDate : id==='exam' ? bodies.get(id).solarDate : null;},
    load,
    update(days, elapsedDays, time, trueScale=0, localView=null, perspective=0, useRecentObservations=true, atlas=null, blend=0, anchor=null, chartVisibility=1, chartDay=days, chartAmount=0) {
      const earth=bodies.get('english');
      const now=Date.now();
      const snapshot=useRecentObservations && cloudSnapshot?.expires>now ? cloudSnapshot : null;
      const cloud=snapshot?.texture ?? referenceCloud;
      earthUniforms.cloud.value=cloud;
      earthUniforms.referenceMask.value=referenceCloud;
      if(snapshot?.grid)earthUniforms.gridTransform.value.fromArray(snapshot.grid.transform);
      else earthUniforms.gridTransform.value.set(0,0,0,0);
      earth.cloudDate=snapshot?.captured ?? null;
      for (const body of bodies.values()) {
        const {entry,globe,position}=body;
        if(entry.sun) {
          const uniforms=globe.material.uniforms;

          uniforms.elapsedDays.value=elapsedDays;
          for(const layer of ['disc','continuum']) {
            const sample=body[`${layer}Snapshot`];
            const recent=useRecentObservations && sample?.expires>now ? sample : null;
            uniforms[`${layer}Ready`].value=recent ? 1 : 0;
            uniforms[`${layer}Days`].value=recent ? days-recent.captureDay : 0;
            body[`${layer}Date`]=recent?.captured ?? null;
          }
          body.solarDate=body.discDate;
          align(body,days,0);
        }
        if(body.station) body.station.rotation.set(.38,time*.047+.96,.24);
        if(body.stationModel)body.stationModel.rotation.set(.32,time*.055+.96,.24);
        const physical=physicalBodies[entry.id];
        if (physical) {
          const real=ephemerisAt(entry.id,days);
          const precise=chartAmount>0 ? ephemerisAt(entry.id,chartDay) : real;
          if(atlas?.has(entry.id))displaceAtlas(atlas.get(entry.id),precise,real,chartAmount);
          // Return to the live orbit along the short arc, not by winding
          // backwards through every simulated revolution on approach.
          if(chartAmount>0 && chartAmount<1) {
            orbitRay.copy(real);
            atlasRay.copy(precise);
            const length=THREE.MathUtils.lerp(orbitRay.length(),atlasRay.length(),chartAmount);
            atlasRotation.setFromUnitVectors(orbitRay.normalize(),atlasRay.normalize());
            orbitRay.applyQuaternion(rayRotation.identity().slerp(atlasRotation,chartAmount)).multiplyScalar(length);
            Object.assign(precise,{x:orbitRay.x,y:orbitRay.y,z:orbitRay.z});
          }
          body.ephemeris=precise;
          body.lightOrigin.set(-real.x,-real.y,-real.z);
          body.distanceAU=Math.hypot(precise.x,precise.y,precise.z);
          const scale=THREE.MathUtils.lerp(physical.displayAxis/precise.semiMajorAU,chartUnitsPerAU,trueScale);
          position.set(precise.x*scale,precise.y*scale,precise.z*scale);
          globe.material.uniforms.solarDisc.value=Math.asin(695700/(body.distanceAU*astronomicalUnitKm));
          globe.material.uniforms.sunlightGain.value=(precise.semiMajorAU/body.distanceAU)**2;
          align(body,days,body.cloudDate ? 0 : elapsedDays*.46,earthFrame);
          if(body.rings && body.atmosphere)body.atmosphere.quaternion.copy(globe.quaternion);
        }
        const placement=blend>0 ? atlas?.get(entry.id) : null;
        if(!physical)position.set(...entry.position);
        if(placement)position.lerp(placement.position,blend);
        if(physical) {
          const {x,y,z}=body.ephemeris;
          orbitRay.set(-x,-y,-z).normalize();
          // Flight framing and companion placement always use the final,
          // physical direction, even during a departure from the atlas.
          body.lightOrigin.setLength(24).add(position);
          if(placement) {
            // The atlas is a staged system. Rotate the source back onto
            // the ephemeris vector during flight without crossing zero.
            atlasRay.copy(atlas.get('exam').position).sub(placement.position);
            const apparent=Math.asin(Math.min(1,atlas.get('exam').scale*bodies.get('exam').entry.radius/atlasRay.length()));
            const disc=globe.material.uniforms.solarDisc;
            disc.value=THREE.MathUtils.lerp(disc.value,apparent,blend);
            atlasRotation.setFromUnitVectors(orbitRay,atlasRay.normalize());
            orbitRay.applyQuaternion(rayRotation.identity().slerp(atlasRotation,blend));
          }
          body.emitter.copy(orbitRay).multiplyScalar(24).add(position);
        }
      }
    // Keep background bodies on the atlas side of the handoff. Otherwise
    // the illustrative Sun passes right through the observer on lift-off.
    if(anchor && blend>0) {
      const origin=bodies.get(anchor).position;
      const endpoint=atlas.get(anchor).position;
      const shift=atlasShift.copy(origin).sub(endpoint);
      const weight=THREE.MathUtils.smoothstep(blend,0,.48);
      for(const body of bodies.values()) {
        if(body.entry.id===anchor)continue;
        const destination=atlas.get(body.entry.id).position;
        const translation=atlasTranslation.copy(destination).add(shift).sub(body.position).multiplyScalar(weight);
        body.position.add(translation);
        body.lightOrigin.add(translation);
        body.emitter.add(translation);
      }
    }
      const observer=bodies.get(localView);
      const origin=observer?.ephemeris ?? solarCenter;
      for (const body of bodies.values()) {
        const {entry,globe,position,group,atmosphere,rings,corona}=body;
        const physical=physicalBodies[entry.id];
        const presentation=blend>0 ? atlas?.get(entry.id) : null;
        if(physical || entry.sun) {
          const bodyRadiusKm=physical?.radiusKm ?? 695700;
          const ratio=bodyRadiusKm*chartUnitsPerAU/(astronomicalUnitKm*entry.radius);
          let scale=THREE.MathUtils.lerp(1,ratio,trueScale);
          if (observer && body!==observer && perspective>0) {
            const {x,y,z}=body.ephemeris ?? solarCenter;
            const distanceKm=Math.hypot(x-origin.x,y-origin.y,z-origin.z)*astronomicalUnitKm;
            const apparent=position.distanceTo(observer.position)*bodyRadiusKm/(distanceKm*entry.radius);
            scale=THREE.MathUtils.lerp(scale,apparent,perspective);
          }
          if(presentation) {
            // Match the logarithmic range of orbitPath. Linear radius
            // interpolation made the destination swell and recede mid-flight.
            scale=entry.id===anchor
              ? scale*Math.pow(presentation.scale/scale,blend)
              : THREE.MathUtils.lerp(scale,presentation.scale,blend);
          }
          if(anchor && anchor!==entry.id)scale=THREE.MathUtils.lerp(
            Math.min(scale,.0001),scale,THREE.MathUtils.smoothstep(blend,.40,.985));
          if(!entry.sun && entry.id!=='english')scale*=Math.max(.0001,chartVisibility);
          group.scale.setScalar(scale);
          if(corona)corona.material.uniforms.radius.value=entry.radius*scale;
          if(physical) globe.material.uniforms.radius.value=entry.radius*scale;
          if(atmosphere) {
            const uniforms=atmosphere.material.uniforms;
            uniforms.radius.value=entry.radius*scale;
            uniforms.shell.value=atmosphere.scale.x*scale;
          }
          if(rings) rings.ring.material.uniforms.radius.value=entry.radius*scale;
        } else {
          const nearAtlas=anchor ? THREE.MathUtils.smoothstep(blend,.40,.985) : 1;
          const scale=presentation ? THREE.MathUtils.lerp(1,presentation.scale,blend) : 1;
          group.scale.setScalar(scale*chartVisibility*nearAtlas);
        }
      }
    },
    dispose() {
      disposed=true;
      halo.dispose();
      const geometries=new Set([geometry,small,oblate]);
      const materials=new Set();
      for (const { group,station,stationModel } of bodies.values()) {
        if(stationModel){stationModel.removeFromParent();releaseModel(stationModel);}
        station?.userData.texture?.dispose();
        group.traverse((object)=>{
          if(object.material) materials.add(object.material);
          if(object.geometry) geometries.add(object.geometry);
        });
      }
      for(const material of materials) material.dispose();
      for(const shape of geometries) shape.dispose();
      black.dispose();
      flatNormal.dispose();
      clear.dispose();
    },
  };
}
