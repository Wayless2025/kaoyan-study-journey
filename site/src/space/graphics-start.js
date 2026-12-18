// Waking a discrete GPU can block WebGL context creation for a second.
// A short-lived 1×1 context pays this cost off the UI thread. Keep it
// alive until the actual canvas is acquired. No scene or assets are copied.
export function prepareGraphics() {
  const direct={ready:Promise.resolve(),release(){}};
  if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||
     !matchMedia('(pointer:fine)').matches)return direct;
  let worker;
  try {worker=new Worker('./gpu-start.js');}
  catch {return direct;}
  let settle,closed=false;
  const ready=new Promise(resolve=>{settle=resolve;});
  const timer=setTimeout(release,3000);
  function release() {
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    worker.terminate();
    settle();
    window.removeEventListener('pagehide',release);
  }
  window.addEventListener('pagehide',release);
  worker.onerror=event=>{event.preventDefault();release();};
  worker.onmessage=()=>settle();
  return {ready,release};
}
