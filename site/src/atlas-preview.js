import {el,daysBetween,score} from './dom.js';
import {workDate,workTitle} from './records.js';
import {checkinCaption} from './journal.js';

const mmdd=day=>day.slice(5).replace('-','.');

// One column per ISO week, including empty weeks. Undated work still
// contributes to the total when there is no time cutoff.
export function activity(entries,cutoff) {
  const rows=entries.filter(entry=>!cutoff || (workDate(entry) && workDate(entry)<=cutoff));
  const dated=rows.filter(workDate).sort((a,b)=>workDate(b).localeCompare(workDate(a)));
  if(!dated.length)return {count:rows.length,weeks:[]};
  const first=workDate(dated.at(-1)),last=workDate(dated[0]);
  const offset=(new Date(first).getUTCDay()+6)%7;
  const week=day=>Math.floor((offset+daysBetween(first,day))/7);
  const weeks=Array(week(last)+1).fill(0);
  for(const entry of dated)weeks[week(workDate(entry))]++;
  return {first,last,weeks,count:rows.length,recent:dated[0],graded:dated.find(r=>r.score!=null)};
}

function histogram({first,last,weeks}) {
  const block=el('div','','week-counts');
  const max=Math.max(...weeks,1);
  const marks=el('div','','week-marks');
  marks.setAttribute('aria-hidden','true');
  for(const count of weeks) {
    const mark=el('i');
    mark.style.height=count?Math.max(2,Math.round(24*count/max))+'px':'1px';
    if(!count)mark.className='empty-week';
    marks.append(mark);
  }
  const key=el('div','','week-axis');
  key.append(el('span',mmdd(first)),el('span','每周记录'),el('span',mmdd(last)));
  block.append(marks,key);
  return block;
}

export function createAtlasPreview(chart) {
  const panel=el('div','','atlas-reading');
  panel.hidden=true;
  panel.setAttribute('aria-live','polite');
  chart.append(panel);
  const entries=new Map();
  let current=null;
  function clear() {
    if(!current)return;
    current=null;
    panel.hidden=true;
    chart.removeAttribute('data-preview');
  }
  return {
    clear,
    prepare(store,records,cutoff,places) {
      clear();
      entries.clear();
      for(const [id,{name,subject}] of places) {
        if(id==='exam')continue;
        const rows=subject ? records.filter(r=>r.subject===subject) : store[id];
        entries.set(id,{name,subject,...activity(rows,cutoff)});
      }
    },
    show(id,record,physical) {
      if(!entries.has(id)&&!record){clear();return false;}
      if(current===id)return true;
      const group=entries.get(id);
      const item=record ?? group.graded ?? group.recent;
      const when=item && workDate(item);
      let title,detail,number;
      if(id==='logs' || id==='trail') {
        const logs=id==='logs';
        title=logs?'航行日志':'背诵航迹';
        number=group.count+(logs?' 篇':' 天');
        detail=item ? (logs?item.poem:checkinCaption(item)) : '';
      } else {
        title=record ? record.subject+' · '+record.kind : group.name+' · '+physical+'  /  '+group.count+' 条';
        number=item?.score!=null ? score(item) : '暂无得分';
        detail=item ? workTitle(item) : '';
      }
      const line=el('div','','reading-value');
      line.append(el('strong',number));
      if(when) {
        const kind=item.examDate?'作答':item.subject?'发布':'';
        line.append(el('span',[mmdd(when),kind].filter(Boolean).join(' ')));
      }
      panel.replaceChildren(el('div',title,'reading-subject'),line,
        el('div',detail || '暂无对应记录','reading-name'));
      if(group?.weeks.length>1)panel.append(histogram(group));
      chart.dataset.preview=id;
      current=id;
      panel.hidden=false;
      return true;
    },
  };
}
