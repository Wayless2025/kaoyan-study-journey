import { cp, rm, mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildData } from './data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const repository = resolve(root, '..');
const output = resolve(root, 'dist');
if (dirname(output) !== resolve(root) || basename(output) !== 'dist') throw new Error('构建目录错误');
const data = await buildData(repository);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
// Serve a bounded amount of original media from Pages, where it is only fetched
// when a reader opens an album. Beyond the budget, retain the raw GitHub URL.
let mediaBytes=0;
const mediaBudget=300*1024*1024;
const copies=new Map();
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
  image.src=copies.get(file);
}
const decoderPath=join(output,'assets','observation','draco');
await mkdir(decoderPath,{recursive:true});
for(const file of ['draco_decoder.js','draco_decoder.wasm','draco_wasm_wrapper.js']) {
  await copyFile(join(root,'node_modules','three','examples','jsm','libs','draco','gltf',file),join(decoderPath,file));
}
await Promise.all([
  cp(join(root, 'style.css'), join(output, 'style.css')),
  cp(join(root, 'assets'), join(output, 'assets'), { recursive: true }),
  cp(join(root, 'node_modules', 'three', 'LICENSE'), join(output, 'THREE-LICENSE.txt')),
  cp(join(root, '素材与许可证.md'), join(output, '素材与许可证.md')),
  writeFile(join(output, 'archive.json'), JSON.stringify(data)),
  writeFile(join(output, '.nojekyll'), ''),
]);
const {metafile}=await build({
  absWorkingDir: root,
  entryPoints: ['src/app.js'],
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
