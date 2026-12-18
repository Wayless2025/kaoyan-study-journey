// Study date and archive timestamp are intentionally independent. A journal
// entered after midnight still belongs to the preceding study day.
export function lunarEntries(logs) {
  return logs.flatMap(log=>{
    const match=/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})（北京时间，UTC\+8）$/.exec(log.archivedAt);
    if(!match)return [];
    const stamp=Date.parse(match[1]+'T'+match[2]+'+08:00')/1000;
    if(!Number.isFinite(stamp))return [];
    return [{log,stamp,local:match[1].slice(5)+' '+match[2].slice(0,5)}];
  }).sort((a,b)=>a.log.date.localeCompare(b.log.date));
}

export function moonJournal(logs,open,seek,preview,visit) {
  const $=id=>document.getElementById('moon-'+id);
  const entries=lunarEntries(logs);
  const panel=$('journal'),start=$('start'),reader=$('reader'),prev=$('prev'),next=$('next');
  let index=-1,request=0,selection=0;
  const phases=$('phases');
  function renderPhases(positions) {
    const svg='http://www.w3.org/2000/svg';
    positions.forEach((position,i)=>{
      if(!position)return;
      const {phase,waxing}=position,axis=1-2*phase;
      const button=document.createElement('button');
      const disc=document.createElementNS(svg,'svg');
      const face=document.createElementNS(svg,'path');
      button.type='button';
      button.dataset.index=i;
      button.title=entries[i].log.date+' · 亮面 '+(phase*100).toFixed(1)+'%';
      button.setAttribute('aria-label',button.title);
      button.onclick=()=>choose(i);
      disc.setAttribute('viewBox','-1 -1 2 2');
      disc.setAttribute('aria-hidden','true');
      face.setAttribute('d','M0 -1 A1 1 0 0 1 0 1 A'+Math.abs(axis)+' 1 0 0 '+(axis>0?'0':'1')+' 0 -1Z');
      if(!waxing)face.setAttribute('transform','scale(-1 1)');
      disc.append(face);
      button.append(disc);
      phases.append(button);
    });
  }
  start.textContent='回看 '+entries.length+' 篇日志归档时的月相　→';
  function display(i) {
    const entry=entries[i];
    index=i;
    reader.hidden=!entry;
    start.hidden=Boolean(entry);
    document.body.toggleAttribute('data-lunar-memory',Boolean(entry));
    if(!entry)return;
    prev.disabled=i===0;
    next.disabled=i===entries.length-1;
    $('study').textContent=entry.log.date.replaceAll('-','.')+'　/　'+(i+1)+' · '+entries.length;
    $('time').textContent='归档于 '+entry.local+' 北京时间';
    $('poem').textContent=entry.log.poem;
    for(const b of phases.children)b.setAttribute('aria-pressed',String(Number(b.dataset.index)===i));
  }
  async function choose(i) {
    if(i>=entries.length || i< -1)return;
    const token=++request;
    $('error').hidden=true;
    const ok=await seek(entries[i]?.stamp ?? null,phases.childElementCount ? null : entries.map(e=>e.stamp));
    if(token!==request || panel.hidden)return;
    if(!ok){$('error').hidden=false;return;}
    if(Array.isArray(ok) && !phases.childElementCount)renderPhases(ok);
    display(i);
  }
  start.onclick=()=>choose(entries.length-1);
  prev.onclick=()=>choose(index-1);
  next.onclick=()=>choose(index+1);
  $('now').onclick=()=>choose(-1);
  $('open').onclick=()=>{if(index>=0)open(entries[index].log.date);};
  function update(clock) {
    const visible=clock?.id==='moon' && entries.length>0 && clock.stamp==null;
    if(panel.hidden===!visible)return;
    panel.hidden=!visible;
    ++request;
    $('error').hidden=true;
    display(-1);
  }
  const link=document.getElementById('journal-phase');
  async function showDate(date) {
    const token=++selection;
    link.hidden=true;
    if(!date)return;
    const i=entries.findIndex(row=>row.log.date===date);
    if(i<0)return;
    if(!phases.childElementCount) {
      const positions=await preview(entries.map(e=>e.stamp));
      if(!positions || token!==selection)return;
      if(!phases.childElementCount)renderPhases(positions);
    }
    const item=phases.querySelector('[data-index="'+i+'"]');
    if(!item)return;
    const text=item.title.split(' · ')[1];
    link.replaceChildren(item.firstChild.cloneNode(true),text,' ↗');
    link.title='归档于 '+entries[i].local+' 北京时间，查看当时的月相';
    link.setAttribute('aria-label',date+' 归档时的月相，'+text+'，进入月面');
    link.hidden=false;
    link.onclick=()=>visit(()=>choose(i));
  }
  return {update,showDate};
}
