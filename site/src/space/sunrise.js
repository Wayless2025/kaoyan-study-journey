import * as THREE from 'three';

// A finite solar disc and a local camera response. The ray directions are
// evaluated at infinity so changing the scale of the atlas cannot move sunrise.
export function createSunrise(scene) {
  const center=new THREE.Vector3(), observer=new THREE.Vector3(), direction=new THREE.Vector3();
  const uniforms={
    center:{value:center}, observer:{value:observer}, sunlight:{value:direction},
    radius:{value:.00465}, strength:{value:0}, focal:{value:new THREE.Vector2()},
    offset:{value:new THREE.Vector2()}, orientation:{value:new THREE.Matrix3()},
  };
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms,transparent:true,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending,
    toneMapped:false,
    vertexShader:`
      uniform vec3 center;
      uniform vec2 focal;
      varying vec2 ndc;
      void main() {
        ndc=center.xy+position.xy*focal*.39;
        gl_Position=vec4(ndc,0.,1.);
      }`,
    fragmentShader:`
      uniform vec3 observer, sunlight;
      uniform mat3 orientation;
      uniform vec2 focal, offset;
      uniform float radius, strength;
      varying vec2 ndc;
      void main(){
        vec3 ray=normalize(orientation*vec3((ndc+offset)/focal,-1.));
        float separation=length(ray-sunlight);
        float d=separation/radius;
        float aa=max(fwidth(d)*.58,.025);
        float disc=1.-smoothstep(1.-aa,1.+aa,d);
        float impact=length(cross(observer,ray))-1.;
        float height=impact*6371.;
        // Limb extinction affects the direct image. Light scattered inside
        // the lens can extend over the dark foreground.
        vec3 trans=exp(-vec3(2.2,5.6,13.)*exp(-max(0.,height)/8.));
        float clear=smoothstep(-1.,3.,height);
        float altitude=(length(cross(observer,sunlight))-1.)*6371.;
        float reveal=smoothstep(-16.,31.,altitude);
        vec3 tint=mix(vec3(1.,.44,.14),vec3(1.,.82,.59),smoothstep(4.,96.,altitude));
        float core=2.3*exp(-.47*d)+.46*exp(-.104*d);
        float veil=.19*exp(-.035*d);
        vec3 glow=tint*(core+veil)*reveal;
        vec3 light=disc*clear*trans*vec3(3.3,2.9,2.5)+glow*(1.-smoothstep(.22,.386,separation));
        gl_FragColor=vec4(light,strength);
      }`,
  }));
  mesh.frustumCulled=false;
  mesh.renderOrder=8;
  mesh.visible=false;
  scene.add(mesh);
  return {
    update(camera,earth,amount) {
      mesh.visible=amount>.001;
      if(!mesh.visible)return;
      observer.copy(camera.position).sub(earth.position).divideScalar(earth.entry.radius*earth.group.scale.x);
      direction.copy(earth.lightOrigin).sub(earth.position).normalize();
      const elements=camera.projectionMatrix.elements;
      uniforms.orientation.value.setFromMatrix4(camera.matrixWorld);
      center.copy(direction).transformDirection(camera.matrixWorldInverse);
      if(center.z>=-.1 || observer.dot(direction)>=0 || observer.length()>2.6) {
        mesh.visible=false;
        return;
      }
      uniforms.radius.value=earth.globe.material.uniforms.solarDisc.value;
      uniforms.focal.value.set(elements[0],elements[5]);
      uniforms.offset.value.set(elements[8],elements[9]);
      uniforms.strength.value=amount;
      center.applyMatrix4(camera.projectionMatrix);
    },
    dispose(){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();},
  };
}
