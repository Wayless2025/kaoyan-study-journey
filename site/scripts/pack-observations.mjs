// Offline, no dependencies beyond the site build and ffmpeg for EXR decoding.
// See 素材与许可证.md for the input projections and attribution.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const [night,sky]=process.argv.slice(2);
if(!night || !sky)throw Error('Usage: node scripts/pack-observations.mjs night.png sky.f32');
const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'assets/worlds');
const width=8192, height=4096;
await sharp(join(output,'earth-high.webp')).resize(2048).webp({quality:89,effort:5})
  .toFile(join(output,'earth-medium.webp'));
const source=sharp(night);
const meta=await source.metadata();
if(meta.width!==width||meta.height!==height)throw Error('Expected 8192×4096 GIBS mosaic');
for(const w of [2048,4096,8192]) {
  await source.clone().resize(w).extractChannel(0).webp({quality:94,effort:5})
    .toFile(join(output,`cities-${w}.webp`));
}

// Coarse, geographic light integrals for selecting a camera site, never
// for painting the surface. Weighting with cos(latitude) compensates for area.
const mask=await source.clone().resize(2048).extractChannel(0).raw().toBuffer();
const cells=new Map();
for(let i=0;i<mask.length;i++) {
  if(mask[i]<62)continue;
  const lon=Math.floor((i%2048)*90/2048)*4-178;
  const lat=88-Math.floor(i/(2048*1024)*45)*4;
  const key=lat+','+lon;
  const energy=(mask[i]-62)**1.4*Math.cos(lat*Math.PI/180);
  cells.set(key,(cells.get(key)??0)+energy);
}
const sites=[...cells.entries()].sort((a,b)=>b[1]-a[1]).slice(0,320)
  .map(([key,value])=>[...key.split(',').map(Number),Math.round(Math.sqrt(value))]);
await writeFile(join(root,'src/space/light-sites.json'),JSON.stringify(sites)+'\n');

const data=await readFile(sky);
const plane=width*height;
if(data.length!==plane*12)throw Error('Expected 8K planar GBR float32');
const pixels=new Float32Array(data.buffer,data.byteOffset,plane*3);
const rgb=Buffer.alloc(plane*3);
// Compress linear radiance. Bright catalogue stars are resolved by WebGL.
for(let i=0;i<plane;i++) {
  const r=pixels[plane*2+i],g=pixels[i],b=pixels[plane+i];
  const luminance=.2126*r+.7152*g+.0722*b;
  const gain=1390/(1+9*luminance);
  rgb[3*i]=Math.min(150,(r*.46+luminance*.54)*gain*.75);
  rgb[3*i+1]=Math.min(161,(g*.46+luminance*.54)*gain*.90);
  rgb[3*i+2]=Math.min(187,(b*.46+luminance*.54)*gain*1.14);
}
for(const w of [2048,4096,8192]){
  await sharp(rgb,{raw:{width,height,channels:3}}).flop().resize(w).webp({quality:w===8192?84:87,effort:5})
    .toFile(join(output,`field-${w}.webp`));
}
