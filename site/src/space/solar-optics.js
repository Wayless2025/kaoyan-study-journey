import * as THREE from 'three';

// Light scattered in the virtual lens, in units of the Sun's apparent
// radius. The photosphere and its coronal streamers remain separate meshes.
export function createSolarOptics(scene,bodies) {
  const sun=bodies.get('exam');
  const delta=new THREE.Vector3(), sight=new THREE.Vector3();
  const optics=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending,
    uniforms:{signal:{value:0}},
    vertexShader:`
      varying vec2 field;
      void main() {
        field=position.xy*24.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 field;
      uniform float signal;
      void main() {
        float r=length(field);
        if(r>=24.) discard;
        float edge=max(0.,r-.94);
        float falloff=1.-smoothstep(10.,24.,r);
        float veil=.23/(1.+.11*edge*edge)+.066*exp(-edge*.104);
        float fringe=.30*exp(-2.1*edge);
        float diffraction=.070*exp(-abs(field.y)*6.)*exp(-abs(field.x)*.15);
        vec3 light=vec3(1.,.71,.42)*veil+vec3(1.,.87,.68)*(fringe+diffraction);
        gl_FragColor=vec4(light,falloff*signal);
      }
    `,
  }));
  optics.renderOrder=8;
  optics.visible=false;
  scene.add(optics);
  return {
    update(camera,blend) {
      optics.visible=false;
      if(!sun.group.visible || blend<.01)return;
      const radius=sun.entry.radius*sun.group.scale.x;
      const depth=sight.copy(sun.position).sub(camera.position).length();
      if(depth<=radius)return;
      sight.divideScalar(depth);
      let visibility=THREE.MathUtils.smoothstep(blend,.30,.94);
      // Estimate the obscured fraction at each limb. A transparent disc in
      // front of the scene would otherwise leak through an eclipsing planet.
      for(const body of bodies.values()) {
        if(!body.group.visible||!body.entry.subject)continue;
        delta.copy(body.position).sub(camera.position);
        const along=delta.dot(sight);
        if(along<=0||along>=depth)continue;
        const offset=delta.addScaledVector(sight,-along).length()-body.entry.radius*body.group.scale.x;
        const width=radius*along/depth;
        visibility*=THREE.MathUtils.smoothstep(offset,-width,width);
      }
      if(visibility<=.001)return;
      optics.visible=true;
      optics.position.copy(sun.position);
      optics.quaternion.copy(camera.quaternion);
      optics.scale.setScalar(radius*24);
      optics.material.uniforms.signal.value=visibility;
    },
    dispose(){scene.remove(optics);optics.geometry.dispose();optics.material.dispose();},
  };
}
