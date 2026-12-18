import {Vector3,Quaternion,MathUtils} from 'three';
import {physicalBodies,tdbFromUtc} from './ephemeris.js';
import {ephemerisAt} from './worlds.js';
import {interpolateObserved,earthFootprint} from './observed-orbits.js';

const R=physicalBodies.english.radiusKm;
const {clamp,damp}=MathUtils;

// Elevation of the ray to the centre of the Sun above the reference sphere.
// Only the forward half-line can intersect the Earth. No atmospheric refraction.
export function solarClearance(stamp,relative) {
  const {x,y,z}=ephemerisAt('english',tdbFromUtc(stamp));
  const along=Math.max(0,(x*relative.x+y*relative.y+z*relative.z)/Math.hypot(x,y,z));
  return Math.sqrt(Math.max(0,relative.lengthSq()-along*along))-R;
}

export function nextSunrise(series,from,until) {
  const point=new Vector3();
  function height(t) {
    return interpolateObserved(series,t,point) ? solarClearance(t,point) : NaN;
  }
  let left=from,low=height(left);
  while(left<until && Number.isFinite(low)) {
    let right=Math.min(left+20,until);
    const high=height(right);
    if(low<=0 && high>0) {
      for(let i=0;i<12;i++) {
        const middle=(left+right)*.5, value=height(middle);
        if(!Number.isFinite(value))return null;
        if(value<=0)left=middle;
        else right=middle;
      }
      return (left+right)*.5;
    }
    left=right;low=high;
  }
  return null;
}

// A virtual horizon camera mounted in the orbital frame. Only the trajectory
// is sampled. Neither the spacecraft attitude nor a live video feed is implied.
export function createOrbitalPass(series,info,now,end) {
  const relative=new Vector3(), velocity=new Vector3(), vertical=new Vector3();
  const forward=new Vector3(), tangent=new Vector3(), sight=new Vector3();
  const local=new Vector3(), inverse=new Quaternion();
  const pose={position:new Vector3(),target:new Vector3(),up:new Vector3(),offsetX:0,offsetY:0};
  if(!interpolateObserved(series,now,relative,velocity) || end<=now || relative.length()<=R)return null;
  let stamp=now, mode='live', moving=false, stop=end, event=null, searchAt=-Infinity;
  let yaw=0, pitch=0, pan=0, tilt=0;
  const rate=()=>mode==='sunrise' ? 5 : mode==='orbit' ? 120 : 1;
  function search() {
    if(mode!=='live' || stamp-searchAt<60 && (event===null || stamp<event))return;
    searchAt=stamp;
    event=nextSunrise(series,stamp,Math.min(end,stamp+info.period*3600*1.15));
  }
  search();
  const pass={
    get stamp(){return stamp;},
    get playing(){return moving;},
    get live(){return mode==='live';},
    get angles(){return [yaw,pitch];},
    aim(x,y){yaw=x;pitch=clamp(y,-.82,.48);},
    seek(next,time) {
      if(next==='sunrise' && (event==null || time>=event || end-event<4))return false;
      if(next==='play' && mode!=='live') {
        if(stamp>=stop)return false;
        moving=!moving;
        return true;
      }
      if(time>=end)return false;
      mode=next==='play'?'orbit':next;
      moving=mode!=='live';
      stamp=mode==='sunrise'?Math.max(time,event-28):time;
      stop=mode==='sunrise'?Math.min(end,event+48):end;
      if(mode==='live'){searchAt=-Infinity;search();}
      yaw=pitch=pan=tilt=0;
      return true;
    },
    step(dt,time,locked,reduced) {
      if(mode==='live') {
        stamp=Math.min(time,end);
        search();
      } else if(moving && !locked) {
        stamp=Math.min(stop,stamp+dt*rate());
        if(stamp>=stop)moving=false;
      }
      pan=reduced ? yaw : damp(pan,yaw,9,dt);
      tilt=reduced ? pitch : damp(tilt,pitch,9,dt);
      return stamp<end || mode!=='live';
    },
    pose(earth) {
      if(!interpolateObserved(series,stamp,relative,velocity))return null;
      const distance=relative.length();
      vertical.copy(relative).divideScalar(distance);
      const towardSun=mode==='sunrise';
      if(towardSun)tangent.copy(earth.lightOrigin).sub(earth.position);
      else tangent.copy(velocity);
      forward.copy(tangent).addScaledVector(vertical,-tangent.dot(vertical)).normalize();
      forward.applyAxisAngle(vertical,pan+(towardSun?.071:0));
      const angle=-Math.acos(R/distance)+(towardSun?.034:-.063)+tilt;
      sight.copy(forward).multiplyScalar(Math.cos(angle)).addScaledVector(vertical,Math.sin(angle));
      const scale=earth.entry.radius*earth.group.scale.x/R;
      pose.position.copy(earth.position).addScaledVector(relative,scale);
      pose.target.copy(pose.position).addScaledVector(sight,earth.entry.radius);
      pose.up.copy(vertical).applyAxisAngle(sight,towardSun?-.16:-.075);
      return pose;
    },
    read(earth) {
      interpolateObserved(series,stamp,relative,velocity);
      local.copy(relative).applyQuaternion(inverse.copy(earth.globe.quaternion).invert());
      earthFootprint(local);
      return {id:info.id,name:info.name,source:series.tle ? 'SGP4 推算' : 'NASA 星历',stamp,mode,rate:rate(),playing:moving,complete:stamp>=stop,
        sunrise:event,canWatch:mode==='live' && event!=null && end-event>=4 && event>stamp,
        latitude:MathUtils.radToDeg(Math.asin(clamp(local.y,-1,1))),
        longitude:MathUtils.radToDeg(Math.atan2(-local.z,local.x)),
        altitude:relative.length()-R,speed:velocity.length(),clearance:solarClearance(stamp,relative)};
    },
  };
  return pass;
}
