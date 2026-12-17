// Display what is actually bound, including hardware limits and slow transfers.
export function qualityMenu(trigger,panel,getEngine) {
  const buttons=[...panel.querySelectorAll('[data-quality]')];
  const details=panel.querySelector('output');
  let timer;
  function read() {
    const data=getEngine()?.resolution();
    if(!data)return;
    const label=width=>width>1 ? Math.round(width/1024)+'K' : '—';
    const summary=data.width+' × '+data.height+' px · 地表 '+label(data.day)
      +' · 夜光 '+label(data.night)+' · 银河 '+label(data.sky);
    if(details.textContent!==summary)details.textContent=summary;
  }
  function close(focus=false) {
    if(panel.hidden)return;
    clearInterval(timer);
    panel.hidden=true;
    trigger.setAttribute('aria-expanded','false');
    if(focus)trigger.focus({preventScroll:true});
  }
  trigger.onclick=()=>{
    if(!panel.hidden)return close();
    if(!getEngine())return;
    document.getElementById('soundtrack').open=false;
    trigger.setAttribute('aria-expanded','true');
    panel.hidden=false;
    read();
    timer=setInterval(read,450);
    panel.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
  for(const button of buttons)button.onclick=()=>{
    if(trigger.dataset.mode!==button.dataset.quality)getEngine()?.setQuality(button.dataset.quality);
    close(true);
  };
  document.addEventListener('pointerdown',event=>{
    if(!trigger.contains(event.target)&&!panel.contains(event.target))close();
  });
  document.addEventListener('focusin',event=>{
    if(!panel.contains(event.target)&&event.target!==trigger)close();
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||panel.hidden)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close(true);
  },true);
  window.addEventListener('pagehide',()=>close());
  return {
    close,
    update(mode,tier) {
      const label=mode==='auto' ? ['自动 · 省电','自动 · 均衡','自动'][tier] : {low:'省电',high:'高',ultra:'极致'}[mode];
      for(const item of buttons)item.setAttribute('aria-pressed',String(item.dataset.quality===mode));
      trigger.querySelector('span').textContent=label;
      trigger.dataset.mode=mode;
      trigger.setAttribute('aria-label','渲染画质，当前'+label);
    },
  };
}
