import * as THREE from 'three';

// Keep the current map bound while the next one is staged. A decoded 8K
// color map weighs 128 MiB. Split CPU → GPU copies without resampling it.
export function createUploader(renderer,signal) {
  const region=new THREE.Box2(),offset=new THREE.Vector2();
  let queue=Promise.resolve();
  function nextFrame() {
    return new Promise(resolve=>{
      const id=requestAnimationFrame(done);
      const aborted=()=>{cancelAnimationFrame(id);done();};
      function done() {signal.removeEventListener('abort',aborted);resolve();}
      signal.addEventListener('abort',aborted,{once:true});
    });
  }
  async function stage(texture) {
    const {width,height,data}=texture.image;
    const block=Math.max(1,Math.floor(4*1024*1024/(data.byteLength/height)));
    const source=new THREE.DataTexture(data,width,height,texture.format,texture.type);
    try {
      signal.throwIfAborted();
      // Reserve the complete mip chain. The temporary source is CPU-only.
      texture.source.dataReady=false;
      renderer.initTexture(texture);
      texture.source.dataReady=true;
      for(let y=0;y<height;y+=block) {
        await nextFrame();
        signal.throwIfAborted();
        const end=Math.min(height,y+block);
        region.min.set(0,y);
        region.max.set(width,end);
        texture.generateMipmaps=end===height;
        renderer.copyTextureToTexture(source,texture,region,offset.set(0,y));
      }
    } catch(error) {
      texture.source.dataReady=true;
      texture.generateMipmaps=true;
      if(signal.aborted){texture.dispose();throw error;}
      // Retain the usual full upload when region copies are unavailable.
      texture.needsUpdate=true;
    } finally {
      source.dispose();
    }
    return texture;
  }
  return texture=>{
    if(!texture.isDataTexture || texture.image.data.byteLength<32*1024*1024)return texture;
    const task=queue.then(()=>stage(texture));
    queue=task.catch(()=>{});
    return task;
  };
}
