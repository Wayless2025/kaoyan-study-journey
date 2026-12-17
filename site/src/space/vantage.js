import { Vector3 } from 'three';
import sites from './light-sites.json' with {type:'json'};

// Scout viewpoints once, when the scene is created. Rotate the camera around
// the Sun–Earth line, never the Earth or the celestial reference frame.
export function chooseVantage(earth,aspect,compose) {
  const sitesInView=[];
  for(const [latitude,longitude,weight] of sites) {
    const phi=latitude*Math.PI/180, lambda=longitude*Math.PI/180;
    const point=new Vector3(Math.cos(phi)*Math.cos(lambda), Math.sin(phi), -Math.cos(phi)*Math.sin(lambda))
      .applyQuaternion(earth.globe.quaternion);
    sitesInView.push({point,weight});
  }
  let best=-Infinity, angle=0;
  const ray=new Vector3(), forward=new Vector3(), right=new Vector3(), up=new Vector3();
  const sun=earth.lightOrigin.clone().sub(earth.position).normalize();
  const origin=new Vector3(), empty={x:0,y:0};
  const aperture=Math.tan(41*Math.PI/360);
  for(let k=0;k<96;k++) {
    const azimuth=k*Math.PI/48;
    const frame=compose(earth,aspect,empty,0,azimuth);
    origin.copy(frame.position).sub(earth.position).divideScalar(earth.entry.radius);
    forward.copy(frame.target).sub(frame.position).normalize();
    right.crossVectors(forward,frame.up).normalize();
    up.crossVectors(right,forward);
    let score=0;
    for(const {point,weight} of sitesInView) {
      const elevation=point.dot(sun);
      if(elevation>-.045 || point.dot(origin)<=1.015)continue;
      ray.copy(point).sub(origin);
      const span=ray.dot(forward)*aperture;
      if(span<=0)continue;
      const x=ray.dot(right)/(span*aspect), y=ray.dot(up)/span;
      if(Math.abs(x)>1 || y>0 || y<-.99)continue;
      const cost=((x+.18)/.65)**2+((y+.51)/.36)**2;
      score+=weight*Math.exp(-cost)*Math.min(1,-elevation*7);
    }
    if(score>best){angle=azimuth;best=score;}
  }
  return angle;
}
