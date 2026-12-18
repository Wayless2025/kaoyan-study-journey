import * as THREE from 'three';

// Work in units of the displayed primary radius. Only the eye moves.
// World positions and the ephemeris stay fixed during composition.
export function subjectLens(id,aspect) {
  const rings=id==='computing';
  return aspect<1 ? {range:Math.max(8.5,(rings?6:3.7)/aspect),x:0,y:.15}
    : {range:rings ? 8.3 : Math.max(4.95,5.75/aspect),x:-.158,y:.03};
}

export const phaseOf={english:.76,politics:.74,math:.94,computing:.72};

// Test the segment to the center against the planet, including Saturn's
// polar flattening. A satellite crossing the near hemisphere is visible.
export function blocked(eye,point,axis) {
  const e=axis ? eye.dot(axis) : 0;
  const p=axis ? point.dot(axis) : 0;
  const k=1/(.902*.902)-1;
  const ee=eye.lengthSq()+k*e*e, pp=point.lengthSq()+k*p*p;
  const ep=eye.dot(point)+k*e*p;
  const length=ee+pp-2*ep;
  const t=length>0 ? (ee-ep)/length : 0;
  return t>0 && t<1 && ee-t*t*length<1;
}

export function frameCompanions({id,companions,solarAngle,aspect,fov,initial,pole,height=900}) {
  const lens=subjectLens(id,aspect);
  const tall=aspect<1;
  const tangent=Math.tan(fov*Math.PI/360);
  const rings=id==='computing';
  const base=phaseOf[id]+initial.yaw;
  const behind=new THREE.Vector3(),eye=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3();
  const visible=[];
  let best=-Infinity,view=initial,framedMoon=false;
  function evaluate(delta,pitch,extra,shift=0) {
    const a=solarAngle+base+delta;
    const range=lens.range*initial.zoom*extra;
    const cp=Math.cos(pitch);
    behind.set(Math.sin(a)*cp,Math.sin(pitch),Math.cos(a)*cp);
    eye.copy(behind).multiplyScalar(range);
    right.set(Math.cos(a),0,-Math.sin(a));
    up.crossVectors(behind,right);
    const light=cp*Math.cos(base+delta);
    // Keep a readable terminator, the illuminated ring face and a large primary.
    if(light<-.24 || (rings && Math.abs(behind.dot(pole))<.24))return;
    let value=-1.9*(extra-1)-.16*Math.abs(delta)-.34*Math.abs(pitch-initial.pitch)-.85*Math.abs(light-.57);
    value-=Math.abs(shift)*3;
    visible.length=0;
    let hasMoon=false;
    for(const item of companions) {
      const v=item.position;
      const depth=range-v.dot(behind);
      if(depth<=.12 || blocked(eye,v,rings?pole:null))continue;
      const k=1/(depth*tangent);
      const x=v.dot(right)*k/aspect-(lens.x+shift)*2;
      const y=v.dot(up)*k+lens.y*2;
      const size=item.radius*k;
      const weight=item.id==='moon' ? 9 : item.artificial ? .72 : 2;
      if(Math.abs(x)+size/aspect>.93 || y+size>.81 || y-size<(tall?-.03:-.61))continue;
      if(tall ? y>.65 && x>-.16 : (x>.46 && y>.52 || x<-.22 && y<.01))continue;
      const top=(1-y-size)*height/2;
      if(top<(x>.02 ? 152 : tall ? 116 : 85))continue;
      if(!tall && height<=520 && x>.51 && y<-.08)continue;
      if(id==='english' && !tall && x<-.2 && y>.18)continue;
      const rim=Math.hypot((x+(lens.x+shift)*2)*aspect,y-lens.y*2)-1/(tangent*Math.sqrt(range*range-1))-size;
      if(item.id==='moon') {
        if(rim<.042)continue;
        hasMoon=true;
      }
      let score=1;
      if(rim<.03)score=item.artificial ? .45 : .35;
      else score+=.28*Math.min(1,rim*4);
      for(const other of visible) {
        if(Math.hypot((x-other.x)*aspect,y-other.y)<.18+size+other.size)score-=.8;
      }
      visible.push({x,y,size});
      value+=score*weight;
    }
    if(value>best) {
      best=value;
      framedMoon=hasMoon;
      view={yaw:initial.yaw+delta,pitch,zoom:initial.zoom*extra,shift};
    }
  }
  evaluate(0,initial.pitch,1);
  for(const extra of [1,1.12,1.27]) {
    for(let i=-20;i<=20;i++) {
      for(let j=-5;j<=6;j++)evaluate(i*Math.PI/20,j*.15,extra);
    }
  }
  // Near conjunction a regular azimuth grid can miss the entire interval
  // between an occultation and the edge of a narrow screen. Sample around
  // the lunar direction, permitting a small off-axis shift of the framing.
  const moon=companions.find(item=>item.id==='moon');
  if(moon && !framedMoon) {
    const v=moon.position;
    const azimuth=Math.atan2(v.x,v.z);
    const latitude=Math.atan2(v.y,Math.hypot(v.x,v.z));
    const shift=tall ? .125 : .09;
    for(const extra of [1.12,1.28,1.46,1.68]) {
      for(const side of [1,-1]) {
        const center=azimuth-solarAngle-base+(side<0?Math.PI:0);
        for(let i=-24;i<=24;i++) {
          const angle=center+i*(side<0 ? .048 : .018);
          const delta=Math.atan2(Math.sin(angle),Math.cos(angle));
          for(const step of [-.28,-.145,-.07,0,.07,.145,.28]) {
            const tilt=side*latitude+step;
            if(Math.abs(tilt)>1.25)continue;
            evaluate(delta,tilt,extra);
            evaluate(delta,tilt,extra,shift);
            evaluate(delta,tilt,extra,-shift);
          }
        }
      }
      if(framedMoon)break;
    }
  }
  return view;
}
