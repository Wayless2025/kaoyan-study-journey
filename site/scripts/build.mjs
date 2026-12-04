import { cp, rm, mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildData } from './data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(root, 'dist');
if (dirname(output) !== resolve(root) || basename(output) !== 'dist') throw new Error('构建目录错误');
const data = await buildData(resolve(root, '..'));
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await Promise.all([
  cp(join(root, 'index.html'), join(output, 'index.html')),
  cp(join(root, 'style.css'), join(output, 'style.css')),
  cp(join(root, 'assets'), join(output, 'assets'), { recursive: true }),
  cp(join(root, 'node_modules', 'three', 'LICENSE'), join(output, 'THREE-LICENSE.txt')),
  cp(join(root, '素材与许可证.md'), join(output, '素材与许可证.md')),
  writeFile(join(output, 'archive.json'), JSON.stringify(data)),
  writeFile(join(output, '.nojekyll'), ''),
]);
await build({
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
});
console.log(`ODYSSEY · ${data.practices.length} 篇作品 / ${data.images} 张图 / ${data.trail.length} 个打卡日 / ${data.logs.length} 篇日记`);
