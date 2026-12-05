import { physicalBodies, satellitePeriod, satellitePrecession } from './space/ephemeris.js';

export const subjectOrbits = new Map([
  ['英语一','english'], ['政治','politics'], ['数学','math'], ['408','computing'],
]);

export const workTarget = (id) => `work/${id}`;
export const workDate = (record) => record.examDate || record.date || '';
export const hasWaypoint = (record) => subjectOrbits.has(record.subject);

export function recordCounts(records, cutoff='') {
  let total=0, mapped=0;
  for(const record of records) {
    const date=workDate(record);
    if(cutoff && (!date || date>cutoff))continue;
    total++;
    if(hasWaypoint(record))mapped++;
  }
  return {total,mapped};
}

export const learningRecord = (record) => record.kind==='学习记录' || record.kind==='历程记录';

export function workTitle(record) {
  const scoreWithLimit=record.max==null ? '' : `${record.score}/${record.max}`;
  const grade=record.score==null ? '' : `${record.score}分`;
  const suffix=[record.scoreExpression,scoreWithLimit,grade].find((text)=>text&&record.title.endsWith(text));
  const title=suffix ? record.title.slice(0,-suffix.length).trim() : record.title;
  if(record.time==null) return title || record.title;
  const hours=Math.floor(record.time/60), minutes=record.time%60;
  const hourFormat=hours ? `${hours}h${minutes ? `${minutes}min` : ''}` : '';
  const duration=[hourFormat,`${record.time}分钟`,`${record.time}min`].find((text)=>text&&title.toLowerCase().endsWith(text));
  return (duration ? title.slice(0,-duration.length).trim() : title) || record.title;
}

export function matches(record, filters) {
  const {subject, kind, series, year, date, from, to, scoreStatus, minimum, term} = filters;
  const day=workDate(record);
  return (!subject || subject === '全部' || record.subject === subject)
    && (!kind || kind === record.kind)
    && (!series || series === record.orbitGroup)
    && (!year || String(record.year) === year)
    && (!date || date === day)
    && (!from || Boolean(day && day>=from))
    && (!to || Boolean(day && day<=to))
    && (!scoreStatus || (record.score!=null)===(scoreStatus==='scored'))
    && (minimum === '' || minimum == null || (record.score != null && record.score >= Number(minimum)))
    && (!term || [record.title,record.originalTitle,record.subject,record.kind,record.group,record.orbitGroup,record.date,record.examDate,record.year]
      .join(' ').toLowerCase().includes(term));
}

export function recordHash(value) {
  let result = 2166136261;
  for (const digit of String(value)) result = Math.imul(result ^ digit.charCodeAt(0), 16777619);
  result ^= result >>> 16;
  result = Math.imul(result, 0x7feb352d);
  result ^= result >>> 15;
  result = Math.imul(result, 0x846ca68b);
  return ((result ^ (result >>> 16)) >>> 0) / 4294967296;
}

// Only this record and its own classification affect its orbit. The archive's order
// and other records never enter this calculation.
export function orbitFor(record, parentRadius, rings, lane=false) {
  const band = record.kind === '真题' ? 0 : record.kind === '模拟题' ? 1 : 2;
  const physical=physicalBodies[subjectOrbits.get(record.subject)];
  const group = recordHash(`lane:${record.orbitGroup}`);
  const spread = lane ? 0 : recordHash(`distance:${record.id}`)-.5;
  const radiusInRadii=(rings ? 2.92 : 2.45)+band*.89+group*.56+spread*.105;
  const year=Number(record.year)||0;
  const number=Number(record.textNumber)||'一二三四五六七八九十'.indexOf(record.volume?.at(-1))+1;
  const order=number>0 ? number*.104 : year>0 ? (year % 31)*.031 : recordHash(`phase:${record.id}`);
  const marker=learningRecord(record);
  const size=marker ? .15 : .106+recordHash(`size:${record.id}`)*.108;
  const tilt=(group-.5)*(rings ? .057 : .33)+spread*(rings ? .026 : .055);
  const eccentricity=.014+group*.054+Math.abs(spread)*.02;
  const periodDays=satellitePeriod(physical?.gravity ?? 398600.44,(physical?.radiusKm ?? 6378.137)*radiusInRadii);
  return {
    radius: parentRadius*radiusInRadii,
    phase: (group+order+(recordHash(`phase:${record.id}`)-.5)*.044)*Math.PI*2,
    tilt,
    node: recordHash(`node:${record.orbitGroup}`)*Math.PI*2,
    eccentricity,
    periodDays,
    ...satellitePrecession(physical?.j2 ?? 0,radiusInRadii,eccentricity,tilt,periodDays),
    size,
  };
}
