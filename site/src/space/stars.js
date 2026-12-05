import * as THREE from 'three';
import { obliquity } from './ephemeris.js';

const cos=Math.cos(obliquity),sin=Math.sin(obliquity);
const mas=Math.PI/(180*3600000);
const radians=Math.PI/180;

export function createStarField(world, redraw) {
  const geometry=new THREE.BufferGeometry();
  const observer=new THREE.Vector3();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    uniforms:{observer:{value:observer},years:{value:35},pixelRatio:{value:1},exposure:{value:1}},
    vertexShader:`
      attribute vec3 drift;
      attribute vec3 photometry;
      uniform float years;
      uniform float pixelRatio;
      uniform vec3 observer;
      varying vec2 light;
      void main(){
        vec3 direction=normalize(position+years*drift);
        if(photometry.x>0.) direction=normalize(direction-observer*photometry.x);
        vec4 view=vec4(mat3(viewMatrix)*direction*318.,1.);
        gl_Position=projectionMatrix*view;
        float brightness=pow(10.,-.4*photometry.y);
        gl_PointSize=(1.12+3.2*pow(min(1.,brightness),.39))*pixelRatio;
        light=vec2(brightness,photometry.z);
      }
    `,
    fragmentShader:`
      uniform float exposure;
      varying vec2 light;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=dot(p,p);
        if(d>.25)discard;
        float brightness=min(1.,.135+1.9*pow(light.x,.36))*exp(-15.*d);
        vec3 tint=mix(vec3(.65,.79,1.),vec3(1.,.75,.53),smoothstep(-.25,1.7,light.y));
        gl_FragColor=vec4(tint,brightness*exposure);
      }
    `,
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;
  points.renderOrder=-8;
  points.visible=false;
  world.add(points);
  let count=0;
  let disposed=false;
  function load() {
    return fetch('./assets/observation/stars.json',{signal:AbortSignal.timeout(9000)})
      .then((response)=>{if(!response.ok)throw Error('Catalogue unavailable');return response.json();})
      .then((rows)=>{
        if(disposed)return;
        const directions=[],motions=[],photometry=[];
        function add(vector,x,y,z){vector.push(x,z*cos-y*sin,-y*cos-z*sin);}
        for(const [ra,dec,parallax,mag,color,rightMotion,declinationMotion] of rows) {
          const longitude=ra*radians,latitude=dec*radians;
          const ca=Math.cos(longitude),sa=Math.sin(longitude),cl=Math.cos(latitude),sl=Math.sin(latitude);
          add(directions,cl*ca,cl*sa,sl);
          add(motions,(-sa*rightMotion-sl*ca*declinationMotion)*mas,
            (ca*rightMotion-sl*sa*declinationMotion)*mas,cl*declinationMotion*mas);
          photometry.push(Math.max(0,parallax)/1000,mag,color);
        }
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(directions,3));
        geometry.setAttribute('drift',new THREE.Float32BufferAttribute(motions,3));
        geometry.setAttribute('photometry',new THREE.Float32BufferAttribute(photometry,3));
        count=rows.length;
        points.visible=true;
        redraw();
      }).catch(()=>{});
  }
  return {load,count:()=>count,
    update(day,position,ratio,exposure,low) {
      observer.set(position?.x??0,position?.y??0,position?.z??0).divideScalar(206264.806);
      material.uniforms.years.value=day/365.25+8.75;
      material.uniforms.pixelRatio.value=ratio;
      material.uniforms.exposure.value=exposure;
      geometry.setDrawRange(0,low ? Math.min(2800,count) : count);
    },
    dispose(){disposed=true;world.remove(points);geometry.dispose();material.dispose();},
  };
}
