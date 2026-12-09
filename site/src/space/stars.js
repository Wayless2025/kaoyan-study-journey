import * as THREE from 'three';
import { obliquity } from './ephemeris.js';

const cos=Math.cos(obliquity),sin=Math.sin(obliquity);
const mas=Math.PI/(180*3600000);
const radians=Math.PI/180;

function response(wavelength,center,left,right) {
  const offset=(wavelength-center)*(wavelength<center ? left : right);
  return Math.exp(-.5*offset*offset);
}

// Wyman, Sloan and Shirley's visible-band CIE approximation, sampled every 5 nm.
const observerResponse=Array.from({length:81},(_,index)=>{
  const nm=380+index*5;
  const x=.362*response(nm,442,.0624,.0374)+1.056*response(nm,599.8,.0264,.0323)-.065*response(nm,501.1,.049,.0382);
  const y=.821*response(nm,568.8,.0213,.0247)+.286*response(nm,530.9,.0613,.0322);
  const z=1.217*response(nm,437,.0845,.0278)+.681*response(nm,459,.0385,.0725);
  return [nm,x,y,z];
});
const colorCache=new Map();

export function starTint(colorIndex) {
  const bin=Math.round(THREE.MathUtils.clamp(colorIndex,-.36,2.1)*50);
  if(colorCache.has(bin))return colorCache.get(bin);
  const index=bin/50*.92;
  const kelvin=4600*(1/(index+1.7)+1/(index+.62));
  let X=0,Y=0,Z=0;
  for(const [nm,x,y,z] of observerResponse) {
    const radiation=(555/nm)**5/Math.expm1(14387769/(nm*kelvin));
    X+=x*radiation; Y+=y*radiation; Z+=z*radiation;
  }
  const linear=[3.2406*X-1.5372*Y-.4986*Z,-.9689*X+1.8758*Y+.0415*Z,.0557*X-.2040*Y+1.0570*Z];
  const peak=Math.max(...linear);
  const display=linear.map((value)=>{
    const intensity=Math.max(0,value/peak);
    return intensity<=.0031308 ? 12.92*intensity : 1.055*intensity**(1/2.4)-.055;
  });
  colorCache.set(bin,display);
  return display;
}

export function createStarField(world, redraw) {
  const geometry=new THREE.BufferGeometry();
  const observer=new THREE.Vector3();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    uniforms:{observer:{value:observer},years:{value:35},pixelRatio:{value:1},exposure:{value:1}},
    vertexShader:`
      attribute vec3 drift;
      attribute vec2 photometry;
      attribute vec3 chromaticity;
      uniform float years;
      uniform float pixelRatio;
      uniform vec3 observer;
      varying float light;
      varying vec3 tint;
      void main(){
        vec3 direction=normalize(position+years*drift);
        if(photometry.x>0.) direction=normalize(direction-observer*photometry.x);
        vec4 view=vec4(mat3(viewMatrix)*direction*318.,1.);
        gl_Position=projectionMatrix*view;
        float brightness=pow(10.,-.4*photometry.y);
        gl_PointSize=max(1.,(1.38+3.2*pow(min(1.,brightness),.43))*pixelRatio);
        light=brightness;
        tint=chromaticity;
      }
    `,
    fragmentShader:`
      uniform float exposure;
      varying float light;
      varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=dot(p,p);
        if(d>.25)discard;
        float flux=pow(light,.38);
        float core=exp(-18.*d);
        float wings=exp(-7.*d)*smoothstep(.12,.70,flux)*.17;
        float brightness=clamp(flux*2.72*(core+wings),0.,1.);
        gl_FragColor=vec4(mix(tint,vec3(1.),core*smoothstep(.26,.9,flux)*.5),brightness*exposure);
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
        const directions=[],motions=[],photometry=[],chromaticity=[];
        function add(vector,x,y,z){vector.push(x,z*cos-y*sin,-y*cos-z*sin);}
        for(const [ra,dec,parallax,mag,color,rightMotion,declinationMotion] of rows) {
          const longitude=ra*radians,latitude=dec*radians;
          const ca=Math.cos(longitude),sa=Math.sin(longitude),cl=Math.cos(latitude),sl=Math.sin(latitude);
          add(directions,cl*ca,cl*sa,sl);
          add(motions,(-sa*rightMotion-sl*ca*declinationMotion)*mas,
            (ca*rightMotion-sl*sa*declinationMotion)*mas,cl*declinationMotion*mas);
          photometry.push(Math.max(0,parallax)/1000,mag);
          chromaticity.push(...starTint(color));
        }
        geometry.setAttribute('position',new THREE.Float32BufferAttribute(directions,3));
        geometry.setAttribute('drift',new THREE.Float32BufferAttribute(motions,3));
        geometry.setAttribute('photometry',new THREE.Float32BufferAttribute(photometry,2));
        geometry.setAttribute('chromaticity',new THREE.Float32BufferAttribute(chromaticity,3));
        count=rows.length;
        points.visible=true;
        redraw();
      }).catch(()=>{});
  }
  return {load,count:()=>count,renderedCount:()=>geometry.drawRange.count,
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
