import * as THREE from 'three';

export function releaseModel(model) {
  const shapes=new Set(),materials=new Set(),textures=new Set();
  model.traverse((object)=>{
    if(object.geometry)shapes.add(object.geometry);
    for(const material of [].concat(object.material ?? [])) {
      materials.add(material);
      for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
    }
  });
  for(const shape of shapes)shape.dispose();
  for(const material of materials)material.dispose();
  for(const texture of textures)texture.dispose();
}

export function createModelLoader(prepare) {
  let decoder,ready,disposed=false;
  return {
    async load(name) {
      ready ??= Promise.all([import('three/addons/loaders/GLTFLoader.js'),import('three/addons/loaders/DRACOLoader.js')])
        .then(([{GLTFLoader},{DRACOLoader}])=>{
          if(disposed)throw Error('Renderer disposed');
          decoder=new DRACOLoader().setDecoderPath('./assets/observation/draco/').setWorkerLimit(2);
          return new GLTFLoader().setDRACOLoader(decoder);
        });
      const loader=await ready;
      if(disposed)throw Error('Renderer disposed');
      const {scene}=await loader.loadAsync(`./assets/observation/${name}.glb`);
      const bounds=new THREE.Box3().setFromObject(scene);
      const span=bounds.getSize(new THREE.Vector3()).length();
      if(disposed || !(span>0)) {
        releaseModel(scene);
        throw Error('Model unavailable');
      }
      const centered=new THREE.Group();
      scene.position.sub(bounds.getCenter(new THREE.Vector3()));
      centered.add(scene);
      centered.scale.setScalar(2/span);
      await prepare(centered);
      return centered;
    },
    dispose(){disposed=true;decoder?.dispose();},
  };
}
