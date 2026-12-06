import { daysBetween, el, score } from './dom.js';
import { recordCounts, workDate, workTitle } from './records.js';

function timeFromDay(start,offset) {
  return new Date(Date.parse(start)+offset*86_400_000).toISOString().slice(0,10);
}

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
    this.range.max=this.start ? daysBetween(this.start,this.end) : 0;
    this.density=document.getElementById('time-density');
    if(this.start) {
      const elapsed=daysBetween(this.start,this.end);
      const span=Math.max(1,Math.ceil((elapsed+1)/40));
      this.stepDays=span;
      const totals=new Array(Math.floor(elapsed/span)+1).fill(0);
      for(const [date,entries] of this.days)totals[Math.floor(daysBetween(this.start,date)/span)]+=entries.length;
      const peak=Math.max(...totals);
      this.density.replaceChildren(...totals.map((total)=>{
        const block=el('i');block.style.setProperty('--density',String(total/peak));return block;
      }));
    }
    this.range.disabled=this.input.disabled=this.play.disabled=!this.start;
    this.input.min=this.start;
    this.input.max=this.end;
    this.onSeek=onSeek;
    this.onRecord=onRecord;
    this.onArchive=onArchive;
    this.records=store.practices;
    this.range.oninput=()=>this.seek(timeFromDay(this.start,Number(this.range.value)));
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
    if(!this.start){
      this.output.textContent='暂无有日期的学习记录。';
      return;
    }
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
    this.range.value=daysBetween(this.start,this.date);
    this.range.setAttribute('aria-valuetext',this.date);
    this.input.value=this.date;
    const activities=this.days.get(this.date) ?? [];
    const {total,mapped}=recordCounts(this.records,this.date);
    this.output.textContent=`${this.date} · 当日 ${activities.length} 项 · 累计 ${mapped} 个航标 / ${total} 条档案`;
    this.density.querySelector('[data-current]')?.removeAttribute('data-current');
    this.density.children[Math.floor(daysBetween(this.start,this.date)/this.stepDays)]?.setAttribute('data-current','');
    this.entries.replaceChildren();
    if(!activities.length)this.entries.append(el('p','当天没有归档活动。','metadata'));
    for (const activity of activities) {
      const record=activity.record;
      const button=el('button',record ? [workTitle(record),record.score!=null ? score(record) : '',
        record.examDate ? '作答日' : '发布日'].filter(Boolean).join(' · ') : activity.text,'quiet');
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
      const next=this.dates.find((date)=>date>this.date);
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
