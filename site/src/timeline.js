import { el, score } from './dom.js';
import { workDate, workTitle } from './records.js';

export class Timeline {
  constructor(store, onSeek, onRecord, onArchive) {
    this.panel=document.getElementById('timeline');
    this.toggle=document.getElementById('history-toggle');
    this.range=document.getElementById('time-range');
    this.input=document.getElementById('time-date');
    this.play=document.getElementById('play-timeline');
    this.output=document.getElementById('time-summary');
    this.entries=document.getElementById('time-entries');
    this.days=new Map();
    const add=(date, activity)=>{
      if (!date) return;
      if (!this.days.has(date)) this.days.set(date,[]);
      this.days.get(date).push(activity);
    };
    for (const record of store.practices) add(workDate(record),{record});
    for (const entry of store.trail) add(entry.date,{type:'trail', text:'当天背诵打卡'});
    for (const entry of store.logs) add(entry.date,{type:'logs', text:'当天航行日志'});
    this.dates=[...this.days.keys()].sort();
    this.start=this.dates[0];
    this.end=this.dates.at(-1);
    this.range.max=this.dates.length-1;
    this.input.min=this.start;
    this.input.max=this.end;
    this.onSeek=onSeek;
    this.onRecord=onRecord;
    this.onArchive=onArchive;
    this.records=store.practices;
    this.range.oninput=()=>this.seek(this.dates[this.range.value]);
    this.input.onchange=()=>this.seek(this.input.value || this.end);
    this.play.onclick=()=>this.timer ? this.pause() : this.playFromHere();
    document.getElementById('close-timeline').onclick=()=>this.close();
    document.addEventListener('visibilitychange',()=>{ if (document.hidden) this.pause(); });
  }

  get open() {return !this.panel.hidden;}

  suspend(value) {
    if(value)this.pause();
    this.panel.style.visibility=value ? 'hidden' : '';
  }

  show() {
    this.panel.hidden=false;
    this.toggle.setAttribute('aria-expanded','true');
    this.seek(this.date || this.end);
  }

  close() {
    this.pause();
    this.panel.hidden=true;
    this.toggle.setAttribute('aria-expanded','false');
    this.onSeek('');
  }

  seek(date) {
    this.date=date<this.start ? this.start : date>this.end ? this.end : date;
    const index=this.dates.findLastIndex((day)=>day<=this.date);
    this.range.value=index;
    this.range.setAttribute('aria-valuetext',this.date);
    this.input.value=this.date;
    const activities=this.days.get(this.date) ?? [];
    const dated=this.records.filter((record)=>workDate(record) && workDate(record)<=this.date).length;
    this.output.textContent=`${this.date} · 已累积 ${dated} 篇作品 · 当天 ${activities.length} 条记录`;
    this.entries.replaceChildren();
    for (const activity of activities) {
      const button=el('button',activity.record ? `${workTitle(activity.record)} · ${score(activity.record)}` : activity.text,'quiet');
      button.type='button';
      button.onclick=()=>activity.record ? this.onRecord(activity.record) : this.onArchive(activity.type, this.date);
      this.entries.append(button);
    }
    this.onSeek(this.date);
  }

  playFromHere() {
    if (this.date===this.end) this.seek(this.start);
    this.play.textContent='暂停';
    this.timer=setInterval(()=>{
      const next=this.dates[Number(this.range.value)+1];
      if (next) this.seek(next);
      else this.pause();
    },420);
  }

  pause() {
    clearInterval(this.timer);
    this.timer=null;
    this.play.textContent='播放';
  }
}
