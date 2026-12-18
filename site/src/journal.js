import {el} from './dom.js';

const $=id=>document.getElementById(id);
const labels=['扇贝','不背单词','刷词','墨墨政治'];
export const checkinCaption=entry=>entry.counts.flatMap((n,i)=>n==='—'?[]:[labels[i]+' '+n]).join(' · ');

// Journal and check-in entries share chronological controls. They deliberately
// keep separate dates and measures: a missing count is never treated as zero.
export class Journal {
  constructor(store,archive,onChange,onLog) {
    this.onLog=onLog;
    this.store=store;
    this.archive=archive;
    this.onChange=onChange;
    this.previous=$('journal-prev');
    this.next=$('journal-next');
    this.slider=$('journal-seek');
    this.open=$('journal-open');
    this.panel=$('journal');
    this.marks=$('month-marks');
    this.months=[];
    this.days={trail:store.trail,logs:[...store.logs].sort((a,b)=>a.date.localeCompare(b.date))};
    this.previous.onclick=()=>this.seek(this.index-1);
    this.next.onclick=()=>this.seek(this.index+1);
    this.slider.oninput=()=>this.seek(Number(this.slider.value));
    this.open.onclick=()=>archive.open(this.type,'全部',{date:this.entries[this.index].date});
    this.saved={};
  }
  show(type,cutoff){
    const entries=this.days[type];
    if(!entries){
      this.onLog(null);
      this.panel.hidden=true;
      this.type=null;
      return;
    }
    const changed=type!==this.type || this.cutoff!==cutoff;
    this.panel.hidden=false;
    this.type=type;
    this.cutoff=cutoff;
    if(!changed)return;
    this.entries=cutoff ? entries.filter(e=>e.date<=cutoff) : entries;
    const total=this.entries.length;
    this.slider.max=String(Math.max(0,total-1));
    this.slider.disabled=total<2;
    this.open.hidden=!total;
    this.open.textContent=type==='trail' ? '当天打卡' : '阅读全文';
    this.slider.setAttribute('aria-label',type==='trail'?'选择打卡日':'选择日记');
    this.seek(cutoff ? total-1 : this.saved[type] ?? total-1);
  }
  seek(index) {
    const count=this.entries.length;
    this.index=Math.min(count-1,Math.max(0,index));
    this.previous.disabled=this.index<=0;
    this.next.disabled=this.index>=count-1;
    this.slider.value=String(Math.max(0,this.index));
    const day=this.entries[this.index];
    $('journal-date').textContent=day?.date ?? '所选日期前暂无记录';
    $('journal-count').textContent=count ? `${this.index+1} / ${count}` : '';
    const quote=$('journal-excerpt');
    quote.textContent=day ? (this.type==='trail'?checkinCaption(day):day.poem) : '';
    this.slider.setAttribute('aria-valuetext',day?.date ?? '暂无记录');
    if(day && !this.cutoff)this.saved[this.type]=this.index;
    if(this.type==='trail')this.onChange(this.index,count);
    this.onLog(this.type==='logs' ? day?.date : null);
  }
  select(id) {
    if(this.type!=='trail'||!id.startsWith('day/'))return false;
    this.seek(Number(id.slice(4)));
    return true;
  }
  hover(id,tip) {
    if(!id?.startsWith('day/'))return false;
    const day=this.entries[Number(id.slice(4))];
    if(!day)return false;
    tip.replaceChildren(el('strong',day.date),el('div',checkinCaption(day)));
    return true;
  }
  project(items) {
    for(let i=0;i<Math.max(items.length,this.months.length);i++){
      const item=items[i];
      if(!this.months[i]){
        const node=el('span');
        this.marks.append(node);
        this.months.push(node);
      }
      const node=this.months[i];
      if(!item){if(!node.hidden)node.hidden=true;continue;}
      const {x,y,label}=item;
      if(node.hidden)node.hidden=false;
      if(node.textContent!==label)node.textContent=label;
      const position=`translate3d(${x}px, ${y}px, 0px) translate(-50%, -50%)`;
      if(node.style.transform!==position)node.style.transform=position;
    }
  }
}
