export const subjectOrbits = new Map([
  ['英语一','english'], ['政治','politics'], ['数学','math'], ['408','computing'],
]);

export const workTarget = (id) => `work/${id}`;
export const workDate = (record) => record.examDate || record.date || '';

export function matches(record, filters) {
  const {subject, kind, series, year, date, minimum, term} = filters;
  return (!subject || subject === '全部' || record.subject === subject)
    && (!kind || kind === record.kind)
    && (!series || series === record.orbitGroup)
    && (!year || String(record.year) === year)
    && (!date || date === workDate(record))
    && (minimum === '' || minimum == null || (record.score != null && record.score >= Number(minimum)))
    && (!term || [record.title,record.originalTitle,record.subject,record.kind,record.group,record.orbitGroup,record.date,record.examDate,record.year]
      .join(' ').toLowerCase().includes(term));
}

function hash(value) {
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
export function orbitFor(record, parentRadius, rings) {
  const band = record.kind === '真题' ? 0 : record.kind === '模拟题' ? 1 : 2;
  const group = hash(record.orbitGroup);
  const spread = hash(`distance:${record.id}`);
  return {
    radius: parentRadius * ((rings ? 2.52 : 1.62) + band * .48 + group * .3 + spread * .58),
    phase: (group + (hash(`phase:${record.id}`) - .5) * .72) * Math.PI * 2,
    tilt: (group - .5) * 1.3 + (hash(`inclination:${record.id}`) - .5) * .66,
    size: .16 + hash(`size:${record.id}`) * .12,
    spin: .15 + hash(`spin:${record.id}`) * .32,
    shape: Math.floor(hash(`stone:${record.id}`) * 3),
  };
}
