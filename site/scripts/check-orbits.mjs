import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildData } from './data.mjs';
import { orbitFor, subjectOrbits, workDate, workTarget } from '../src/records.js';

const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const original=await buildData(root);
const originalOrbits=new Map();
const toOrbit=(record)=>orbitFor(record,record.subject==='408' ? 4.8 : 3,record.subject==='408');
for (const record of original.practices) {
  if (!subjectOrbits.has(record.subject)) continue;
  originalOrbits.set(workTarget(record.id),toOrbit(record));
}
assert.equal(originalOrbits.size,original.practices.filter((record)=>subjectOrbits.has(record.subject)).length);

const temporaryRoot=resolve(tmpdir());
const fixture=await mkdtemp(join(temporaryRoot,'odyssey-orbit-'));
try {
  const manifest=JSON.parse(await readFile(join(root,'archive-manifest.json'),'utf8'));
  const prototype=manifest.find((record)=>record.subject==='408' && record.kind==='模拟题');
  const addition={...prototype,id:'9900000000000000999',title:'【仅测试】新增考试',
    short:'【仅测试】新增考试',exam_date:'2026-12-05',images:[]};
  const edited={...prototype,short:'【仅测试】成绩修正'};
  const fixtures=[...manifest,addition,edited,addition];
  await mkdir(join(fixture,'site'));
  await mkdir(join(fixture,'背诵打卡'));
  await Promise.all(['README.md','每日记录.md','背诵打卡/README.md','site/mission.json'].map((file)=>cp(join(root,file),join(fixture,file))));
  // Existing media references stay in the real archive. The temporary manifest
  // intentionally has neither the media nor any remote output.
  await writeFile(join(fixture,'archive-manifest.json'),JSON.stringify(fixtures.map((record)=>({...record,images:[]}))));
  const rebuilt=await buildData(fixture);
  assert.equal(rebuilt.practices.length,original.practices.length+1);
  const imported=rebuilt.practices.find((record)=>record.id===addition.id);
  assert.equal(workDate(imported),'2026-12-05');
  assert.equal(imported.date,prototype.published_at.slice(0,10));
  assert.equal(rebuilt.practices.find((record)=>record.id===prototype.id).title,edited.short);
  assert.equal(subjectOrbits.get(imported.subject),'computing');
  for(const record of rebuilt.practices) {
    if (!subjectOrbits.has(record.subject) || record.id===addition.id) continue;
    assert.deepEqual(toOrbit(record),originalOrbits.get(workTarget(record.id)));
  }
  console.log(`核验 ${originalOrbits.size} 颗原有天体的稳定参数，新增一颗，重复导入及标题修正未生成副本`);
} finally {
  if (dirname(fixture)!==temporaryRoot || !basename(fixture).startsWith('odyssey-orbit-')) throw new Error('测试目录错误');
  await rm(fixture,{recursive:true,force:true});
}
