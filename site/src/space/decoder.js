import * as THREE from 'three';

// Limit peak CPU memory by decoding one large map at a time. Small UI and
// preview assets do not wait for this queue.
export function textureDecoder() {
  let worker, timeout, busy=false, unavailable=false;
  const queue=[];
  function shutdown() {
    clearTimeout(timeout);
    worker?.terminate();
    worker=null;
    busy=false;
    unavailable=true;
    for(const item of queue.splice(0))item.resolve(null);
  }
  function next() {
    if(!queue.length || busy)return;
    const {name,blob,mono}=queue[0];
    busy=true;
    timeout=setTimeout(shutdown,15000);
    try {worker.postMessage({name,blob,mono});}
    catch {shutdown();}
  }
  function receive({data}) {
    clearTimeout(timeout);
    if(!queue.length)return;
    const item=queue.shift();
    const {width,height,pixels}=data;
    if(!pixels)item.resolve(null);
    else {
      const texture=new THREE.DataTexture(pixels,width,height,item.mono ? THREE.RedFormat : THREE.RGBAFormat);
      texture.magFilter=THREE.LinearFilter;
      texture.minFilter=THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps=true;
      texture.needsUpdate=true;
      item.resolve(texture);
    }
    busy=false;
    if(queue.length)next();
    else {
      worker.terminate();
      worker=null;
    }
  }
  return {
    decode(name,blob) {
      if(unavailable || typeof Worker==='undefined' || typeof OffscreenCanvas==='undefined')return null;
      if(!worker) {
        try {
          worker=new Worker('./texture-worker.js');
          worker.onmessage=receive;
          worker.onerror=worker.onmessageerror=shutdown;
        } catch {shutdown();return null;}
      }
      return new Promise(resolve=>{
        const mono=name.startsWith('cities-') || name.startsWith('earth-cloud-');
        queue.push({name,blob,mono,resolve});
        next();
      });
    },
    dispose:shutdown,
  };
}
