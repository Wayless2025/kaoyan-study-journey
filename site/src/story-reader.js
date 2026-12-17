import { el, link, score, daysBetween } from './dom.js';
import { workTitle } from './records.js';

function button(text,click,cls='quiet') {
  const node=el('button',text,cls);
  node.type='button';
  node.onclick=click;
  return node;
}

function documentRow(record,open) {
  const node=button('',()=>open(record,true),'story-record');
  const title=el('span',workTitle(record));
  title.append(el('small',[record.subject, record.examDate ? '作答 '+record.examDate : record.date ? '发布 '+record.date : ''].filter(Boolean).join(' · ')));
  node.append(title,el('span',(record.score==null ? '原图' : score(record))+'　↗'));
  return node;
}

function dayView(container,day,store,open) {
  const {log,counts,checkin,records}=day;
  const remaining=daysBetween(day.date,store.examDate);
  container.append(el('p',day.date+'　/　'+(remaining>=0?'距初试 '+remaining+' 天':'初试后 '+(-remaining)+' 天'),'story-meta'));
  if(log.poem)container.append(el('blockquote',log.poem),el('p',log.attribution,'metadata'));
  for(const text of log.text)container.append(el('p',text,'story-prose'));
  if(checkin) {
    const check=el('div','','story-counts');
    for(const count of counts)check.append(el('span',count));
    check.append(link('打卡原图 ↗',checkin.url));
    container.append(check);
  }
  if(records.length) {
    container.append(el('h3','那天的记录 · '+records.length));
    for(const record of records)container.append(documentRow(record,open));
    container.append(el('p','按作答日归档，未写作答日时采用发布日。','metadata'));
  }
}

function readingView(container,pair,store,open) {
  const {a,b,total,scope,texts,complete,year,change}=pair;
  container.append(el('p',year+'英语一阅读　/　'+scope,'story-meta'));
  const results=el('div','','pair-results');
  for(const [name,count] of [['一刷',a],['二刷',b]]) {
    const row=el('div');
    const meter=el('div','','pair-meter');
    meter.setAttribute('aria-hidden','true');
    meter.style.setProperty('--result',100*count/total+'%');
    row.append(el('span',name),meter,el('span',count+' / '+total));
    results.append(row);
  }
  container.append(results,el('p',change,'pair-change'));
  if(texts.length) {
    const line=el('div','','pair-texts');
    for(const text of texts)line.append(el('span','Text '+text.number+'　'+text.a+'/5 → '+text.b+'/5'));
    container.append(line);
  }
  const note=!complete ? '只统计两次都留下逐篇成绩的阅读，其余篇目不参与对照。'
    : texts.length<4 ? '按两次的全年总数对照。缺少单篇记录的部分，保留原来的总数。'
    : '按两次的全年总数对照。';
  container.append(el('p',note,'metadata'));
  for(const [name,second,row] of [['一刷',false,pair.before],['二刷',true,pair.after]]) {
    const entries=store.practices.filter(record=>record.subject==='英语一' && record.part==='阅读' &&
      record.year+'年'===year && Boolean(record.secondPass)===second &&
      (complete || texts.some(text=>text.number===Number(record.textNumber))))
      .sort((r,s)=>r.textNumber-s.textNumber);
    container.append(el('h3',name+'记录'));
    if(entries.length)for(const entry of entries)container.append(documentRow(entry,open));
    else {
      if(row.cells[5])container.append(el('p',row.cells[5],'metadata'));
      if(row.url)container.append(link('查看归档 ↗',row.url));
    }
  }
}

export function showStory(archive,stories,id,onChange) {
  const station=id==='iss';
  const items=station ? stories.days : stories.pairs;
  if(!items.length)return;
  archive.browseView=null;
  archive.chartObserver?.disconnect();
  archive.back.hidden=true;
  archive.show('story');
  archive.heading.textContent=station?'回到那一天':'再读同一张卷';
  document.getElementById('archive-type').textContent=station?'ISS　/　国际空间站':'HST　/　哈勃空间望远镜';
  const page=el('article','','story-page');
  const picker=el('select');
  const label=station?'日记日期':'阅读年份';
  picker.setAttribute('aria-label',label);
  for(const item of items)picker.append(el('option',station ? item.date : item.year+' · '+item.scope));
  const key=station?'day':'pair';
  const prev=button('←',()=>select(picker.selectedIndex-1));
  const next=button('→',()=>select(picker.selectedIndex+1));
  prev.setAttribute('aria-label',station?'较新的日记':'上一组阅读');
  next.setAttribute('aria-label',station?'较早的日记':'下一组阅读');
  function select(index) {
    picker.selectedIndex=index;
    stories[key]=items[index];
    prev.disabled=index===0;
    next.disabled=index===items.length-1;
    page.replaceChildren();
    (station?dayView:readingView)(page,items[index],archive.store,archive.onRecord);
    archive.dialog.scrollTop=0;
    onChange();
  }
  picker.onchange=()=>select(picker.selectedIndex);
  const nav=el('div','','story-select');
  nav.append(prev,picker,next);
  archive.content.replaceChildren(nav,page);
  select(items.indexOf(stories[key]));
  archive.heading.focus();
}
