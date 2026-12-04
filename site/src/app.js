import { Archive } from './archive.js';
import { el, beijingDay, daysBetween, score } from './dom.js';

const $=(id)=>document.getElementById(id);
const places=new Map([
  ['english',{name:'英语一',tag:'近地轨道',subject:'英语一'}],
  ['politics',{name:'政治',tag:'红砂航区',subject:'政治'}],
  ['math',{name:'数学',tag:'陨石高原',subject:'数学'}],
  ['computing',{name:'408',tag:'环面观测站',subject:'408'}],
  ['exam',{name:'初试',tag:'航行终点'}],
  ['trail',{name:'航迹',tag:'背诵打卡'}],
  ['logs',{name:'日志',tag:'备考日记'}],
]);
const labels=new Map();
const status=$('view-status');
const modes=['auto','low','high'];
let mode='auto';
let graphics=null;
let state='home';
let pending=0;
let store;
let archive;

function mostRecent(place) {
  return store?.practices.find((item)=>item.subject===place.subject && item.score!==null);
}
function describe(id) {
  const place=places.get(id);
  if(place?.subject) {
    const recent=mostRecent(place);
    const lead=`${store.counts[place.subject]} 篇归档练习`;
    return recent ? `${lead} · 最近 ${score(recent)}` : lead;
  }
  if(id==='trail') return `${store.trail.length} 个打卡日 · ${store.checkinImageCount} 张图片`;
  if(id==='logs') return `${store.logs.length} 篇考前日记`;
  if(id==='exam') return '2026 年 12 月 19 日初试';
  return '';
}

function showHover(id,point) {
  const tip=$('world-tip');
  tip.hidden=!id || !store;
  if(tip.hidden)return;
  const x=Math.max(10,Math.min(point.x+16,innerWidth-255));
  const y=Math.max(65,Math.min(point.y+12,innerHeight-115));
  tip.style.transform=`translate3d(${x}px,${y}px,0)`;
  tip.style.left='0';tip.style.top='0';
  tip.replaceChildren(el('strong',places.get(id).name),el('div',describe(id)));
}

function applyState(id) {
  state=id;
  document.body.dataset.scene=id==='home'||id==='map' ? id : 'orbit';
  $('hero').hidden=id!=='home';
  $('chart-copy').hidden=id!=='map';
  $('brief').hidden=!places.has(id);
  $('planet-jump').hidden=id!=='map';
  $('reset-view').hidden=id!=='map'||!graphics;
  $('skip-flight').hidden=true;
  $('world-tip').hidden=true;
  status.textContent=id==='home' ? '起航点' : id==='map'
    ? '拖动环绕 · 滚轮或双指缩放 · 点选天体' : `已到达 ${places.get(id).name}`;
  if(places.has(id)) {
    const place=places.get(id);
    $('brief-tag').textContent=place.tag;
    $('brief-title').textContent=place.subject || (id==='exam' ? '初试' : place.tag);
    $('brief-summary').textContent=describe(id);
    $('brief-records').textContent=id==='trail'?'查看完整打卡':id==='logs'?'展开航行日志':id==='exam'?'回看考前日记':'查看观测数据';
    $('brief-records').onclick=()=>archive.open(id==='trail'?'trail':id==='logs'||id==='exam'?'logs':'scores',place.subject);
  }
  $('announce').textContent=status.textContent;
  const hash=id==='home'?'':id==='map'?'#star-chart':`#orbit/${id}`;
  if(location.hash!==hash)history.replaceState(null,'',location.pathname+location.search+hash);
}

function fly(id) {
  if(!store || (id!=='home' && id!=='map' && !places.has(id)))return;
  const number=++pending;
  if(!graphics){applyState(id);return;}
  if(state!==id || graphics.stats().flying){
    document.body.dataset.scene='flight';
    $('hero').hidden=true;
    $('chart-copy').hidden=true;
    $('brief').hidden=true;
    $('planet-jump').hidden=true;
    $('reset-view').hidden=true;
    $('skip-flight').hidden=false;
    $('world-tip').hidden=true;
    status.textContent=id==='home'?'返回起航点':id==='map'?'进入星图':`飞往 ${places.get(id).name}`;
  }
  graphics.flyTo(id,()=>{if(number===pending)applyState(id);});
}

for(const [id,place] of places){
  const label=el('button',place.name,'world-label');
  label.type='button';
  label.hidden=true;
  label.onclick=()=>fly(id);
  label.onpointerenter=(event)=>showHover(id,{x:event.clientX,y:event.clientY});
  label.onpointerleave=()=>showHover(null);
  $('world-labels').append(label);
  labels.set(id,label);
  const jump=el('button',place.name);
  jump.type='button';
  jump.onclick=()=>fly(id);
  $('planet-jump').append(jump);
}

document.addEventListener('click',(event)=>{
  const flight=event.target.closest('[data-flight]');
  if(flight)fly(flight.dataset.flight);
  const records=event.target.closest('[data-records]');
  if(records)archive?.open(records.dataset.records,'全部');
});
$('skip-flight').onclick=()=>graphics?.skip();
$('reset-view').onclick=()=>graphics?.reset();
document.addEventListener('keydown',(event)=>{
  if(event.key==='Escape' && !archive?.dialog.open && !['home','map'].includes(state))fly('map');
});
$('quality').onclick=()=>{
  mode=modes[(modes.indexOf(mode)+1)%modes.length];
  graphics?.setQuality(mode);
};

function showFallback(){
  $('fallback').hidden=false;
  $('sky').hidden=true;
  $('world-labels').hidden=true;
  $('quality').hidden=true;
  if(graphics)graphics.dispose();
  graphics=null;
  applyState(state);
}

async function run() {
  // 数据入口先可用，三维模块在独立的浏览器块中加载。
  const loading=fetch('./archive.json').then((response)=>{
    if(!response.ok)throw new Error('Failed to load public archive');
    return response.json();
  });
  const engine=import('./space/scene.js').catch(()=>null);
  store=await loading;
  archive=new Archive(store,(paused)=>graphics?.pause(paused));
  const days=daysBetween(beijingDay(),store.examDate);
  $('days').textContent=Math.max(0,days);
  if(days<=0)$('days-label').textContent=days===0?'初试今天开始':'初试已开始';
  const hash=location.hash;
  applyState('home');
  const module=await engine;
  if(module) {
    graphics=module.startSpace({
      canvas:$('sky'),labels,checkins:store.trail,onSelect:fly,
      onHover:showHover,
      onReady(){document.body.dataset.engine='ready';},
      onQuality(setting,tier){$('quality-value').textContent=setting==='auto'?['自动 · 省电','自动 · 均衡','自动'][tier]:setting==='low'?'省电':'高';},
      onLost:showFallback,
    });
  }
  if(!graphics) showFallback();
  if(hash==='#star-chart')fly('map');
  else if(hash.startsWith('#orbit/'))fly(hash.slice(7));
  document.body.dataset.ready='true';
  window.odysseyDiagnostics=()=>graphics?.stats() ?? {fallback:true};
}

window.addEventListener('pagehide',(event)=>{
  if(!event.persisted)graphics?.dispose();
});
run().catch(()=>{
  $('fallback').hidden=false;
  $('fallback').replaceChildren(el('span','数据暂时无法加载。'),Object.assign(el('a','打开 GitHub 仓库'),{href:'https://github.com/Wayless2025/kaoyan-study-journey'}));
});
