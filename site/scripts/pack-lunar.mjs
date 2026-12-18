// Rebuild from NASA SVS CGI Moon Kit v2. Input directory is not deployed.
// node scripts/pack-lunar.mjs <directory containing the two source TIFFs>
import sharp from 'sharp';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source=process.argv[2];
const destination=fileURLToPath(new URL('../assets/worlds/',import.meta.url));
const relief=sharp(join(source,'ldem_16.tif'));
const {width,height,depth}=await relief.metadata();
if(width!==5760 || height!==2880 || depth!=='float')throw Error('Expected LOLA LDEM 16, km');
const buffer=await relief.extractChannel(0).raw({depth:'float'}).toBuffer();
const heights=new Float32Array(buffer.buffer,buffer.byteOffset,width*height);
const output=Buffer.alloc(width*height*3);
const spacing=1737.4*Math.PI/height;
let low=0,high=0;
for(let y=0;y<height;y++) {
  const north=Math.max(0,y-1)*width,south=Math.min(height-1,y+1)*width;
  const eastPitch=spacing*Math.sin(Math.PI*(y+.5)/height);
  for(let x=0;x<width;x++) {
    const i=y*width+x;
    const elevation=heights[i];
    const east=heights[y*width+(x+1)%width]-heights[y*width+(x+width-1)%width];
    const down=heights[south+x]-heights[north+x];
    const u=-east/(2*eastPitch),v=down/(spacing*(south-north)/width);
    const scale=127/Math.hypot(1,u,v);
    output[i*3]=Math.round(128+u*scale);
    output[i*3+1]=Math.round(128+v*scale);
    output[i*3+2]=Math.round(128+elevation*11);
    low=Math.min(low,elevation);
    high=Math.max(high,elevation);
  }
}
if(!(low < -8 && low > -11.6 && high > 8 && high < 11.5))throw Error('Unexpected heights '+low+' '+high);
console.log({low,high});
console.log(await sharp(output,{raw:{width,height,channels:3}}).webp({lossless:true,effort:5})
  .toFile(join(destination,'moon-terrain.webp')));
console.log(await sharp(join(source,'lroc_color_16bit_srgb_8k.tif')).toColourspace('srgb')
  .webp({quality:96,smartSubsample:true,effort:5}).toFile(join(destination,'moon-albedo.webp')));
