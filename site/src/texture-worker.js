// All inputs here are opaque WebP maps. The worker keeps the original
// texel grid and transfers ownership of the CPU buffer to the renderer.
self.onmessage=async({data:{name,blob,mono}})=>{
  let image;
  try {
    image=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    const {width,height}=image;
    const surface=new OffscreenCanvas(width,height);
    const context=surface.getContext('2d',{willReadFrequently:true,alpha:false});
    context.setTransform(1,0,0,-1,0,height);
    context.imageSmoothingEnabled=false;
    context.drawImage(image,0,0);
    image.close();
    const {data}=context.getImageData(0,0,width,height);
    surface.width=surface.height=1;
    let pixels=new Uint8Array(data.buffer);
    if(mono) {
      const red=new Uint8Array(width*height);
      for(let i=0;i<red.length;i++)red[i]=pixels[i*4];
      pixels=red;
    }
    self.postMessage({name,pixels,width,height},[pixels.buffer]);
  } catch {
    self.postMessage({name});
  } finally {
    image?.close();
  }
};
