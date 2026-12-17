import { workDate } from './records.js';

// Scores in the reading summary are numbers of correct answers, not points.
// A full-year manual total cannot be distributed among the four passages.
function correct(cell, size) {
  const match=/^(\d+)\s*\/\s*(\d+)$/.exec(String(cell).trim());
  return match && +match[2]===size && +match[1]<=size ? +match[1] : null;
}

export function readingPairs(reading) {
  const rounds=name=>reading.find(({round})=>round===name)?.rows ?? [];
  const first=new Map(rounds('一刷').map(row=>[row.year,row]));
  const pairs=[];
  for(const after of rounds('二刷')) {
    const before=first.get(after.year);
    if(!before)continue;
    const texts=[];
    for(let index=0;index<4;index++) {
      const a=correct(before.cells[index],5), b=correct(after.cells[index],5);
      if(a!=null && b!=null)texts.push({number:index+1,a,b});
    }
    const fullA=correct(before.cells[4],20),fullB=correct(after.cells[4],20);
    const complete=fullA!=null && fullB!=null;
    if(!complete && !texts.length)continue;
    const a=complete ? fullA : texts.reduce((n,row)=>n+row.a,0);
    const b=complete ? fullB : texts.reduce((n,row)=>n+row.b,0);
    const total=complete ? 20 : 5*texts.length;
    const scope=complete ? '全年四篇' : 'Text '+texts.map(row=>row.number).join('、');
    const change=a===b ? '两次答对题数相同' : (b>a?'多':'少')+'答对 '+Math.abs(b-a)+' 题';
    pairs.push({year:after.year,complete,texts,a,b,total,scope,change,before,after});
  }
  return pairs.sort((x,y)=>y.total-x.total || y.year.localeCompare(x.year));
}

export const checkinNames=['扇贝','不背单词','刷词','墨墨政治'];
export function learningDays({trail,practices,logs}) {
  const checkins=new Map(trail.map(row=>[row.date,row]));
  const works=new Map();
  for(const record of practices) {
    const date=workDate(record);
    if(!date)continue;
    if(!works.has(date))works.set(date,[]);
    works.get(date).push(record);
  }
  return logs.map(log=>{
    const date=log.date, checkin=checkins.get(date), records=works.get(date) ?? [];
    const counts=[];
    checkin?.counts.forEach((count,index)=>{
      if(count!=null && count!=='' && count!=='—' && checkinNames[index])counts.push(checkinNames[index]+' '+count);
    });
    return {date,log,checkin,counts,records};
  }).sort((a,b)=>b.date.localeCompare(a.date));
}

export function orbitStories(store) {
  const days=learningDays(store), pairs=readingPairs(store.reading);
  const day=days.find(d=>d.counts.length && d.records.length) ?? days.find(d=>d.counts.length) ?? days[0];
  return {days,pairs,day,pair:pairs[0]};
}
