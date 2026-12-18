import * as THREE from 'three';

// These are exhibit views in the caption margins. They never modify the
// position, lighting, or measured time of the bodies in the main scene.
export function craftPortraits(root,observed,schedule) {
  const scene=new THREE.Scene();
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
  camera.position.z=4;
  const sun=new THREE.DirectionalLight(0xfff0dc,4.8);
  const rim=new THREE.DirectionalLight(0xa5c8ff,4);
  sun.position.set(-2,4,3);
  rim.position.set(3,-1,-2);
  scene.add(sun,rim,new THREE.HemisphereLight(0xe3eeff,0x7ca5d9,1.1));
  const slots=Array.from(root.querySelectorAll('[data-model]'),node=>({
    node,id:node.dataset.model,holder:new THREE.Group(),materials:new Map(),
  }));
  for(const slot of slots)scene.add(slot.holder);
  function release(slot) {
    for(const material of slot.materials.values())material.dispose();
    slot.materials.clear();
    slot.holder.clear();
  }
  function prepare(slot,renderer) {
    const entry=observed.entries.get(slot.id);
    observed.prepare(slot.id);
    const source=entry.model ?? entry.mesh;
    if(slot.current===source)return;
    slot.current=source;
    const materials=new Map();
    const copy=source.clone();
    copy.visible=true;
    const colors=new Map(entry.palette);
    function independent(material) {
      if(!materials.has(material)) {
        const clone=material.clone();
        if(colors.has(material))clone.color.copy(colors.get(material));
        // In the catalogue the spacecraft is lit by the studio key and rim.
        if(clone.metalness!=null)clone.metalness=Math.min(.45,clone.metalness);
        materials.set(material,clone);
      }
      return materials.get(material);
    }
    copy.traverse(child=>{
      if(child.material)child.material=Array.isArray(child.material) ? child.material.map(independent) : independent(child.material);
    });
    // Keep the last portrait until the model has linked under studio lighting.
    renderer.compileAsync(copy,camera,scene).catch(()=>{}).then(()=>{
      if(slot.current!==source){
        for(const material of materials.values())material.dispose();
        return;
      }
      release(slot);
      slot.materials=materials;
      slot.holder.add(copy);
      schedule();
    });
  }

  let dirty=true, active=false;
  function measure(){dirty=true;schedule();}
  const observer=new ResizeObserver(measure);
  observer.observe(root);
  for(const {node} of slots)observer.observe(node);
  const savedViewport=new THREE.Vector4();
  function draw(renderer,height,seconds) {
    if(dirty) {
      for(const slot of slots)slot.rect=slot.node.getBoundingClientRect();
      active=slots.some(slot=>slot.rect.width && slot.rect.height);
      dirty=false;
    }
    if(!active)return;
    renderer.getViewport(savedViewport);
    const clear=renderer.autoClear;
    renderer.autoClear=false;
    renderer.clearDepth();
    try {
      for(const slot of slots) {
        const {left,bottom,width,height:h}=slot.rect;
        if(!width || !h)continue;
        prepare(slot,renderer);
        for(const item of slots)item.holder.visible=item===slot;
        const angle=Math.sin(seconds*.22)*.42;
        if(slot.id==='iss')slot.holder.rotation.set(.25,1.18+angle*.62,.4,'ZXY');
        else slot.holder.rotation.set(.46+angle,-.56,-.43,'ZXY');
        camera.top=.87*h/width;
        camera.bottom=-camera.top;
        camera.right=.87;
        camera.left=-.87;
        camera.updateProjectionMatrix();
        renderer.setViewport(left,height-bottom,width,h);
        renderer.render(scene,camera);
      }
    } finally {
      renderer.setViewport(savedViewport);
      renderer.autoClear=clear;
    }
  }
  return {draw,measure,dispose() {
    observer.disconnect();
    for(const slot of slots){slot.current=null;release(slot);}
  }};
}
