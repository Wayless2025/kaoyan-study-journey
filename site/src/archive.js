import {el, link, score, daysBetween} from './dom.js';
import { learningRecord, matches, subjectOrbits, workTitle } from './records.js';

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

function facts(record) {
  const evidence=el('dl','','record-facts');
  const values=[
    ...(record.orbitGroup===record.kind ? [] : [['系列',record.orbitGroup]]),['作答日期',record.examDate || '未记录'],
    ['公开日期',record.date || '未记录'],['用时',record.time==null ? '未记录' : `${record.time} 分钟`],
  ];
  if(record.scoreExpression && record.max!=null) values.push(['适用满分',String(record.max)],['原标题计分',record.scoreExpression]);
  for(const [term,value] of values) {
    const row=el('div');row.append(el('dt',term),el('dd',value));evidence.append(row);
  }
  return evidence;
}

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
  constructor(store, {onVisibility,onLocate,onRecord}) {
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
      // Switching records can reopen the dialog before this event arrives.
      if(this.dialog.open)return;
      this.chartObserver?.disconnect();
      onVisibility(false);
    });
    this.onVisibility=onVisibility;
    this.onLocate=onLocate;
    this.onRecord=onRecord;
  }

  show(view='browse') {
    this.dialog.dataset.view=view;
    this.nav.hidden=view==='work';
    if(!this.dialog.open){
      this.dialog.showModal();
    }
    this.onVisibility(true,view==='work');
    this.dialog.scrollTop=0;
  }

  open(tab='practice',subject,filters={}) {
    if(subject) this.subject=subject;
    this.filters=filters;
    this.show();
    this.select(tab);
    this.heading.focus();
  }

  openRecord(record) {
    this.show('work');
    this.chartObserver?.disconnect();
    this.subject=record.subject;
    this.heading.textContent=workTitle(record);
    document.getElementById('archive-type').textContent=`${record.subject} / ${record.kind}`;
    for(const button of this.nav.children) button.setAttribute('aria-pressed','false');
    const plate=el('section','','record-plate');
    const grade=el('p',record.score==null ? (learningRecord(record) ? '学习记录' : '成绩未记录') : score(record),'plate-score');
    const originals=el('section','','record-originals');
    originals.append(el('h3','试卷原图'),this.gallery(record,true));
    plate.append(grade,facts(record),originals,this.recordTools(record));
    if(record.notes) plate.append(el('p',record.notes,'entry-prose'));
    if(record.originalTitle) {
      const original=el('details');
      original.append(el('summary','原标题'),el('p',record.originalTitle));
      plate.append(original);
    }
    this.content.replaceChildren(plate);
    const series=this.store.practices.filter((candidate)=>candidate.subject===record.subject && candidate.orbitGroup===record.orbitGroup);
    const current=series.findIndex(({id})=>id===record.id);
    const related=[['上一条',series[current-1]],['下一条',series[current+1]]].filter(([,entry])=>entry);
    if (related.length) {
      const section=el('section');
      const list=el('div','','archive-tools');
      for (const [label,next] of related) {
        const button=el('button',`${label} · ${workTitle(next)}`,'quiet');
        button.type='button';button.onclick=()=>this.onRecord(next);
        list.append(button);
      }
      section.append(el('h3','同系列记录'),list);
      this.content.append(section);
    }
    this.heading.focus();
  }

  mission() {
    this.show();
    this.chartObserver?.disconnect();
    this.heading.textContent='初试任务';
    document.getElementById('archive-type').textContent='航行终点';
    for(const button of this.nav.children) button.setAttribute('aria-pressed','false');
    const {examDate,schedule,results}=this.store.mission;
    this.content.replaceChildren(el('p',`初试首日 ${examDate}`),link('教育部考试安排',schedule));
    for (const [stage,name] of [['preliminary','初试成绩'],['interview','复试'],['admission','录取']]) {
      const result=results.find((entry)=>entry.stage===stage);
      this.content.append(el('h3',name),el('p',result?.text || '未揭晓'));
      if (result?.url) this.content.append(link('查看结果来源',result.url));
    }
    this.heading.focus();
  }

  select(tab) {
    this.chartObserver?.disconnect();
    this.active=tab;
    this.limit=18;
    if(this.dialog.dataset.view==='work') this.show();
    this.heading.textContent=tab==='practice' && this.subject!=='全部' ? `${this.subject} · 作品档案` : tabs.find(([id])=>id===tab)[1];
    document.getElementById('archive-type').textContent='任务档案';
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
    const others=[...new Set(this.store.practices.map(({subject})=>subject).filter((subject)=>!this.store.subjects.includes(subject)))];
    for(const value of ['全部',...this.store.subjects,...others]) select.append(option(value));
    select.value=this.subject;
    return select;
  }

  practices() {
    const controls=el('div','','archive-query');
    const filters=el('details','','archive-filters');
    const filterRow=el('div','','form-row');
    const subjects=this.subjectSelect();
    const kinds=el('select');kinds.setAttribute('aria-label','练习类型');
    const kindOptions=[...new Set(this.store.practices.map(({kind})=>kind))];
    kinds.append(option('全部类型',''),...kindOptions.sort((a,b)=>a.localeCompare(b,'zh')).map((kind)=>option(kind)));
    const reading=el('select');reading.setAttribute('aria-label','英语阅读轮次');
    reading.append(option('所有轮次',''),option('阅读一刷','first'),option('阅读二刷','second'));
    const search=el('input');search.type='search';search.placeholder='搜索年份、试卷或关键词';
    search.setAttribute('aria-label','搜索练习');
    const series=el('select');series.setAttribute('aria-label','试卷系列');
    const year=el('select');year.setAttribute('aria-label','试卷年份');
    year.append(option('所有试卷年份',''),...[...new Set(this.store.practices.map((record)=>record.year).filter(Boolean))]
      .sort((a,b)=>b-a).map((value)=>option(String(value))));
    const date=el('input'); date.type='date';date.setAttribute('aria-label','考试或归档日期');
    const minimum=el('input'); minimum.type='number';minimum.step='any';minimum.placeholder='最低原始分';
    minimum.setAttribute('aria-label','最低原始分');
    filterRow.append(kinds,reading,series,year,date,minimum);
    filters.append(el('summary','筛选条件'),filterRow);
    controls.append(search,subjects,filters);
    date.value=this.filters?.date || '';
    const results=el('div','','folio');
    const count=el('p','','metadata'); count.setAttribute('aria-live','polite');
    const more=el('button','查看更多','small-button');more.type='button';
    this.content.append(controls,count,results,more);

    const seriesOptions=(value)=>{
      const names=[...new Set(this.store.practices.filter((record)=>subjects.value==='全部'||record.subject===subjects.value).map((record)=>record.orbitGroup))];
      series.replaceChildren(option('全部系列',''),...names.sort((a,b)=>a.localeCompare(b,'zh')).map((name)=>option(name)));
      if (names.includes(value)) series.value=value;
    };
    seriesOptions(this.filters?.series);
    const refresh=()=>{
      this.subject=subjects.value;
      const term=search.value.trim().toLowerCase();
      reading.hidden=this.subject!=='英语一';
      const query={subject:this.subject,kind:kinds.value,series:series.value,year:year.value,date:date.value,minimum:minimum.value,term};
      const entries=this.store.practices.filter((item)=>matches(item,query)
        && (reading.hidden||!reading.value||(item.part==='阅读'&&(reading.value==='second')===item.secondPass))
      );
      results.replaceChildren();
      count.textContent=`共 ${entries.length} 篇作品`;
      for(const [index,record] of entries.slice(0,this.limit).entries()) results.append(this.practiceItem(record,index<6));
      if(!entries.length)results.append(el('p','这个筛选条件下没有记录。','archive-empty'));
      more.hidden=entries.length<=this.limit;
    };
    for(const input of [subjects,kinds,reading,series,year,date,minimum,search]) input.addEventListener(input===search || input===minimum ?'input':'change',()=>{
      if(input===subjects) seriesOptions(series.value);
      this.limit=18;refresh();
    });
    more.onclick=()=>{this.limit+=18;refresh();};
    refresh();
  }

  practiceItem(record,eager) {
    const row=el('article','','folio-row');
    const details=el('details','','folio-entry');
    const summary=el('summary');
    const cover=el('span','','folio-cover');
    const preview=record.cover ?? record.images.find(({available})=>available!==false)?.src;
    const coverStatus=el('span',preview ? '载入中' : '无封面','cover-status');
    cover.append(coverStatus);
    if(preview) {
      const image=new Image();
      image.alt='';image.loading=eager ? 'eager' : 'lazy';image.decoding='async';
      image.addEventListener('load',()=>{coverStatus.hidden=true;},{once:true});
      image.addEventListener('error',()=>{image.remove();coverStatus.textContent='封面缺失';},{once:true});
      image.src=preview;
      cover.append(image);
    }
    const identity=el('span','','folio-identity');
    const description=[record.subject,record.orbitGroup,record.examDate ? `作答 ${record.examDate}` : record.date ? `发布 ${record.date}` : '',
      record.time==null ? '' : `${record.time} 分钟`];
    identity.append(el('strong',workTitle(record),'record-title'),el('small',description.filter(Boolean).join(' · '),'metadata'));
    const grade=el('span',record.score==null ? (learningRecord(record) ? '学习记录' : '—') : score(record),'folio-score');
    summary.append(cover,identity,grade);
    const body=el('div','','folio-body');
    body.append(facts(record),this.recordTools(record,false));
    details.append(summary,body);
    if(record.notes) body.append(el('p',record.notes,'entry-prose'));
    details.addEventListener('toggle',()=>{
      if(details.open&&!body.querySelector('.images')) body.append(this.gallery(record));
    });
    row.append(details);
    if(subjectOrbits.has(record.subject)) {
      const locate=el('button','定位','folio-pin quiet');
      locate.type='button';
      locate.setAttribute('aria-label',`定位 ${workTitle(record)} 的天体`);
      locate.onclick=()=>{this.dialog.close();this.onLocate(record);};
      row.append(locate);
    }
    return row;
  }

  recordTools(record, allowLocate=true) {
    const tools=el('div','','archive-tools');
    tools.append(link('原图目录',record.folder));
    if(record.source) tools.append(link('抖音原作品',record.source));
    if(allowLocate&&subjectOrbits.has(record.subject)) {
      const locate=el('button','定位学习标记','quiet'); locate.type='button';
      locate.onclick=()=>{this.dialog.close();this.onLocate(record);};
      tools.append(locate);
    }
    return tools;
  }

  gallery(record, priority=false) {
    const wrapper=el('div','','images');
      if(!record.images.length)wrapper.append(link('暂无归档图片 · 查看作品目录',record.folder));
      for(const [index,photo] of record.images.entries()) {
        if (photo.available===false) {
          wrapper.append(link(`图片 ${index+1} 暂缺 · 查看归档`,record.folder));
          continue;
        }
        const anchor=link('',photo.link);
        const image=el('img');
        const state=el('span',`载入原图 ${index+1}…`,'photo-status');
        anchor.classList.add('photo');
        image.alt=`${record.title} 第 ${index+1} 张`;
        image.loading=priority&&index===0 ? 'eager' : 'lazy';
        image.decoding='async';
        image.addEventListener('load',()=>state.remove(),{once:true});
        image.addEventListener('error',()=>anchor.replaceChildren(document.createTextNode(`原图 ${index+1} 暂不可用，打开归档`)),{once:true});
        image.src=photo.src;
        anchor.append(state,image);wrapper.append(anchor);
      }
    return wrapper;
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
        for(const entry of entries)addRow(values.tBodies[0],[entry.date,link(workTitle(entry),entry.folder),score(entry)]);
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
    const dates=this.filters?.date;
    for(const entry of [...this.store.trail].reverse()) if(!dates||dates===entry.date) addRow(list.tBodies[0],[entry.date,...entry.counts,link(entry.imageLabel,entry.url)]);
    container.append(list);this.content.append(container);
  }

  logs() {
    this.content.append(link('日记原文',this.store.diaryUrl));
    for(const log of this.store.logs){
      if (this.filters?.date && this.filters.date!==log.date) continue;
      const details=el('details');
      if (this.filters?.date) details.open=true;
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
