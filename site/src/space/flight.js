import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const worldUp = new THREE.Vector3(0,1,0);

export function pose(x, y, z, tx, ty, tz, offsetX=0, offsetY=0, up=worldUp) {
  return { position:new THREE.Vector3(x,y,z), target:new THREE.Vector3(tx,ty,tz), offsetX, offsetY, up };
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

  start(destination, onArrival, immediate=false, clearance) {
    const span = this.position.distanceTo(destination().position);
    const duration = immediate ? 0 : clamp(1.02+Math.sqrt(span)*.145,1.08,3.35);
    this.pending = {
      destination, onArrival, duration, elapsed:0,
      start:this.position.clone(), target:this.target.clone(), up:this.up.clone(), velocity:this.velocity.clone().clampLength(0,40),
      offsetX:this.offsetX, offsetY:this.offsetY, lift:clearance?.(this.position,destination().position) ?? Math.min(5.4,span*.07),
    };
    if (immediate) this.skip();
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
    if (this.pending) {
      const flight = this.pending;
      flight.elapsed += dt;
      const t = clamp(flight.elapsed/flight.duration,0,1);
      const next = flight.destination();
      const ease = t*t*t*(t*(t*6-15)+10);
      const lookTime = clamp(t*1.24,0,1);
      const lookEase=lookTime*lookTime*(3-2*lookTime);
      this.position.copy(flight.start).lerp(next.position,ease)
        .addScaledVector(flight.velocity,flight.duration * t * (1-t)*(1-t));
      this.position.y += flight.lift * 16*ease*ease*(1-ease)*(1-ease);
      avoid?.(this.position);
      this.target.copy(flight.target).lerp(next.target,lookEase);
      this.up.copy(flight.up).lerp(next.up,lookEase).normalize();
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
    this.apply(moving ? dt : 0);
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
