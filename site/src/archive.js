import {el, link, score, daysBetween} from './dom.js';

const tabs=[['practice','练习原图'],['scores','成绩曲线'],['trail','打卡轨迹'],['logs','航行日志']];

function option(name, value=name) {
  const row=el('option',name); row.value=value; return row;
}
function table(headers) {
  const result=document.createElement('table');
  const row=result.createTHead().insertRow();
  for(const heading of headers){const cell=el('th',heading);cell.scope='col';row.append(cell);}
  result.createTBody();
  return result;
}
function addRow(container,cells) {
  const row=container.insertRow();
  for(const value of cells) {
    const cell=row.insertCell();
    if(value instanceof Node) cell.append(value);
    else cell.textContent=value;
  }
}
function milestoneDate(date) { return date.slice(5); }

function drawChart(canvas, entries) {
  const width=canvas.clientWidth;
  const height=canvas.clientHeight;
  if(!width || !height)return;
  const ratio=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(width*ratio); canvas.height=Math.round(height*ratio);
  const pen=canvas.getContext('2d');pen.scale(ratio,ratio);
  const left=41,right=22,top=24,bottom=33,cap=entries[0].max || Math.max(...entries.map(x=>x.score));
  const y=(number)=>height-bottom-(height-top-bottom)*number/cap;
  const x=(i)=>left+(width-left-right)*i/Math.max(entries.length-1,1);
  pen.font='13px system-ui';pen.fillStyle='#bfc8d9';pen.strokeStyle='#334055';
  pen.lineWidth=1;
  for(const point of [0,.25,.5,.75,1]){
    const line=y(point*cap);
    pen.beginPath();pen.moveTo(left,line);pen.lineTo(width-right,line);pen.stroke();
    pen.fillText(String(Math.round(point*cap)),3,line+4);
  }
  pen.beginPath();pen.moveTo(x(0),y(entries[0].score));
  for(let i=1;i<entries.length;i++)pen.lineTo(x(i),y(entries[i].score));
  pen.lineWidth=2.5;pen.strokeStyle='#b9d7ff';pen.stroke();
  for(let i=0;i<entries.length;i++){
    pen.beginPath();pen.arc(x(i),y(entries[i].score),3.7,0,Math.PI*2);pen.fillStyle='#d9e9ff';pen.fill();
  }
  pen.fillStyle='#bfc8d9';
  pen.fillText(milestoneDate(entries[0].date),left,height-9);
  pen.textAlign='right';pen.fillText(milestoneDate(entries.at(-1).date),width-right,height-9);
}

export class Archive {
  constructor(store, onVisibility) {
    this.store=store;
    this.dialog=document.getElementById('archive');
    this.heading=document.getElementById('archive-title');
    this.nav=document.getElementById('archive-tabs');
    this.content=document.getElementById('archive-content');
    this.subject='全部';
    this.active='practice';
    this.limit=18;
    this.readerFilter='';
    for(const [key,title] of tabs){
      const button=el('button',title);button.type='button';button.dataset.tab=key;
      button.onclick=()=>this.select(key);
      this.nav.append(button);
    }
    document.getElementById('close-archive').onclick=()=>this.dialog.close();
    this.dialog.addEventListener('close',()=>{
      this.chartObserver?.disconnect();
      onVisibility(false);
    });
    this.onVisibility=onVisibility;
  }

  open(tab='practice',subject) {
    if(subject) this.subject=subject;
    if(!this.dialog.open){
      this.dialog.showModal();
      this.onVisibility(true);
    }
    this.select(tab);
    this.heading.focus();
  }

  select(tab) {
    this.chartObserver?.disconnect();
    this.active=tab;
    this.limit=18;
    this.heading.textContent=tabs.find(([id])=>id===tab)[1];
    for(const button of this.nav.children){
      button.setAttribute('aria-pressed',String(button.dataset.tab===tab));
    }
    this.content.replaceChildren();
    if(tab==='practice')this.practices();
    else if(tab==='scores')this.scores();
    else if(tab==='trail')this.trail();
    else this.logs();
  }

  subjectSelect() {
    const select=el('select');
    select.setAttribute('aria-label','科目');
    for(const value of ['全部',...this.store.subjects,'历程']) select.append(option(value));
    select.value=this.subject;
    return select;
  }

  practices() {
    const controls=el('div','','form-row');
    const subjects=this.subjectSelect();
    const kinds=el('select');kinds.setAttribute('aria-label','练习类型');
    kinds.append(option('全部类型',''),...['真题','模拟题','错题集','学习记录','历程记录'].map(kind=>option(kind)));
    const reading=el('select');reading.setAttribute('aria-label','英语阅读轮次');
    reading.append(option('所有轮次',''),option('阅读一刷','first'),option('阅读二刷','second'));
    const search=el('input');search.type='search';search.placeholder='搜索年份、试卷或关键词';
    search.setAttribute('aria-label','搜索练习');
    controls.append(subjects,kinds,reading,search);
    const results=el('div');
    const count=el('p','','metadata'); count.setAttribute('aria-live','polite');
    const more=el('button','查看更多','small-button');more.type='button';
    this.content.append(controls,count,results,more);

    const refresh=()=>{
      this.subject=subjects.value;
      const term=search.value.trim().toLowerCase();
      reading.hidden=this.subject!=='英语一';
      const entries=this.store.practices.filter((item)=>
        (this.subject==='全部'||item.subject===this.subject)
        && (!kinds.value||item.kind===kinds.value)
        && (reading.hidden||!reading.value||(item.part==='阅读'&&(reading.value==='second')===item.secondPass))
        && (!term||[item.title,item.subject,item.kind,item.date,item.group].join(' ').toLowerCase().includes(term))
      );
      results.replaceChildren();
      count.textContent=`共 ${entries.length} 篇作品`;
      for(const record of entries.slice(0,this.limit)) results.append(this.practiceItem(record));
      if(!entries.length)results.append(el('p','这个筛选条件下没有记录。','archive-empty'));
      more.hidden=entries.length<=this.limit;
    };
    for(const input of [subjects,kinds,reading,search]) input.addEventListener(input===search?'input':'change',()=>{
      this.limit=18;refresh();
    });
    more.onclick=()=>{this.limit+=18;refresh();};
    refresh();
  }

  practiceItem(record) {
    const details=el('details');
    const headline=el('span',record.title,'record-title');
    const summary=el('summary');
    summary.append(headline,document.createTextNode(` · ${score(record)}`));
    const meta=el('p',
      [record.subject,record.kind,`发布于 ${record.date}`,record.time ? `用时 ${record.time} 分钟` : '',`${record.images.length} 张图`].filter(Boolean).join(' · '),
      'metadata',
    );
    const tools=el('div','','archive-tools');
    tools.append(link('原图目录',record.folder));
    if(record.source) tools.append(link('抖音原作品',record.source));
    details.append(summary,meta,tools);
    details.addEventListener('toggle',()=>{
      if(!details.open || details.querySelector('.images'))return;
      const wrapper=el('div','','images');
      for(const [index,photo] of record.images.entries()) {
        const anchor=link('',photo.link);
        const image=el('img');
        image.src=photo.src;image.alt=`${record.title} 第 ${index+1} 张`;image.loading='lazy';image.decoding='async';
        anchor.append(image);wrapper.append(anchor);
      }
      details.append(wrapper);
    });
    return details;
  }

  scores() {
    const filters=el('div','','form-row');
    const selectSubject=this.subjectSelect();
    const series=el('select');series.setAttribute('aria-label','同类成绩分组');
    const stats=el('div');
    filters.append(selectSubject,series);
    this.content.append(filters,stats);
    let groups;
    const plot=()=>{
      stats.replaceChildren();
      this.chartObserver?.disconnect();
      const entries=groups.get(series.value);
      if(entries) {
        const chart=el('div','','chart-wrap');
        const canvas=el('canvas','','chart-canvas');
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label',`${series.value}成绩走势，共 ${entries.length} 条，以发布日排序`);
        chart.append(canvas);
        const values=table(['发布日','试卷','成绩']);
        for(const entry of entries)addRow(values.tBodies[0],[entry.date,link(entry.title,entry.folder),score(entry)]);
        stats.append(chart,values);
        this.chartObserver=new ResizeObserver(()=>drawChart(canvas,entries));this.chartObserver.observe(canvas);
      } else stats.append(el('p','该科目没有两条以上可比较的同类成绩。'));
      if(this.subject==='全部'||this.subject==='英语一') {
        for(const reading of this.store.reading) {
          if(!reading.rows.length)continue;
          const details=el('details');
          details.append(el('summary',`英语阅读 ${reading.round} 年份汇总`));
          const list=table(['年份','分篇与总分']);
          for(const row of reading.rows)addRow(list.tBodies[0],[row.url ? link(row.year,row.url) : row.year,row.cells.join(' · ')]);
          details.append(list);stats.append(details);
        }
      }
    };
    const updateGroups=()=>{
      this.subject=selectSubject.value;
      groups=new Map();
      for(const item of [...this.store.practices].reverse()){
        if(item.score===null||!item.max||!['真题','模拟题'].includes(item.kind)||
           (this.subject!=='全部'&&item.subject!==this.subject))continue;
        if(!groups.has(item.group))groups.set(item.group,[]);
        groups.get(item.group).push(item);
      }
      for(const [key,entries] of groups)if(entries.length<2)groups.delete(key);
      const sorted=[...groups].sort((a,b)=>b[1].at(-1).date.localeCompare(a[1].at(-1).date));
      series.replaceChildren(...sorted.map(([group,entries])=>option(`${group}（${entries.length} 条）`,group)));
      series.hidden=!sorted.length;
      plot();
    };
    selectSubject.onchange=updateGroups;
    series.onchange=plot;
    updateGroups();
  }

  trail() {
    this.content.append(el('p',`${this.store.trail.length} 个打卡日 · ${this.store.checkinImageCount} 张归档图片`,'metadata'));
    const links=el('div','','archive-tools');
    links.append(link('图片目录与待核对项',this.store.checkinUrl),link('Excel 统计表',this.store.workbook));
    this.content.append(links);
    const container=el('div','','trail-table');
    const list=table(['日期','扇贝','不背单词','刷词','墨墨政治','图片']);
    for(const entry of [...this.store.trail].reverse())addRow(list.tBodies[0],[entry.date,...entry.counts,link(entry.imageLabel,entry.url)]);
    container.append(list);this.content.append(container);
  }

  logs() {
    this.content.append(link('日记原文',this.store.diaryUrl));
    for(const log of this.store.logs){
      const details=el('details');
      const remaining=daysBetween(log.date,this.store.examDate);
      details.append(el('summary',`${log.date} · ${remaining>=0 ? `距考试 ${remaining} 天` : `考试后 ${-remaining} 天`}`));
      const prose=el('div','','entry-prose');
      if(log.archivedAt)prose.append(el('p',`首次归档 ${log.archivedAt}`,'metadata'));
      for(const paragraph of log.text)prose.append(el('p',paragraph));
      const quote=el('blockquote');
      if(log.poem)quote.append(el('p',log.poem),el('p',log.attribution,'metadata'));
      for(const paragraph of log.encouragement){
        const linkPattern=/^(.*?)\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/;
        const match=linkPattern.exec(paragraph);
        if(match){const p=el('p',match[1]);p.append(link(match[2],match[3]));quote.append(p);}
        else quote.append(el('p',paragraph.replace(/^\*\*|\*\*$/g,'')));
      }
      details.append(prose,quote);this.content.append(details);
    }
  }
}
