import * as THREE from 'three';

// Body coordinates use +Y north and increasing longitude towards -Z at 0°.
// All relief calculations are in km, independently of the atlas display scale.
const vertex=`
  varying vec3 bodyPoint;
  varying vec3 toEye;
  varying vec2 chart;
  uniform sampler2D terrain;
  uniform float hasRelief;
  void main() {
    chart=uv;
    bodyPoint=normal;
    float height=0.;
    if(hasRelief>.5) {
      float level=textureLod(terrain,uv,1.5).b;
      height=(level*255.-128.)/11.;
    }
    vec4 world=modelMatrix*vec4(position*(1.+height/1737.4),1.);
    toEye=(cameraPosition-world.xyz)*mat3(modelMatrix);
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;

const fragment=`
  varying vec3 bodyPoint;
  varying vec3 toEye;
  varying vec2 chart;
  uniform vec3 sun;
  uniform vec3 earth;
  uniform float direct;
  uniform float bounce;
  uniform float hasColor;
  uniform float hasRelief;
  uniform sampler2D albedo;
  uniform sampler2D terrain;
  const float pi=3.14159265;
  const float radius=1737.4;

  // Sample the local horizon towards the Sun. The ray rises over a curved
  // reference sphere. A finite solar disc softens the occulting ridge.
  float horizon(vec3 p,float cosine,float h,float lod) {
    vec3 tangent=normalize(sun-cosine*p);
    float slope=cosine*inversesqrt(max(.001,1.-cosine*cosine));
    float light=1.;
    float distanceKm=2.1*exp2(lod*.62);
    for(int i=0;i<10;i++) {
      vec3 q=normalize(p+tangent*(distanceKm/radius));
      vec2 uv=vec2(.5-atan(q.z,q.x)/(2.*pi),.5+asin(clamp(q.y,-1.,1.))/pi);
      float ridge=(textureLod(terrain,uv,lod).b*255.-128.)/11.;
      float above=h+distanceKm*(slope+distanceKm/(2.*radius))-ridge;
      float penumbra=.10+distanceKm*.00465;
      light=min(light,smoothstep(-penumbra,penumbra,above+.065));
      distanceKm*=1.61;
    }
    return light;
  }

  void main() {
    vec3 p=normalize(bodyPoint);
    vec3 view=normalize(toEye);
    vec3 rock=hasColor>.5 ? texture2D(albedo,chart).rgb : vec3(.52,.50,.47);
    vec3 n=p;
    float mu=dot(p,sun);
    float shadow=smoothstep(-.00465,.00465,mu);
    if(hasRelief>.5) {
      // Match the horizon and the local height footprint. Sampling ridges
      // at native resolution against averaged floors creates crawling dots.
      float span=radius*min(length(dFdx(p)),length(dFdy(p)));
      float lod=clamp(log2(max(1.,span/2.4)),0.,4.);
      vec3 sampleData=textureLod(terrain,chart,lod).rgb*255.-128.;
      vec2 slope=sampleData.rg/127.;
      vec3 east=normalize(vec3(p.z,0.,-p.x)+vec3(0.,0.,.000001));
      vec3 north=cross(p,east);
      n=normalize(p*sqrt(max(.001,1.-dot(slope,slope)))+east*slope.x+north*slope.y);
      if(mu>-.12 && mu<.52 && dot(n,sun)>0.) {
        float h=sampleData.b/11.;
        float visibility=horizon(p,mu,h,lod)*smoothstep(-.12,-.045,mu);
        shadow=mix(visibility,shadow,smoothstep(.28,.52,mu));
      }
    }
    // Diffuse and Lommel-Seeliger terms for airless, backscattering regolith.
    float incidence=max(0.,dot(n,sun));
    float emission=max(.04,dot(n,view));
    float phase=acos(clamp(dot(sun,view),-1.,1.));
    float scatter=.74*incidence/(incidence+emission)+.26*incidence;
    float gain=.89+.29*exp(-phase*1.6)+.15*exp(-phase*18.);
    vec3 reflected=vec3(.73,.84,1.)*max(0.,dot(n,earth))*bounce;
    vec3 radiance=rock*(reflected+gain*direct*shadow*scatter);
    gl_FragColor=vec4(radiance,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createMoon(assets,redraw) {
  const uniforms={
    albedo:{value:null},terrain:{value:null},hasRelief:{value:0},hasColor:{value:0},
    sun:{value:new THREE.Vector3()},earth:{value:new THREE.Vector3()},
    direct:{value:1},bounce:{value:0},
  };
  const material=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms});
  const orbital=new THREE.SphereGeometry(1,128,80);
  const mesh=new THREE.Mesh(orbital,material);
  const inverse=new THREE.Quaternion();
  const requested=new Set();
  let close,disposed=false,retryAt=0;
  function request(name,relief=false) {
    if(requested.has(name))return;
    requested.add(name);
    assets.get(name,!relief).then(texture=>{
      if(disposed)return;
      if(relief) {
        uniforms.terrain.value=texture;
        uniforms.hasRelief.value=1;
      } else if((uniforms.albedo.value?.image.width ?? 0)<texture.image.width) {
        uniforms.albedo.value=texture;
        uniforms.hasColor.value=1;
      }
      redraw();
    }).catch(()=>{
      requested.delete(name);
      retryAt=performance.now()+15000;
    });
  }
  return {
    mesh,
    update(rotation,sunRay,relative,visibility,phase,focused) {
      inverse.copy(rotation).invert();
      uniforms.sun.value.copy(sunRay).normalize().applyQuaternion(inverse);
      uniforms.earth.value.copy(relative).normalize().negate().applyQuaternion(inverse);
      uniforms.direct.value=visibility;
      // Earth phase as viewed from the Moon, with an exposure lift for the night side.
      const q=Math.acos(THREE.MathUtils.clamp(1-2*phase,-1,1));
      uniforms.bounce.value=.032*(Math.sin(q)+(Math.PI-q)*Math.cos(q))/Math.PI*(384400/relative.length())**2;
      if(performance.now()>=retryAt) {
        request('moon-lroc');
        if(focused) {
          if(assets.supportsSize(5760))request('moon-terrain',true);
          if(assets.supportsSize(8192))request('moon-albedo');
        }
      }
      if(focused && !close)close=new THREE.SphereGeometry(1,512,256);
      mesh.geometry=focused ? close : orbital;
    },
    dispose() {
      disposed=true;
      // The active mesh's geometry and material are released by the orbit scene.
      if(mesh.geometry!==orbital)orbital.dispose();
      else close?.dispose();
    },
  };
}
