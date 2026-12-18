import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const worldUp = new THREE.Vector3(0,1,0);

export function pose(x, y, z, tx, ty, tz, offsetX=0, offsetY=0, up=worldUp) {
  return { position:new THREE.Vector3(x,y,z), target:new THREE.Vector3(tx,ty,tz), offsetX, offsetY, up };
}

const smoother=t=>t*t*t*(t*(t*6-15)+10);

// Express a direction in the moving camera's planet-centred frame.
// Only the schematic atlas handoff uses this. Keeping the phase angle
// continuous prevents opposite directions from producing a false eclipse.
function atlasPhase(anchor,initial) {
  const {body,atlasSun,finish}=anchor;
  const start=body.emitter.clone().sub(body.position).normalize().applyQuaternion(initial.clone().invert());
  const angle=Math.acos(clamp(start.z,-1,1));
  const bearing=Math.atan2(start.y,start.x);
  const light=new THREE.Vector3();
  let last=bearing;
  return (orientation,endInverse,t)=>{
    if(t>=1)return;
    if(finish)light.copy(atlasSun.placement).sub(finish);
    else light.copy(body.lightOrigin).sub(body.position);
    light.normalize().applyQuaternion(endInverse);
    const phase=lerp(angle,Math.acos(clamp(light.z,-1,1)),t);
    const turn=Math.atan2(light.y,light.x)-last;
    last+=Math.atan2(Math.sin(turn),Math.cos(turn));
    const azimuth=lerp(bearing,last,t);
    light.set(Math.sin(phase)*Math.cos(azimuth),Math.sin(phase)*Math.sin(azimuth),Math.cos(phase))
      .applyQuaternion(orientation);
    body.emitter.copy(body.position).addScaledVector(light,24);
    // If the atlas photosphere is still visible, it follows the same ray.
    const sun=atlasSun.position;
    const range=sun.distanceTo(body.position);
    sun.copy(body.position).addScaledVector(light,range);
  };
}

// Interpolate in two frames. One orbits the moving planet. The other
// describes the angle between that planet and the camera's optical axis.
// This also works for a horizon shot with the centre well outside the frame.
function orbitPath(camera,anchor,up) {
  const basis=new THREE.Matrix4();
  const rotation=(eye,point,up,q)=>q.setFromRotationMatrix(basis.lookAt(eye,point,up));
  const origin=anchor.body.position;
  const startRange=camera.position.distanceTo(origin);
  const initial=rotation(camera.position,origin,up,new THREE.Quaternion());
  const framing=initial.clone().invert().multiply(camera.quaternion);
  const phase=anchor.atlasSun && atlasPhase(anchor,initial);
  const inverse=new THREE.Quaternion(),pivot=new THREE.Quaternion(),end=new THREE.Quaternion(),relative=new THREE.Quaternion();
  const offset=new THREE.Vector3();
  return (state,next,t)=>{
    const center=anchor.finish ?? origin;
    const endRange=next.position.distanceTo(center);
    rotation(next.position,center,next.up,end);
    rotation(next.position,next.target,next.up,relative).premultiply(inverse.copy(end).invert());
    pivot.slerpQuaternions(initial,end,t);
    phase?.(pivot,inverse,t);
    const range=Math.exp(lerp(Math.log(startRange),Math.log(endRange),t));
    offset.set(0,0,range).applyQuaternion(pivot);
    state.position.copy(origin).add(offset);
    pivot.multiply(end.slerpQuaternions(framing,relative,t));
    state.target.set(0,0,-range).applyQuaternion(pivot).add(state.position);
    state.up.copy(worldUp).applyQuaternion(pivot);
    if(t===1) {
      state.position.copy(next.position);
      state.target.copy(next.target);
      state.up.copy(next.up);
    }
  };
}

// Switching charts can reverse the line of sight and change the scale
// by orders of magnitude. Turn around the interpolated aim point, using
// a logarithmic range, so the camera never takes a chord through the Sun.
function chartPath(state) {
  const aim=state.target.clone();
  const initial=new THREE.Spherical().setFromVector3(state.position.clone().sub(aim));
  const end=new THREE.Spherical(), delta=new THREE.Vector3();
  const up=state.up.clone();
  let azimuth=initial.theta;
  return (view,next,t)=>{
    end.setFromVector3(delta.copy(next.position).sub(next.target));
    const angle=end.theta-azimuth;
    azimuth+=Math.atan2(Math.sin(angle),Math.cos(angle));
    const radius=Math.exp(lerp(Math.log(initial.radius),Math.log(end.radius),t));
    view.target.lerpVectors(aim,next.target,t);
    view.position.setFromSphericalCoords(radius,lerp(initial.phi,end.phi,t),lerp(initial.theta,azimuth,t))
      .add(view.target);
    view.up.lerpVectors(up,next.up,t).normalize();
  };
}

export class Flight {
  constructor(camera, initial) {
    this.camera = camera;
    this.position = initial.position.clone();
    this.target = initial.target.clone();
    this.up = initial.up.clone();
    this.offsetX = initial.offsetX;
    this.offsetY = initial.offsetY;
    this.velocity = new THREE.Vector3();
    this.orientation = new THREE.Quaternion();
    this.look = new THREE.Matrix4();
    this.previous = new THREE.Vector3();
    this.pending = null;
    this.apply(0);
  }

  get flying() { return Boolean(this.pending); }

  progressAfter(dt) {
    const flight=this.pending;
    return flight ? smoother(clamp((flight.elapsed+dt)/flight.duration,0,1)) : 1;
  }

  start(destination, onArrival, immediate=false, clearance,anchor) {
    const span = this.position.distanceTo(destination().position);
    const duration = immediate ? 0 : anchor ? anchor.duration : clamp(1.02+Math.sqrt(span)*.145,1.08,3.35);
    this.pending = {
      destination, onArrival, duration, elapsed:0, orbit:anchor && orbitPath(this.camera,anchor,this.up),
      start:this.position.clone(), target:this.target.clone(), up:this.up.clone(), velocity:this.velocity.clone().clampLength(0,40),
      offsetX:this.offsetX, offsetY:this.offsetY, lift:anchor ? 0 : clearance?.(this.position,destination().position) ?? Math.min(5.4,span*.07),
    };
    if (immediate) this.skip();
  }

  switchChart(destination,onArrival) {
    this.pending={
      destination,onArrival,elapsed:0,duration:1.88,chart:true,
      orbit:chartPath(this),offsetX:this.offsetX,offsetY:this.offsetY,
    };
  }

  skip() {
    if (!this.pending) return;
    const { destination, onArrival } = this.pending;
    const final = destination();
    this.position.copy(final.position);
    this.target.copy(final.target);
    this.up.copy(final.up);
    this.offsetX = final.offsetX;
    this.offsetY = final.offsetY;
    this.velocity.set(0,0,0);
    this.pending = null;
    this.apply(0);
    onArrival();
  }

  update(dt, destination, moving=true, avoid) {
    this.previous.copy(this.position);
    const locked=Boolean(this.pending?.orbit);
    if (this.pending) {
      const flight = this.pending;
      flight.elapsed += dt;
      const t = clamp(flight.elapsed/flight.duration,0,1);
      const next = flight.destination();
      const ease=smoother(t);
      if(flight.orbit)flight.orbit(this,next,ease);
      else {
        const lookTime = clamp(t*1.24,0,1);
        const lookEase=lookTime*lookTime*(3-2*lookTime);
        this.position.copy(flight.start).lerp(next.position,ease)
          .addScaledVector(flight.velocity,flight.duration*t*(1-t)*(1-t));
        this.position.y += flight.lift * 16*ease*ease*(1-ease)*(1-ease);
        avoid?.(this.position);
        this.target.copy(flight.target).lerp(next.target,lookEase);
        this.up.copy(flight.up).lerp(next.up,lookEase).normalize();
      }
      this.offsetX = lerp(flight.offsetX,next.offsetX,ease);
      this.offsetY = lerp(flight.offsetY,next.offsetY,ease);
      if(t===1) {
        this.pending = null;
        flight.onArrival();
      }
    } else {
      const factor = !moving ? 1 : 1-Math.exp(-dt*9.3);
      this.position.lerp(destination.position,factor);
      this.target.lerp(destination.target,factor);
      this.up.lerp(destination.up,factor).normalize();
      this.offsetX = lerp(this.offsetX,destination.offsetX,factor);
      this.offsetY = lerp(this.offsetY,destination.offsetY,factor);
    }
    if (dt>0) this.velocity.copy(this.position).sub(this.previous).multiplyScalar(1/dt);
    this.apply(moving && !locked ? dt : 0);
  }

  apply(dt) {
    this.camera.position.copy(this.position);
    this.look.lookAt(this.position,this.target,this.up);
    this.orientation.setFromRotationMatrix(this.look);
    if (!dt) this.camera.quaternion.copy(this.orientation);
    else this.camera.quaternion.slerp(this.orientation,1-Math.exp(-dt*25));
    this.camera.updateMatrixWorld();
  }
}
