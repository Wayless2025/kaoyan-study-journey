// A slot owns an exclusive family of interchangeable maps. Keep the previous
// image on screen until its replacement is ready, even on a failed request.
export function textureSlot(cache, color, bind) {
  const pending=new Map();
  let wanted, current;
  return function select(name, detail) {
    wanted=name;
    if(name===current)return Promise.resolve();
    if(pending.has(name))return pending.get(name);
    const srgb=typeof color==='function' ? color(name) : color;
    const work=cache.get(name,srgb).then(texture=>{
      if(name!==wanted && current) {
        cache.release(name);
        return;
      }
      bind(texture,detail);
      if(current)cache.release(current);
      current=name;
    }).finally(()=>pending.delete(name));
    pending.set(name,work);
    return work;
  };
}
