import { orbitRate } from './space/orbit-clock.js';
import { prepareGraphics } from './space/graphics-start.js';
import { createAtlasPreview } from './atlas-preview.js';
import { Archive } from './archive.js';
import { el, beijingDay, daysBetween, score } from './dom.js';
import { hasWaypoint, learningRecord, matches, recordCounts, subjectOrbits, workDate, workTarget, workTitle } from './records.js';
import { connectSoundtrack } from './soundtrack.js';
import { connectObservations } from './observations.js';
import { moonJournal } from './moon-journal.js';
import { Journal } from './journal.js';
import { orbitStories } from './orbit-stories.js';
import { showStory } from './story-reader.js';
import { Timeline } from './timeline.js';

const $=(id)=>document.getElementById(id);
const places=new Map([
  ['english',{name:'英语一',tag:'近地轨道',subject:'英语一'}],
  ['politics',{name:'政治',tag:'红砂航区',subject:'政治'}],
  ['math',{name:'数学',tag:'陨石高原',subject:'数学'}],
  ['computing',{name:'408',tag:'环面观测站',subject:'408'}],
  ['exam',{name:'初试',tag:'太阳 · 极紫外观测'}],
  ['trail',{name:'航迹',tag:'航行轨迹',title:'背诵打卡'}],
  ['logs',{name:'日志',tag:'日志中继站 · 叙事场景',title:'备考日记'}],
]);
const labels=new Map();
const atlasPreview=createAtlasPreview($('chart-copy'));
const observedNames={english:'地球',politics:'火星',math:'水星',computing:'土星'};
const physicalNames={...observedNames,exam:'太阳'};
const ephemerisFields=new Map();
const status=$('view-status');
const orbitTime=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,
});
const distanceText=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0});
const scopes=new Map();
const scoreChoices=new Map();
const mapScope={subject:'',kind:''};
let graphics=null;
let state='home', target='home', pending=0, cutoff='';
let store, archive, timeline, journal, byTarget;
let drawerContext='';
let recordCloseHash='';
let scoresVisible=false;
let localStudy=true;
let mapMode='study';
let pendingAction, pendingArchive;
let orbitalPlaying=false;
let orbitalDate='';
let quietObservation=false;
connectSoundtrack();
const liveObservations=connectObservations();

function whenReady(action) {
  if(document.body.dataset.ready) action();
  else pendingAction=action;
}

function subjectRecords(subject) {
  return store.practices.filter((item)=>item.subject===subject && (!cutoff || (workDate(item) && workDate(item)<=cutoff)));
}

function describe(id) {
  const record=byTarget?.get(id);
  if(record) {
    const date=record.examDate ? `作答 ${record.examDate}` : record.date ? `发布 ${record.date}` : '日期未记录';
    return `${learningRecord(record) ? '学习记录' : score(record)} · ${date}`;
  }
  const place=places.get(id);
  if(place?.subject) {
    return `${subjectRecords(place.subject).length} 篇学习记录`;
  }
  if(id==='trail') return cutoff ? `截至 ${cutoff} · ${store.trail.filter(day=>day.date<=cutoff).length} 个打卡日`
    : `${store.trail.length} 个打卡日 · ${store.checkinImageCount} 张图片`;
  if(id==='logs') return `${store.logs.filter(log=>!cutoff || log.date<=cutoff).length} 篇备考日记`;
  if(id==='exam') return `${store.examDate} 初试`;
  return '';
}

function showHover(id,point) {
  const tip=$('world-tip');
  const record=byTarget?.get(id);
  if(state==='map' && mapMode==='study' && store && atlasPreview.show(id,record,physicalNames[id])) {
    tip.hidden=true;
    return;
  }
  const name=places.get(id)?.name || (record && workTitle(record));
  const dateTip=journal?.hover(id,tip);
  tip.hidden=!(name || dateTip) || !store;
  if(tip.hidden)return;
  const x=Math.max(8,Math.min(point.x+15,innerWidth-264));
  const y=Math.max(62,Math.min(point.y+13,innerHeight-105));
  tip.style.transform=`translate3d(${x}px,${y}px,0)`;
  if(dateTip)return;
  tip.replaceChildren(el('strong',name),el('div',describe(id)));
}

function address(id) {
  if(id==='home') return '';
  if(id==='map') return '#star-chart';
  return byTarget.has(id) ? `#${id}` : `#orbit/${id}`;
}

function filterSpace() {
  const subject=places.get(state)?.subject || byTarget.get(state)?.subject;
  const scope=scopes.get(subject);
  const map=state==='map';
  const filteredMap=map && Boolean(mapScope.subject || mapScope.kind);
  const mapRecords=filteredMap ? store.practices.filter((record)=>hasWaypoint(record) && matches(record,mapScope)) : store.practices;
  const ids=filteredMap ? new Set(mapRecords.map(({id})=>id))
    : scope ? new Set(store.practices.filter((record)=>matches(record,{...scope,subject})).map(({id})=>id)) : null;
  graphics?.filter(cutoff,scope?.series || '',ids);
  const showStudy=localStudy;
  const visible=map ? mapMode==='study' : Boolean(subject && (showStudy || scoresVisible || cutoff));
  graphics?.studyMarkers(visible);
  const compare=scoresVisible && Boolean(places.get(state)?.subject);
  const cohorts=compare ? observationGroups(subject,ids) : [];
  const series=$('score-series');
  const comparable=cohorts.find(({group})=>group===scoreChoices.get(subject)) ?? cohorts[0];
  series.hidden=!cohorts.length;
  if(cohorts.length) {
    series.replaceChildren(...cohorts.map(({group,label,count})=>{
      const option=el('option',`${label} · ${count} 条`);
      option.value=group;
      return option;
    }));
    series.value=comparable.group;
    series.onchange=()=>{scoreChoices.set(subject,series.value);filterSpace();};
  }
  graphics?.scoreGroup(comparable?.group);
  $('score-key').hidden=!compare;
  if(compare) $('score-key').textContent=comparable
    ? '得分率从蓝色到金色对应 0–100%。灰色为其他记录。'
    : '当前筛选下没有两条以上同类同满分的练习。';
  const {total,mapped}=recordCounts(store.practices,cutoff);
  const visibleCount=filteredMap ? recordCounts(mapRecords,cutoff).mapped : mapped;
  if(map && mapMode==='study')atlasPreview.prepare(store,mapRecords,cutoff,places);
  else atlasPreview.clear();
  if(map&&mapMode==='study')for(const [id,label] of labels) {
    const subject=places.get(id).subject;
    if(subject)label.dataset.works=recordCounts(mapRecords.filter((record)=>record.subject===subject),cutoff).mapped;
    else if(id==='trail')label.dataset.works=store.trail.filter(({date})=>!cutoff || date<=cutoff).length;
    else if(id==='logs')label.dataset.works=store.logs.filter(({date})=>!cutoff || date<=cutoff).length;
  }
  $('chart-count').textContent=mapMode==='study' ? (filteredMap ? `筛选后 ${visibleCount} 条 · 共 ${mapped} 条可定位`
    : `${total} 条记录 · ${mapped} 条已定位`) : '太阳系';
  const mapFilters=$('map-filters');
  if(mapFilters)mapFilters.hidden=mapMode!=='study';
  $('local-study').setAttribute('aria-pressed',String(visible && !map));
  $('orbit-stories').hidden=Boolean(cutoff) || !graphics || state!=='english';
  $('observed-orbits').hidden=Boolean(cutoff) || !graphics || !places.get(state)?.subject;
  updateMapCaption();
  journal.show(state,cutoff);
  if(state==='logs'||state==='trail')$('brief-summary').textContent=describe(state);
  const place=places.get(state);
  if(place?.subject) {
    $('brief-summary').textContent=describe(state);
    const recent=subjectRecords(place.subject)[0];
    const button=$('brief-recent');
    button.hidden=!recent;
    if(recent) {
      const date=recent.examDate ? `作答 ${recent.examDate}` : recent.date ? `发布 ${recent.date}` : '';
      button.textContent=[`最近记录 ${workTitle(recent)}`,date].filter(Boolean).join(' · ');
      button.onclick=()=>showRecord(recent,true);
    }
    const body=observedNames[state];
    const distance=graphics?.distanceToSun(state);
    $('observed-distance-note').hidden=!Number.isFinite(distance);
    if(Number.isFinite(distance))$('observed-distance-note').textContent=`${body}距日 ${distance.toFixed(3)} AU · JPL 星历`;
  }
}

function updateMapCaption() {
  const date=orbitalDate || cutoff || beijingDay();
  const caption=mapMode==='exact' ? 'JPL 星历 · 同一尺度 · 光点辅助定位'
    : mapMode==='study' ? '示意布局 · 非等比' : 'JPL 星历 · 观测比例';
  $('chart-title').textContent=mapMode==='study' ? '学习星图' : '11408 星图';
  $('map-scale').textContent=cutoff ? `${date} · ${caption}` : caption;
  const clock=$('orbit-clock');
  clock.hidden=state!=='map' || target!=='map' || timeline?.open || !graphics;
  if(clock.hidden)return;
  const holder=mapMode==='study' ? $('chart-copy') : $('expedition');
  if(clock.parentElement!==holder)holder.append(clock);
  $('ephemeris-panel').hidden=mapMode!=='exact';
  $('orbit-date').dateTime=date;
  $('orbit-date').textContent=orbitalDate ? date.replaceAll('-','.') : '实时';
  $('orbit-date').title=orbitalDate ? '模拟公转日期 · 北京时间' : '当前时刻';
  $('orbit-date').setAttribute('aria-label',orbitalDate ? '模拟公转日期 '+date : '当前时刻');
  const button=$('orbit-play');
  const action=orbitalPlaying ? '暂停公转' : '播放公转';
  button.setAttribute('aria-pressed',String(orbitalPlaying));
  button.setAttribute('aria-label',action);
  button.title=action;
  button.textContent=orbitalPlaying ? `公转 · ${orbitRate} 天/秒` : orbitalDate ? '继续公转' : '演示公转';
  $('orbit-reset').hidden=orbitalPlaying || !orbitalDate;
  if(mapMode==='exact')updateEphemeris();
}

function updateEphemeris() {
  const panel=$('ephemeris-panel');
  if(!panel.open || $('orbit-clock').hidden)return;
  const snapshot=graphics?.ephemeris();
  if(!snapshot)return;
  const iso=new Date(snapshot.stamp*1000).toISOString();
  const time=$('ephemeris-time');
  time.dateTime=iso;
  time.textContent=iso.slice(0,16).replace('T',' ')+' UTC';
  for(const {id,distance} of snapshot.objects) {
    let field=ephemerisFields.get(id);
    if(!field) {
      field=el('dd');
      const label=el('dt');
      const button=el('button',physicalNames[id],'table-record');
      button.type='button';
      button.setAttribute('aria-label',`观测${physicalNames[id]}`);
      button.onclick=()=>fly(id);
      label.append(button);
      const item=el('div');
      item.append(label,field);
      $('ephemeris-distances').append(item);
      ephemerisFields.set(id,field);
    }
    field.textContent=distance.toFixed(4)+' AU';
  }
  $('ephemeris-source').textContent=snapshot.objects.every(({horizons})=>horizons)
    ? 'JPL Horizons 位置与速度样本插值'
    : '已超出数值样本范围，使用 JPL 平均轨道根数近似';
}

function showCinemaControls(id) {
  $('cinema-dock').hidden=!graphics || mapMode!=='cinema' || (id!=='map' && !physicalNames[id]);
  for(const button of $('cinema-targets').querySelectorAll('[data-scene-view]')) {
    button.setAttribute('aria-pressed',String(button.dataset.sceneView===id));
  }
}

function setQuietObservation(value) {
  quietObservation=value;
  document.body.toggleAttribute('data-quiet-observation',value);
  $('exit-observation').hidden=!value;
  if(value)$('sky').focus({preventScroll:true});
  else if(!$('orbital-pass').hidden)$('pass-quiet').focus({preventScroll:true});
  else if(state==='home')$('hide-instruments').focus({preventScroll:true});
  else if(!$('cinema-dock').hidden)$('quiet-observation').focus({preventScroll:true});
}

function setMapMode(value) {
  if(mapMode===value) {
    if(state==='map' && target==='map' && graphics?.stats().flying)graphics.skip();
    return;
  }
  mapMode=value;
  document.body.dataset.mapMode=value;
  if(value!=='study' && timeline.open)timeline.close();
  for(const [name,id] of [['study','study-view'],['cinema','cinema-view'],['exact','scale-view']]) {
    $(id).setAttribute('aria-pressed',String(name===value));
  }
  $('world-tip').hidden=true;
  const reset=$('reset-view');
  if(state==='map')reset.textContent='跳过航行';
  graphics?.mapMode(value,()=>{reset.textContent='恢复总览';});
  for(const [id,label] of labels)label.textContent=value==='study' ? places.get(id).name : physicalNames[id] || places.get(id).name;
  showCinemaControls(state);
  filterSpace();
}

function observationGroups(subject,ids) {
  const counts=new Map();
  for (const record of store.practices) {
    if (record.subject!==subject || record.score==null || !record.max ||
      !['真题','模拟题'].includes(record.kind) || (ids && !ids.has(record.id)) ||
      (cutoff && (!workDate(record)||workDate(record)>cutoff))) continue;
    const details=record.group.split(' · ').slice(1,-1).filter((part)=>part!==record.orbitGroup);
    const names=[record.orbitGroup,...new Set(details)];
    const entry=counts.get(record.group) || {group:record.group,label:`${names.join(' · ')} / ${record.max} 分制`,count:0};
    entry.count++;
    counts.set(record.group,entry);
  }
  return [...counts.values()].filter(({count})=>count>=2);
}

function updateDestinations() {
  const drawer=$('destinations');
  drawer.hidden=!places.get(state)?.subject && state!=='map';
  if(drawer.hidden) {
    drawer.open=false;
    return;
  }
  const subject=places.get(state)?.subject;
  $('destinations-title').textContent=subject ? '查找考试记录' : '航行目录';
  if(drawerContext===state && drawer.open) return;
  drawerContext=state;
  const list=$('planet-jump');
  list.replaceChildren();
  if(state==='map') {
    const filters=el('div','','map-filters');filters.id='map-filters';
    const filterSelect=(field,label,options)=>{
      const select=el('select');select.setAttribute('aria-label',label);
      for(const name of ['',...options]) {
        const option=el('option',name || label);option.value=name;select.append(option);
      }
      select.value=mapScope[field];
      select.onchange=()=>{mapScope[field]=select.value;filterSpace();};
      return select;
    };
    const subjects=filterSelect('subject','所有星图科目',store.subjects);
    const kinds=filterSelect('kind','所有星图记录类型',[...new Set(store.practices.filter(hasWaypoint).map(({kind})=>kind))]);
    const reset=el('button','清除星图筛选','quiet');reset.type='button';
    reset.onclick=()=>{subjects.value=kinds.value=mapScope.subject=mapScope.kind='';filterSpace();};
    filters.append(subjects,kinds,reset);
    filters.hidden=mapMode!=='study';
    list.append(filters);
    for(const [id,place] of places) {
      const navigation=el('button',place.name,'destination');
      navigation.type='button';navigation.onclick=()=>fly(id);
      list.append(navigation);
    }
    return;
  }
  const entries=store.practices.filter((record)=>record.subject===subject);
  const series=el('select');series.setAttribute('aria-label','天体系列');
  const first=el('option','全部系列');first.value='';
  series.append(first);
  for(const name of [...new Set(entries.map((record)=>record.orbitGroup))].sort((a,b)=>a.localeCompare(b,'zh'))) {
    series.append(el('option',name));
  }
  series.value=scopes.get(subject)?.series || '';
  const search=el('input');search.type='search';search.placeholder='试卷名或年份';search.setAttribute('aria-label','查找考试记录');
  const advanced=el('details','','orbit-filters');
  const year=el('select');year.setAttribute('aria-label','天体试卷年份');
  const allYears=el('option','所有试卷年份');allYears.value='';year.append(allYears);
  for(const value of [...new Set(entries.map((record)=>record.year).filter(Boolean))].sort((a,b)=>b-a)) year.append(el('option',String(value)));
  const day=el('input');day.type='date';day.setAttribute('aria-label','天体记录日期');
  const minimum=el('input');minimum.type='number';minimum.step='any';minimum.placeholder='最低原始分';minimum.setAttribute('aria-label','天体最低原始分');
  advanced.append(el('summary','按日期、年份或成绩筛选'),year,day,minimum);
  const saved=scopes.get(subject) || {};
  search.value=saved.term || ''; year.value=saved.year || ''; day.value=saved.date || ''; minimum.value=saved.minimum ?? '';
  advanced.open=Boolean(year.value || day.value || minimum.value);
  const results=el('div','','orbit-works');
  const count=el('p','','metadata');
  const more=el('button','更多天体','quiet');more.type='button';
  list.append(series,search,advanced,count,results,more);
  let limit=30;
  function render() {
    const scope={series:series.value,year:year.value,date:day.value,minimum:minimum.value,term:search.value.trim().toLowerCase()};
    scopes.set(subject,scope);
    const filtered=entries.filter((record)=>matches(record,scope) && (!cutoff || (workDate(record) && workDate(record)<=cutoff)));
    results.replaceChildren();
    for (const record of filtered.slice(0,limit)) {
      const button=el('button',workTitle(record),'destination');
      button.type='button';button.dataset.record=record.id;
      button.append(el('span',score(record),'metadata'));
      button.onclick=()=>fly(workTarget(record.id));
      results.append(button);
    }
    count.textContent=`${filtered.length} 篇记录`;
    more.hidden=filtered.length<=limit;
    filterSpace();
  }
  function update() { limit=30;render(); }
  for(const input of [series,search,year,day,minimum]) input.addEventListener(input===search||input===minimum?'input':'change',update);
  more.onclick=()=>{ limit+=30;render(); };
  list.onseek=render;
  render();
}

function applyState(id) {
  if(quietObservation && mapMode!=='cinema' && id!=='home')setQuietObservation(false);
  state=id;
  document.body.dataset.place=id;
  const record=byTarget.get(id);
  const place=places.get(id);
  document.body.dataset.scene=record ? 'record' : id==='home'||id==='map' ? id : 'orbit';
  $('hero').hidden=id!=='home';
  $('chart-copy').hidden=id!=='map';
  showCinemaControls(id);
  const navigation=document.querySelector('nav [data-flight="map"]');
  if(id==='home')navigation.removeAttribute('aria-current');
  else navigation.setAttribute('aria-current','page');
  $('brief').hidden=!record && !place;
  $('reset-view').hidden=id!=='map'||!graphics;
  $('map-modes').hidden=id!=='map'||!graphics;
  $('skip-flight').hidden=true;
  $('reset-view').textContent='恢复总览';
  $('observation').hidden=!graphics || !place?.subject;
  $('solar-view').hidden=!graphics || id!=='exam';
  $('world-tip').hidden=true;
  $('live-view').hidden=!liveObservations.has(id);
  $('live-view').onclick=()=>liveObservations.show(id,graphics?.projectionDate(id));
  $('observed-orbits').open=false;
  renderObserved();
  status.textContent=id==='home' ? '地球 · 近地晨昏线' : id==='map'
    ? '拖动环绕 · 缩放 · 点选天体' : id==='trail' ? '地球公转 · 选取打卡日' : record ? (learningRecord(record) ? '学习航标' : '考试记录') : `已到达 ${place.name}`;
  const context=$('brief-context');
  $('brief-recent').hidden=true;
  $('brief-scores').hidden=!place?.subject;
  $('brief-scores').onclick=place?.subject ? ()=>archive.open('scores',place.subject) : null;
  context.hidden=!record;
  if(record || place) {
    const cinematic=mapMode==='cinema' && physicalNames[id];
    $('brief-tag').textContent=record ? `${record.subject} / ${record.orbitGroup}`
      : id==='exam' ? '太阳 · 日冕增强示意' : id==='trail' ? '地球公转 · JPL 星历 · 天体放大'
      : cinematic ? place.subject : place.tag;
    $('brief-title').textContent=record ? workTitle(record) : cinematic || place.subject || place.title || (id==='exam' ? '初试' : place.tag);
    $('brief-summary').textContent=describe(id);
    if(record) {
      context.textContent=[!record.examDate && !learningRecord(record) ? '作答日期未记录' : '',
        record.time!=null ? `用时 ${record.time} 分钟` : ''].filter(Boolean).join(' · ');
    }
    $('brief-records').textContent=record ? (learningRecord(record) ? '打开学习档案' : '打开考试档案') : id==='trail' ? '查看完整打卡' : id==='logs'
      ? '全部航行日志' : id==='exam' ? '查看初试任务' : '查看学习档案';
    $('back-flight').textContent=record ? `返回${record.subject}` : '返回星图';
    $('back-flight').onclick=()=>fly(record ? subjectOrbits.get(record.subject) : 'map');
    $('brief-records').onclick=()=>{
      if(record) showRecord(record,true);
      else if(id==='exam') archive.mission();
      else archive.open(id==='trail' ? 'trail' : id==='logs' ? 'logs' : 'practice',place.subject);
    };
  }
  $('announce').textContent=status.textContent;
  updateDestinations();
  filterSpace();
}

function fly(id,{writeHistory=true,onArrival}={}) {
  if(journal?.select(id))return;
  if(!store || (id!=='home' && id!=='map' && !places.has(id) && !byTarget.has(id)))return;
  if(id!=='map'){orbitalPlaying=false;orbitalDate='';}
  const record=byTarget.get(id);
  if (record && cutoff && (!workDate(record) || workDate(record)>cutoff)) timeline.close();
  if (record && !matches(record,scopes.get(record.subject) || {})) scopes.delete(record.subject);
  if (writeHistory && location.hash!==address(id)) history.pushState(null,'',location.pathname+location.search+address(id));
  atlasPreview.clear();
  const token=++pending;
  target=id;
  const arrived=()=>{
    if(token!==pending)return;
    applyState(id);
    onArrival?.();
  };
  if(!graphics){arrived();return;}
  if(state!==id || graphics.stats().flying){
    document.body.dataset.scene='flight';
    $('hero').hidden=true;
    $('chart-copy').hidden=true;
    $('cinema-dock').hidden=true;
    $('brief').hidden=true;
    $('destinations').hidden=true;
    $('orbit-clock').hidden=true;
    $('observed-orbits').hidden=true;
    $('destinations').open=false;
    $('reset-view').hidden=true;
    $('map-modes').hidden=true;
    $('skip-flight').hidden=false;
    $('world-tip').hidden=true;
    $('observation').hidden=true;
    $('solar-view').hidden=true;
    status.textContent=id==='home'?'返回起航点':id==='map'?'进入星图':`飞往 ${record ? workTitle(record) : places.get(id)?.name}`;
    $('announce').textContent=status.textContent;
  }
  if(id==='trail')journal.show(id,cutoff);
  graphics.flyTo(id,arrived);
}

function showRecord(record,writeHistory,fromBrowse=false) {
  const hash=`#record/${record.id}`;
  if (writeHistory && location.hash!==hash) {
    if(location.hash.startsWith('#record/') && archive.dialog.open && archive.dialog.dataset.view==='work') {
      history.replaceState(history.state,'',hash);
    } else {
      recordCloseHash=location.hash;
      history.pushState({inlineRecord:archive.dialog.open || !byTarget.has(state),archiveBrowse:fromBrowse},'',hash);
    }
  }
  timeline.pause();
  archive.openRecord(record,fromBrowse);
}

function locationTarget() {
  const hash=location.hash.slice(1);
  const record=hash.startsWith('record/') ? store.practices.find((item)=>item.id===hash.slice(7)) : null;
  const id=record ? workTarget(record.id) :
    hash==='star-chart' ? 'map' : hash.startsWith('orbit/') ? hash.slice(6) : hash.startsWith('work/') ? hash : 'home';
  return {id,record};
}

function followLocation() {
  const {id,record}=locationTarget();
  if(!record && location.hash===recordCloseHash && archive.restoreBrowse())return;
  if(record && history.state?.inlineRecord && archive.dialog.open) {
    showRecord(record,false,true);
    return;
  }
  if(archive.dialog.open) archive.dialog.close();
  if(record) {
    recordCloseHash=byTarget.has(id) ? `#${id}` : '';
    if(byTarget.has(id)) fly(id,{writeHistory:false,onArrival:()=>showRecord(record,false)});
    else showRecord(record,false);
  } else fly(id,{writeHistory:false});
}

for(const [id,place] of places){
  const label=el('button',place.name,'world-label');
  label.type='button'; label.hidden=true;label.dataset.world=id;
  label.dataset.atlas={english:'Earth',math:'Mercury',politics:'Mars',computing:'Saturn',
    exam:'Sun',trail:'Track',logs:'Journal'}[id];
  if(place.subject)label.dataset.subject=place.subject;
  label.onclick=()=>fly(id);
  label.onpointerenter=(event)=>{
    if(event.pointerType==='touch')return;
    graphics?.highlight(id);
    showHover(id,{x:event.clientX,y:event.clientY});
  };
  const clearLabel=()=>{graphics?.highlight(null);showHover(null);};
  label.onpointerleave=clearLabel;
  label.onfocus=()=>{
    if(!label.matches(':focus-visible'))return;
    const anchor=label.getBoundingClientRect();
    graphics?.highlight(id);
    showHover(id,{x:anchor.right,y:anchor.bottom});
  };
  label.onblur=clearLabel;
  $('world-labels').append(label);
  labels.set(id,label);
}

document.addEventListener('click',(event)=>{
  const flight=event.target.closest('[data-flight]');
  if(flight) {
    pendingArchive=null;
    whenReady(()=>fly(flight.dataset.flight));
  }
  const records=event.target.closest('[data-records]');
  if(records) {
    const open=()=>archive.open(records.dataset.records,'全部');
    if(location.hash)whenReady(open);
    else {
      pendingAction=null;
      if(archive)open();
      else pendingArchive=open;
    }
  }
});
$('history-toggle').onclick=()=>whenReady(()=>{
  if(timeline.open) {timeline.close();return;}
  setMapMode('study');
  timeline.show();
  if(target==='home') fly('map');
});
$('skip-flight').onclick=()=>graphics?.skip();
$('reset-view').onclick=()=>graphics?.stats().flying ? graphics.skip() : graphics?.reset();
$('scale-view').onclick=()=>setMapMode('exact');
$('cinema-view').onclick=()=>setMapMode('cinema');
$('study-view').onclick=()=>setMapMode('study');
$('cinema-targets').onclick=(event)=>{
  const button=event.target.closest('[data-scene-view]');
  if(!button)return;
  const id=button.dataset.sceneView;
  if(id===state)graphics?.reframe(id);
  else fly(id);
};
$('hide-instruments').onclick=()=>setQuietObservation(true);
$('quiet-observation').onclick=()=>setQuietObservation(true);
$('exit-observation').onclick=()=>setQuietObservation(false);
$('ephemeris-panel').addEventListener('toggle',updateEphemeris);
$('distance-rings').onchange=(event)=>graphics?.distanceRings(event.currentTarget.checked);
$('orbit-play').onclick=()=>graphics?.playOrbit(!orbitalPlaying);
$('orbit-reset').onclick=()=>graphics?.resetOrbit();
document.addEventListener('keydown',(event)=>{
  if(!archive || archive.dialog.open || $('live-observation').open)return;
  if(event.key==='Escape' && quietObservation) {
    setQuietObservation(false);
    return;
  }
  if(event.key==='Escape' && !$('orbital-pass').hidden) {
    graphics?.changePass('exit');
    return;
  }
  if(event.key==='Escape' && document.body.dataset.tracking && !$('observed-orbits').open) {
    event.preventDefault();
    trackNeighbor(document.body.dataset.tracking);
    return;
  }
  if(event.key==='Escape' && !['home','map'].includes(target)) {
    const record=byTarget.get(target);
    fly(record ? subjectOrbits.get(record.subject) : 'map');
  }
  if(event.key==='/' && !event.target.matches('input,select,textarea')) {
    event.preventDefault();
    archive.open('practice','全部');
    archive.content.querySelector('[type=search]')?.focus();
  }
});
$('cruise').onclick=()=>graphics?.toggleCruise();
for(const key of ['white','ultraviolet']) {
  $('solar-'+key).onclick=()=>{
    for(const name of ['white','ultraviolet'])$('solar-'+name).setAttribute('aria-pressed',String(key===name));
    graphics?.solarMode(key==='ultraviolet');
  };
}
const passTime=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,
});
const passPanel=$('orbital-pass');
let stories, passenger, syncMoon;
const crafts=[...$('orbit-stories').querySelectorAll('[data-craft]')];
function showMemory(id) {
  showStory(archive,stories,id,updateCaptions);
}
function updateCaptions() {
  const {day,pair}=stories;
  if(day) {
    $('station-day').textContent=day.date.slice(5).replace('-','.')+'　'+(day.log.poem || '航行日志');
    $('station-count').textContent=[...day.counts,day.records.length ? day.records.length+' 条记录' : ''].filter(Boolean).join(' · ');
  }
  if(pair) {
    $('hubble-year').textContent=pair.year+'阅读　'+pair.scope;
    $('hubble-result').textContent='一刷 '+pair.a+'/'+pair.total+'　→　二刷 '+pair.b+'/'+pair.total;
  }
  const note=$('pass-story');
  note.hidden=!passenger || !(passenger==='iss'?day:pair);
  if(!note.hidden)note.textContent=(passenger==='iss' ? $('station-day').textContent :
    $('hubble-year').textContent+'　'+$('hubble-result').textContent)+'　↗';
}
$('pass-story').onclick=()=>showMemory(passenger);
for(const craft of crafts) {
  const id=craft.dataset.craft;
  craft.querySelector('.craft-story').onclick=()=>showMemory(id);
  craft.querySelector('.craft-ride').onclick=()=>enterPass(id);
}
function enterPass(id) {
  if(!graphics?.board(id)) {
    renderObserved();
    $('pass-message').textContent='当前轨段已结束，等待下一次星历更新。';
    $('pass-message').hidden=false;
    $('observed-orbits').open=true;
    return;
  }
  $('pass-message').hidden=true;
  $('observed-orbits').open=false;
  $('destinations').open=false;
  $('sky').focus({preventScroll:true});
}
passPanel.onclick=event=>{
  const action=event.target.closest('[data-pass]')?.dataset.pass;
  if(action==='quiet')setQuietObservation(true);
  else if(action)graphics?.changePass(action);
};
function reportPass(data) {
  if(passenger!==data?.id){passenger=data?.id;updateCaptions();}
  passPanel.hidden=!data;
  document.body.toggleAttribute('data-pass-view',Boolean(data));
  if(!data) {
    if(quietObservation)setQuietObservation(false);
    renderObserved();
    return;
  }
  const format=(value,sides)=>Math.abs(value).toFixed(1)+'°'+sides[value<0?1:0];
  const live=data.mode==='live', dawn=data.mode==='sunrise';
  const phase=live ? '当前' : data.complete ? '模拟结束' : !data.playing ? '暂停'
    : (dawn?'日出 ':'飞行 ')+data.rate+'×';
  const position=format(data.latitude,'NS')+'　'+format(data.longitude,'EW');
  $('pass-name').textContent=data.name;
  $('pass-mode').textContent=data.source+(live?'　/　模拟视角':'　/　模拟飞行 · 参考云图');
  $('pass-position').textContent=position+'　'+Math.round(data.altitude)+' km　'+data.speed.toFixed(2)+' km/s';
  $('pass-time').textContent=phase+'　'+passTime.format(data.stamp*1000)+' 北京时间';
  $('pass-dawn').hidden=!live;
  $('pass-dawn').disabled=!data.canWatch;
  $('pass-dawn').textContent=data.canWatch?'看日出　'+orbitTime.format(new Date(data.sunrise*1000)).slice(-5):'本段未找到日出';
  $('pass-play').textContent=live?'加速飞行':data.playing?'暂停':'继续';
  $('pass-play').hidden=data.complete;
  $('pass-live').hidden=live;
}
$('track-back').onclick=()=>trackNeighbor(document.body.dataset.tracking);
function describeNeighbor(name,detail) {
  $('tracked-body').hidden=!name;
  $('brief').setAttribute('aria-labelledby',name?'tracked-name':'brief-title');
  if(!name)return;
  const subject=places.get(state)?.subject ?? '';
  $('tracked-type').textContent=subject+'　/　'+observedNames[state]+' · '+(document.body.dataset.tracking==='rover'?'地表驻点':'近轨追踪');
  $('tracked-name').textContent=name;
  if($('tracked-distance').textContent!==detail)$('tracked-distance').textContent=detail;
}
function trackNeighbor(id) {
  if(!graphics)return;
  if(id==='rover') {graphics.focusRover();$('sky').focus({preventScroll:true});return;}
  const focused=graphics.trackObserved(id);
  for(const button of $('observed-list').querySelectorAll('[data-track]')) {
    button.setAttribute('aria-pressed',String(focused && button.dataset.track===id));
  }
  if(!$('observed-orbits').open)$('sky').focus({preventScroll:true});
}
function renderObserved() {
  const list=$('observed-list');
  list.replaceChildren();
  const options=graphics?.observedOptions(state) ?? [];
  for(const craft of crafts) {
    const id=craft.dataset.craft;
    craft.hidden=!(id==='iss'?stories.day:stories.pair);
    craft.querySelector('.craft-ride').hidden=!options.some(row=>row.id===id);
  }
  $('pass-message').hidden=true;
  if(!options.length)list.append(el('p','正在读取或等待当前时刻的轨道数据。'));
  for(const {id,name} of options) {
    const button=el('button',name,'quiet');
    button.type='button';
    button.dataset.track=id;
    button.setAttribute('aria-pressed',String(document.body.dataset.tracking===id));
    button.onclick=()=>trackNeighbor(id);
    if(id==='iss' || id==='hubble') {
      const row=el('div',null,'observatory-row');
      const enter=el('button','随轨飞行','quiet');
      enter.type='button';
      enter.dataset.board=id;
      enter.setAttribute('aria-label','随'+name+'飞行');
      enter.onclick=()=>enterPass(id);
      row.append(button,enter);
      list.append(row);
    } else list.append(button);
  }
  renderRover();
}
function renderRover() {
  const site=graphics?.roverSite();
  const button=$('mars-site');
  const info=$('mars-site-info');
  button.hidden=state!=='politics' || !site;
  const active=Boolean(!button.hidden && site.active);
  button.setAttribute('aria-pressed',String(active));
  if(active)document.body.dataset.tracking='rover';
  else if(document.body.dataset.tracking==='rover')delete document.body.dataset.tracking;
  info.hidden=!active;
  $('observed-spacing').hidden=active;
  $('observed-spacing-note').hidden=active;
  if(active) {
    describeNeighbor('毅力号','火星日 '+site.sol+' · '+site.latitude.toFixed(4)+'° N　'+site.longitude.toFixed(4)+'° E');
    info.querySelector('span').textContent='公开驻点 · 火星日 '+site.sol;
    info.querySelector('.mars-coordinates').textContent=site.latitude.toFixed(4)+'° N · '+site.longitude.toFixed(4)+'° E';
  }
}
$('mars-site').onclick=()=>graphics?.focusRover();
function updateObservedClock(clock) {
  if(!clock)delete document.body.dataset.tracking;
  else if(document.body.dataset.tracking!==clock.id)document.body.dataset.tracking=clock.id;
  syncMoon?.update(clock);
  $('observed-clock').hidden=!clock || clock.memory;
  if(!clock){describeNeighbor(null);return;}
  const separation='距'+observedNames[state]+'中心 '+distanceText.format(clock.distance)+' 公里';
  const detail=clock.id==='moon' && clock.phase!=null ? '地心视角亮面 '+(clock.phase*100).toFixed(1)+'%' :
    clock.speed!=null ? '相对速度 '+clock.speed.toFixed(2)+' km/s' : '';
  describeNeighbor(clock.name,[separation,detail].filter(Boolean).join(' · '));
  const playing=Boolean(clock.playing);
  const recorded=clock.stamp!=null;
  const complete=recorded && clock.stamp>=clock.end;
  const play=$('observed-play');
  play.textContent=playing ? '暂停轨迹' : '播放轨迹';
  play.setAttribute('aria-pressed',String(playing));
  play.disabled=complete;
  $('observed-reset').hidden=!recorded;
  $('observed-ground').hidden=!clock.earthSatellite;
  $('observed-ground').setAttribute('aria-pressed',String(clock.groundTrack));
  const rate=clock.rate%3600===0 ? '1 秒模拟 '+clock.rate/3600+' 小时' : '1 秒模拟 '+clock.rate/60+' 分钟';
  const time=recorded ? ' · 北京时间 '+orbitTime.format(new Date(clock.stamp*1000)) : '';
  $('observed-time').textContent=rate+time+(complete ? ' · 已到星历段末尾' : '');
  $('observed-distance').textContent=clock.distance>0 ? '距主行星中心 '+distanceText.format(clock.distance)+' 公里' : '';
}
$('observed-play').onclick=()=>graphics?.playObserved();
$('observed-reset').onclick=()=>graphics?.resetObserved();
$('observed-ground').onclick=()=>graphics?.groundTrack();
$('observed-spacing').onclick=(event)=>{
  const button=event.currentTarget;
  const exact=button.getAttribute('aria-pressed')!=='true';
  button.setAttribute('aria-pressed',String(exact));
  graphics?.physicalSpacing(exact);
};
function toggleStudy() {
  const show=!localStudy && !scoresVisible;
  localStudy=show;
  if(!show) {
    scoresVisible=false;
    $('score-view').setAttribute('aria-pressed','false');
  }
  filterSpace();
}
$('local-study').onclick=toggleStudy;
$('score-view').onclick=()=>{
  scoresVisible=!scoresVisible;
  $('score-view').setAttribute('aria-pressed',String(scoresVisible));
  filterSpace();
};

function showFallback(){
  if(!passPanel.hidden)reportPass(null);
  if(quietObservation)setQuietObservation(false);
  $('fallback').hidden=false;
  $('sky').hidden=true;
  $('world-labels').hidden=true;
  $('cruise').hidden=true;
  $('hide-instruments').hidden=true;
  $('vantage').hidden=true;
  if(graphics)graphics.dispose();
  graphics=null;
  applyState(target);
}

async function run() {
  if(location.hash==='#forecast') {
    location.replace('./forecast.html');
    return;
  }
  const startup=prepareGraphics();
  const loading=fetch('./archive.json').then((response)=>{
    if(!response.ok)throw new Error('Failed to load public archive');
    return response.json();
  });
  const engine=import('./space/scene.js').catch(()=>null);
  store=await loading;
  stories=orbitStories(store);
  updateCaptions();
  byTarget=new Map(store.practices.filter(hasWaypoint).map((record)=>[workTarget(record.id),record]));
  archive=new Archive(store,{
    onVisibility(paused,detail){
      $('records-entry').setAttribute('aria-expanded',String(paused));
      timeline.suspend(paused);
      if(paused)graphics?.pauseObserved();
      graphics?.inspect(Boolean(detail));
      graphics?.pause(paused&&!detail);
      if(!paused && !archive.dialog.open && location.hash.startsWith('#record/')) {
        history.replaceState(null,'',location.pathname+location.search+recordCloseHash);
      }
    },
    onLocate:(record)=>whenReady(()=>fly(workTarget(record.id))),
    onRecord:(record,fromBrowse)=>showRecord(record,true,fromBrowse),
    onBack(){
      if(history.state?.archiveBrowse)history.back();
      else if(archive.restoreBrowse())history.replaceState(null,'',location.pathname+location.search+recordCloseHash);
    },
  });
  syncMoon=moonJournal(store.logs,date=>archive.open('logs','全部',{date}),
    (stamp,times)=>graphics?.lunarDate(stamp,times),times=>graphics?.lunarPhases(times),
    select=>{
      if(!graphics)return;
      if(timeline.open)timeline.close();
      fly('english',{onArrival(){
        // A skipped flight can arrive before the next frame projects the Moon.
        const token=pending;
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if(token!==pending || !graphics || target!=='english')return;
          trackNeighbor('moon');
          if(document.body.dataset.tracking==='moon')select();
        }));
      }});
    });
  journal=new Journal(store,archive,(index,count)=>graphics?.trailDate(index,count),date=>syncMoon.showDate(date));
  timeline=new Timeline(store,(day)=>{
    cutoff=day;filterSpace();
    const selected=byTarget.get(target);
    if(day && selected && (!workDate(selected) || day<workDate(selected))) fly(subjectOrbits.get(selected.subject));
    if(places.get(state)?.subject) $('planet-jump').onseek?.();
  },(record)=>showRecord(record,true),(kind,date)=>archive.open(kind,'全部',{date}));
  const updateCountdown=()=>{
    const days=daysBetween(beijingDay(),store.examDate);
    $('days').textContent=String(Math.abs(days));
    $('days-label').textContent=days>0 ? '天后初试' : days===0 ? '初试首日' : '天前初试';
  };
  updateCountdown();
  const countdownTimer=setInterval(updateCountdown,30000);
  window.addEventListener('pagehide',event=>{if(!event.persisted)clearInterval(countdownTimer);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateCountdown();});
  $('exam-date').dateTime=store.examDate;
  $('exam-date').textContent=store.examDate.replaceAll('-','.');
  applyState('home');
  pendingArchive?.();
  pendingArchive=null;
  const [module]=await Promise.all([engine,startup.ready]);
  if(module) {
    const {id}=locationTarget();
    const priority=subjectOrbits.get(byTarget.get(id)?.subject) ?? (places.has(id)||id==='map' ? id : 'home');
    graphics=module.startSpace({
      canvas:$('sky'),portraits:$('orbit-stories'),finder:$('sky-neighbors'),onTrack:trackNeighbor,labels,checkins:store.trail,records:store.practices,epoch:store.examDate,priority,onSelect:fly,
      onHover:showHover,
      onMonths:months=>journal.project(months),
      onSolar(date,ultraviolet) {
        const channel=ultraviolet ? 'AIA · 伪彩色' : 'HMI · 光球';
        $('solar-source').textContent=date ? `向地侧 SDO / ${channel} · ${orbitTime.format(new Date(date))} 北京时间`
          : ultraviolet ? '历史极紫外图 · 伪彩色' : '光球示意 · 历史活动分布';
      },
      onReady(){
        document.body.dataset.engine='ready';
        $('hide-instruments').hidden=false;
      },
      onVantage(lat,lon,height) {
        const format=(angle,sides)=>Math.abs(angle).toFixed(1)+'°'+sides[angle<0?1:0];
        const field=$('vantage');
        field.hidden=false;
        field.textContent=`${format(lat,'NS')}  ${format(lon,'EW')}  /  ${Math.round(height)} km`;
        field.title='模拟机位的星下点坐标与距参考球面高度，拖动地平线改变机位';
      },
      onCruise(value){
        const control=$('cruise');
        control.hidden=false;
        control.setAttribute('aria-pressed',String(value));
        control.textContent=value ? '暂停巡航' : '开启巡航';
      },
      onLost:showFallback,
      onSkyDate(date,playing){orbitalDate=date;orbitalPlaying=playing;updateMapCaption();},
      onObserved:renderObserved,
      onObservedClock:updateObservedClock,
      onPass:reportPass,
      onRover:renderRover,
    });
  }
  startup.release();
  if(!graphics)showFallback();
  // A reader may have already opened the archive while the GPU was
  // starting. Preserve the dialog, its filters and its place in history.
  if(archive.dialog.open) {
    const detail=archive.dialog.dataset.view==='work';
    graphics?.inspect(detail);
    graphics?.pause(!detail);
  } else followLocation();
  addEventListener('popstate',followLocation);
  document.body.dataset.ready='true';
  window.odysseyDiagnostics=(options)=>graphics?.stats(options) ?? {fallback:true};
  pendingAction?.();
  pendingAction=null;
}

const ephemerisClock=setInterval(updateEphemeris,1100);
window.addEventListener('pagehide',(event)=>{
  if(event.persisted)return;
  clearInterval(ephemerisClock);
  graphics?.dispose();
});
run().catch((error)=>{
  console.error(error);
  $('fallback').hidden=false;
  $('fallback').replaceChildren(el('span','数据暂时无法加载。'),Object.assign(el('a','打开 GitHub 仓库'),{href:'https://github.com/Wayless2025/kaoyan-study-journey'}));
});
