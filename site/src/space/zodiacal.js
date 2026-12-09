import * as THREE from 'three';

// COBE/DIRBE smooth-cloud density. The viewport integrates scattered light in ecliptic coordinates.
const fragmentShader=`
  uniform vec3 observer;
  uniform vec3 dustPole;
  uniform float samples;
  varying vec2 tex;

  void main() {
    float phi=tex.x*6.2831853;
    float latitude=(tex.y-.5)*3.14159265;
    float horizontal=cos(latitude);
    vec3 direction=vec3(-cos(phi)*horizontal,sin(latitude),sin(phi)*horizontal);
    float along=dot(observer,direction);
    float discriminant=32.49-dot(observer,observer)+along*along;
    if(discriminant<=0.){gl_FragColor=vec4(0.);return;}
    float reach=sqrt(discriminant);
    float start=max(0.,-along-reach);
    float lengthAlong=-along+reach-start;
    if(lengthAlong<=0.){gl_FragColor=vec4(0.);return;}
    float column=0.;
    for(int i=0;i<48;i++) {
      if(float(i)>=samples) break;
      float lower=float(i)/samples;
      float upper=float(i+1)/samples;
      float step=lengthAlong*(upper*upper-lower*lower);
      vec3 samplePoint=observer+direction*(start+.5*lengthAlong*(upper*upper+lower*lower));
      vec3 relative=samplePoint-vec3(.0119,-.00215,-.00548);
      float radius=max(.04,length(relative));
      float height=abs(dot(dustPole,relative))/radius;
      float fan=height<.189 ? height*height/.378 : height-.0945;
      float density=pow(radius,-1.34)*exp(-4.14*pow(fan,.942));
      float solarDistance=max(.05,length(samplePoint));
      float cosine=dot(-direction,samplePoint)/solarDistance;
      float phase=.91/pow(1.09-.6*cosine,1.5);
      float lit=smoothstep(.16,.34,solarDistance)/(solarDistance*solarDistance);
      column+=density*lit*phase*step;
    }
    float light=.12*(1.-exp(-.12*column));
    gl_FragColor=vec4(1.,.90,.77,light);
  }
`;

export function createZodiacalSky(world,renderer) {
  const target=new THREE.WebGLRenderTarget(160,80,{depthBuffer:false});
  target.texture.wrapS=THREE.RepeatWrapping;
  const observer=new THREE.Vector3();
  const tilt=THREE.MathUtils.degToRad(2.03),node=THREE.MathUtils.degToRad(77.7);
  const dustPole=new THREE.Vector3(Math.sin(node)*Math.sin(tilt),Math.cos(tilt),Math.cos(node)*Math.sin(tilt));
  const shader=new THREE.ShaderMaterial({
    depthWrite:false,depthTest:false,uniforms:{observer:{value:observer},dustPole:{value:dustPole},samples:{value:20}},
    vertexShader:'varying vec2 tex; void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader,
  });
  const scene=new THREE.Scene();
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(2,2),shader);
  screen.frustumCulled=false;
  scene.add(screen);
  const dome=new THREE.Mesh(new THREE.SphereGeometry(235,40,24),new THREE.MeshBasicMaterial({
    map:target.texture,side:THREE.BackSide,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,toneMapped:false,opacity:.46,
  }));
  dome.visible=false;
  dome.renderOrder=-9;
  world.add(dome);
  const camera=new THREE.Camera();
  let cacheValid=false,updates=0;

  return {
    setQuality(ultra) {
      const width=ultra ? 640 : 160;
      if (target.width===width) return;
      target.setSize(width,width/2);
      shader.uniforms.samples.value=ultra ? 48 : 20;
      cacheValid=false;
    },
    resolution:()=>target.width,
    update(position,eye,enabled) {
      dome.visible=enabled;
      if(!enabled)return;
      dome.position.copy(eye);
      if(cacheValid && observer.distanceToSquared(position)<.0016)return;
      observer.copy(position);
      const previous=renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(previous);
      cacheValid=true;
      updates++;
    },
    updates:()=>updates,
    dispose() {
      world.remove(dome);
      screen.geometry.dispose();shader.dispose();
      dome.geometry.dispose();dome.material.dispose();target.dispose();
    },
  };
}
