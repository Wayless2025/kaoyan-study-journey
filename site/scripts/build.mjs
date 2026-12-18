import { cp, rm, mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';
import { buildData } from './data.mjs';
import { loadForecast } from './forecast.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const repository = resolve(root, '..');
const output = resolve(root, 'dist');
if (dirname(output) !== resolve(root) || basename(output) !== 'dist') throw new Error('构建目录错误');
const [data, forecast] = await Promise.all([buildData(repository), loadForecast()]);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
// Serve a bounded amount of original media from Pages, where it is only fetched
// when a reader opens an album. Beyond the budget, retain the raw GitHub URL.
let mediaBytes=0;
const mediaBudget=300*1024*1024;
const copies=new Map();
const covers=join(output,'covers');
await mkdir(covers,{recursive:true});
const coverQueue=[];
for(const record of data.practices) {
  if(!record.images.some((image)=>image.available))continue;
  const coverKey=/^[\w-]+$/.test(record.id) ? record.id : '@'+Buffer.from(record.id).toString('base64url');
  const filename=coverKey+'.webp';
  const sources=record.images.filter((image)=>image.available).map(({file})=>join(repository,file));
  coverQueue.push({record,filename,sources});
}
async function buildCovers() {
  for(let entry; (entry=coverQueue.pop()); ) {
    for(const source of entry.sources) {
      try {
        await sharp(source).autoOrient().resize(176,192,{fit:'cover',position:'attention'})
          .webp({quality:78}).toFile(join(covers,entry.filename));
        entry.record.cover='./covers/'+entry.filename;
        break;
      } catch(error) {
        console.warn('无法生成作品封面',entry.record.id,error.message);
      }
    }
  }
}
const coverTasks=Array.from({length:4},buildCovers);
for (const record of data.practices) for (const image of record.images) {
  const {file,bytes}=image;
  delete image.file;
  delete image.bytes;
  if(!image.available) continue;
  if(!copies.has(file)) {
    const source=join(repository,file);
    if(mediaBytes+bytes>mediaBudget) continue;
    const target=join(output,'media',file);
    await mkdir(dirname(target),{recursive:true});
    await copyFile(source,target);
    mediaBytes+=bytes;
    copies.set(file,'./media/'+file.split('/').map(encodeURIComponent).join('/'));
  }
  image.src=copies.get(file) ?? image.src;
}
await Promise.all(coverTasks);
const decoderPath=join(output,'assets','observation','draco');
await mkdir(decoderPath,{recursive:true});
for(const file of ['draco_decoder.js','draco_decoder.wasm','draco_wasm_wrapper.js']) {
  await copyFile(join(root,'node_modules','three','examples','jsm','libs','draco','gltf',file),join(decoderPath,file));
}
await Promise.all([
  cp(join(root, 'style.css'), join(output, 'style.css')),
  cp(join(root, 'forecast.html'), join(output, 'forecast.html')),
  cp(join(root, 'forecast.css'), join(output, 'forecast.css')),
  cp(join(root, 'assets'), join(output, 'assets'), { recursive: true }),
  cp(join(root, 'node_modules', 'three', 'LICENSE'), join(output, 'THREE-LICENSE.txt')),
  cp(join(root, '素材与许可证.md'), join(output, '素材与许可证.md')),
  writeFile(join(output, 'archive.json'), JSON.stringify(data)),
  writeFile(join(output, 'forecast.json'), JSON.stringify(forecast)),
  writeFile(join(output, '.nojekyll'), ''),
]);
const {metafile}=await build({
  absWorkingDir: root,
  entryPoints: ['src/app.js', 'src/forecast.js', 'src/texture-worker.js', 'src/gpu-start.js'],
  outdir: output,
  bundle: true,
  splitting: true,
  minify: true,
  format: 'esm',
  target: ['chrome107', 'safari16', 'firefox104'],
  chunkNames: 'chunks/[name]-[hash]',
  legalComments: 'none',
  metafile: true,
});
const engineEntry=Object.entries(metafile.outputs).find(([,chunk])=>chunk.entryPoint==='src/space/scene.js');
if(!engineEntry) throw new Error('三维场景构建分块缺失');
const enginePath=relative(output,resolve(root,engineEntry[0])).split(sep).join('/');
const html=await readFile(join(root,'index.html'),'utf8');
await writeFile(join(output,'index.html'),html.replace('<!-- space-module -->',`<link rel="modulepreload" href="./${enginePath}">`));
console.log(`ODYSSEY · ${data.practices.length} 篇作品 / ${data.images} 张图 / ${data.trail.length} 个打卡日 / ${data.logs.length} 篇日记 / 同源图片 ${copies.size} 张`);
