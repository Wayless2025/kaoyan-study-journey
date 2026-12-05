export function connectSoundtrack() {
  const find=(id)=>document.getElementById(id);
  const picker=find('track-file');
  const player=find('track-player');
  const toggle=find('play-track');
  const message=find('sound-message');
  let objectUrl;

  const report=(text)=>{
    message.textContent=text;
    message.hidden=!text;
  };
  const update=()=>{
    toggle.textContent=player.paused ? '播放' : '暂停';
  };
  const play=()=>player.play().then(()=>report('')).catch((error)=>{
    if(error.name==='AbortError')return;
    report(error.name==='NotAllowedError' ? '点播放开始配乐。' : '这份音频无法播放，请试试 MP3 或 WAV。');
  });
  find('choose-track').onclick=()=>picker.click();
  toggle.onclick=()=>{
    if(player.paused) play();
    else player.pause();
  };
  player.onplay=player.onpause=update;
  picker.onchange=()=>{
    const file=picker.files[0];
    picker.value='';
    if(!file)return;
    player.pause();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=URL.createObjectURL(file);
    player.src=objectUrl;
    toggle.disabled=false;
    play();
  };
}
