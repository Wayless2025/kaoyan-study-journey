import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildData } from './data.mjs';
import { orbitFor, subjectOrbits, workDate, workTarget } from '../src/records.js';
import { astronomicalUnitKm, eccentricAnomaly, eclipseLight, moonPosition, orbitDay, sampledOrbit } from '../src/space/ephemeris.js';

const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const original=await buildData(root);
const vectors=JSON.parse(await readFile(join(root,'site','src','space','ephemeris-vectors.json'),'utf8'));
const date=orbitDay('2026-12-19');
const mercury=sampledOrbit(vectors,'math',date);
// Independent Horizons request at 2026-12-19 12:00 UTC+8, planet center and AU.
const [x,y,z]=[-.2095860003097061,-.4125634739745198,-.01449404373181718];
assert.ok(Math.hypot(mercury.x-x,-mercury.z-y,mercury.y-z)*astronomicalUnitKm<.15);
assert.equal(sampledOrbit(vectors,'math',vectors.start-4),null);
for (const eccentricity of [.015,.082,.2056]) {
  const mean=.96;
  const E=eccentricAnomaly(mean,eccentricity);
  assert.ok(Math.abs(E-eccentricity*Math.sin(E)-mean)<1e-11);
}
assert.equal(eclipseLight(0,.3,.005),0);
assert.equal(eclipseLight(.9,.3,.005),1);
assert.ok(Math.abs(eclipseLight(.3,.3,.005)-.5)<1e-11);
const adjusted=original.practices.filter(({scoreExpression})=>scoreExpression==='145-5');
assert.ok(adjusted.length>0 && adjusted.every(({score,max})=>score===140 && max===145));
const sprint=original.practices.find(({title})=>title==='开始冲刺');
assert.equal(sprint?.kind,'学习记录');
assert.equal(sprint?.score,null);
const originalOrbits=new Map();
const toOrbit=(record)=>orbitFor(record,record.subject==='408' ? 4.8 : 3,record.subject==='408');
for (const record of original.practices) {
  if (!subjectOrbits.has(record.subject)) continue;
  const orbit=toOrbit(record);
  const start=moonPosition(orbit,0,{});
  const end=moonPosition(orbit,orbit.periodDays,{});
  assert.ok(Math.hypot(start.x-end.x,start.y-end.y,start.z-end.z)<1e-9);
  if(record.subject==='408') assert.ok(orbit.radius*(1-orbit.eccentricity)>4.8*2.34);
  originalOrbits.set(workTarget(record.id),orbit);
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
