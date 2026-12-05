import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildData } from './data.mjs';
import { matches, orbitFor, recordCounts, subjectOrbits, workDate, workTarget } from '../src/records.js';
import { astronomicalUnitKm, eccentricAnomaly, eclipseLight, moonPosition, orbitDay, physicalBodies, sampledOrbit, satellitePrecession, saturnRingBounds } from '../src/space/ephemeris.js';

const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const original=await buildData(root);
const undated={subject:'历程',score:null};
const released={subject:'408',score:0,date:'2026-11-04'};
const completed={subject:'数学',examDate:'2026-11-05',date:'2026-12-05',score:141};
assert.deepEqual(recordCounts([undated,released,completed]),{total:3,mapped:2});
assert.deepEqual(recordCounts([undated,released,completed],'2026-11-04'),{total:1,mapped:1});
assert.ok(matches(released,{scoreStatus:'scored',minimum:'0',to:'2026-11-04'}));
assert.ok(matches(completed,{from:'2026-11-05',to:'2026-11-05'}));
assert.ok(matches(undated,{scoreStatus:'unscored'}));
assert.ok(!matches(undated,{to:'2026-11-04'}));
const vectors=JSON.parse(await readFile(join(root,'site','src','space','ephemeris-vectors.json'),'utf8'));
const date=orbitDay('2026-12-19');
// Independent Horizons request at 2026-12-19 12:00 UTC+8, planet center and AU.
const reference={
  math:[-.2095860003097061,-.4125634739745198,-.01449404373181718],
  english:[.05361119325028531,.9824817592470635,-.00006411071918078745],
  politics:[-.8852305327889376,1.377458359321953,.05057189035274676],
  computing:[9.141676969270506,2.197280485736353,-.4021622195931634],
};
for (const [id,[x,y,z]] of Object.entries(reference)) {
  const modeled=sampledOrbit(vectors,id,date);
  const distance=Math.hypot(modeled.x-x,-modeled.z-y,modeled.y-z)*astronomicalUnitKm;
  assert.ok(distance<.15,`${id} 星历偏差 ${distance} km`);
}
assert.equal(sampledOrbit(vectors,'math',vectors.start-4),null);
for (const eccentricity of [.015,.082,.2056]) {
  const mean=.96;
  const E=eccentricAnomaly(mean,eccentricity);
  assert.ok(Math.abs(E-eccentricity*Math.sin(E)-mean)<1e-11);
}
assert.equal(eclipseLight(0,.3,.005),0);
assert.equal(eclipseLight(.9,.3,.005),1);
assert.equal(eclipseLight(0,.0025,.005),.75);
const equalDiscs=1-(2*Math.PI/3-Math.sqrt(3)/2)/Math.PI;
assert.ok(Math.abs(eclipseLight(.005,.005,.005)-equalDiscs)<1e-11);
const alongLimb=eclipseLight(.3,.3,.005);
assert.ok(alongLimb>.5 && alongLimb<.503);
let previousLight=0;
for(let step=0;step<=100;step++) {
  const light=eclipseLight(.2998+step*.000004,.3,.0002);
  assert.ok(light>=previousLight && light<=1);
  previousLight=light;
}
const prograde=satellitePrecession(physicalBodies.computing.j2,3,.02,.02,.45);
assert.ok(prograde.nodeRate<-.035 && prograde.nodeRate>-.041);
assert.ok(prograde.apsisRate>.073 && prograde.apsisRate<.080);
const reverse=satellitePrecession(physicalBodies.computing.j2,3,.02,Math.PI-.02,.45);
assert.ok(Math.abs(prograde.nodeRate+reverse.nodeRate)<1e-12);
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
  const end=moonPosition(orbit,orbit.periodDays,{},0);
  assert.ok(Math.hypot(start.x-end.x,start.y-end.y,start.z-end.z)<1e-9);
  if(record.subject==='408') {
    assert.ok(orbit.radius*(1-orbit.eccentricity)>4.8*saturnRingBounds[1]);
    assert.ok(Math.abs(orbit.tilt)<.042);
    const precessed=moonPosition(orbit,orbit.periodDays,{});
    assert.ok(Math.hypot(start.x-precessed.x,start.y-precessed.y,start.z-precessed.z)>.02);
  }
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
