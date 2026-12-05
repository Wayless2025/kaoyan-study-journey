import * as THREE from 'three';

const vertexShader=`
  varying vec3 samplePosition;
  void main(){
    samplePosition=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(samplePosition,1.);
  }
`;

const fragmentShader=`
  varying vec3 samplePosition;
  uniform vec3 center;
  uniform float radius;
  uniform float solarVisibility;
  const float surfaceKm=2574.7;
  const float outerRadius=1.233;

  float scattering(float cosine,float g) {
    return (1.-g*g)/pow(1.+g*g-2.*g*cosine,1.5);
  }

  void main(){
    vec3 eye=(cameraPosition-center)/radius;
    vec3 ray=normalize(samplePosition-cameraPosition);
    float along=dot(eye,ray);
    float tangent=dot(eye,eye)-along*along;
    float boundary=outerRadius*outerRadius-tangent;
    if(boundary<=0.)discard;
    float front=max(0.,-along-sqrt(boundary));
    float back=tangent<1. ? -along-sqrt(1.-tangent) : -along+sqrt(boundary);
    float span=max(0.,back-front);
    if(span==0.)discard;
    vec3 toSun=normalize(-center);
    float phase=dot(ray,toSun);
    float wide=scattering(phase,.42);
    float narrow=scattering(phase,.17);
    float stepKm=span*surfaceKm/18.;
    vec3 radiance=vec3(0.);
    float transmission=1.;
    for(int i=0;i<18;i++){
      vec3 p=eye+ray*(front+span*(float(i)+.5)/18.);
      float altitude=max(0.,(length(p)-1.)*surfaceKm);
      float lower=.0043*exp(-altitude/104.);
      float high=(altitude-450.)/24.;
      float upper=.00032*exp(-high*high);
      float density=lower+upper;
      float sunAlong=dot(p,toSun);
      float nearest=length(p-toSun*min(0.,sunAlong));
      float lit=smoothstep(1.,1.011,nearest);
      float absorbed=1.-exp(-density*stepKm);
      vec3 hue=(vec3(.68,.30,.078)*lower*wide+vec3(.14,.34,.83)*upper*narrow)/max(density,1.e-7);
      radiance+=transmission*absorbed*hue*lit*.58;
      transmission*=1.-absorbed;
    }
    float opacity=1.-transmission;
    gl_FragColor=vec4(radiance*solarVisibility/max(opacity,1.e-5),opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createTitanHaze(sphere,center) {
  const shell=new THREE.Mesh(sphere,new THREE.ShaderMaterial({
    uniforms:{center:{value:center},radius:{value:1},solarVisibility:{value:1}},vertexShader,fragmentShader,
    transparent:true,depthWrite:false,
  }));
  shell.scale.setScalar(1.233);
  shell.visible=false;
  return shell;
}
