const beijingTime=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',timeZoneName:'short',
});

const epic='https://epic.gsfc.nasa.gov';
const mars='https://mars.nasa.gov';
const sdo='https://sdo.gsfc.nasa.gov';
const mercury='https://bepicolombo.esac.esa.int/bscs-qla/home';
const cassini='https://science.nasa.gov/mission/cassini/';
const sources={
  english:{title:'地球全盘观测',credit:'NASA DSCOVR / EPIC',link:epic,load:earthObservation},
  politics:{title:'火星地面观测',credit:'NASA / JPL-Caltech · 毅力号',link:mars+'/mars2020/multimedia/raw-images/',load:marsObservation},
  exam:{title:'太阳极紫外观测',credit:'NASA SDO / AIA · 30.4 nm',link:sdo+'/data/',load:solarObservation},
  math:{title:'水星 · 贝皮科伦坡号',credit:'ESA / JAXA',link:mercury,
    description:'近景采用 2026 年 11 月入轨后公开的组合体构型。任务速览提供探测器的位置和任务阶段。'},
  computing:{title:'土星 · 卡西尼号',credit:'NASA / JPL-Caltech / SSI',link:cassini,
    description:'查看卡西尼号任务影像与历史观测。'},
};

async function readJSON(url) {
  const response=await fetch(url,{signal:AbortSignal.timeout(9500)});
  if(!response.ok)throw Error('Observation source unavailable');
  return response.json();
}

function recordedAt(value) {
  const normalized=value.replace(' ','T');
  const date=new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(normalized) ? normalized : normalized+'Z');
  if(!Number.isFinite(+date))throw Error('Missing observation time');
  return '拍摄时间 '+beijingTime.format(date);
}

async function earthObservation() {
  const items=await readJSON(epic+'/api/natural');
  const latest=items.reduce((last,item)=>!last || item.date>last.date ? item : last,null);
  if(!latest || !/^epic_1b_\d+$/.test(latest.image))throw Error('Invalid EPIC image');
  const folder=latest.date.slice(0,10).replaceAll('-','/');
  return {image:epic+'/archive/natural/'+folder+'/jpg/'+latest.image+'.jpg',time:recordedAt(latest.date)};
}

async function marsObservation() {
  const {images}=await readJSON(mars+'/rss/api/?feed=raw_images&category=mars2020&feedtype=json&num=12&page=0&order=sol+desc');
  const latest=images.reduce((last,item)=>!last || item.date_taken_utc>last.date_taken_utc ? item : last,null);
  const image=new URL(latest.image_files.medium);
  if(image.origin!==mars)throw Error('Unexpected Mars image source');
  return {image:image.href,time:recordedAt(latest.date_taken_utc)+' · 火星日 '+latest.sol};
}

async function solarObservation() {
  return {image:sdo+'/assets/img/latest/latest_512_0304.jpg',time:'最新发布影像 · 拍摄时间见原图'};
}

export function connectObservations() {
  const dialog=document.querySelector('#live-observation');
  const title=document.querySelector('#live-title');
  const status=document.querySelector('#live-status');
  const image=document.querySelector('#live-image');
  const clouds=document.querySelector('#live-clouds');
  const solar=document.querySelector('#live-solar');
  const sourceLink=document.querySelector('#live-source');
  const sourcesCache=new Map();
  let backups;
  let request=0;
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{if(!dialog.open)request++;});
  return {
    has:id=>Boolean(sources[id]),
    async show(id,projectionDate) {
      const source=sources[id];
      if(!source)return;
      const version=++request;
      title.textContent=source.title;
      sourceLink.href=source.link;
      sourceLink.textContent=source.credit+' ↗';
      image.hidden=true;
      image.removeAttribute('src');
      clouds.hidden=id!=='english' || !projectionDate;
      solar.hidden=id!=='exam' || !projectionDate;
      if(!clouds.hidden)clouds.querySelector('span').textContent='三维地球红外云层 · '+beijingTime.format(new Date(projectionDate))+' · 极区采用参考云纹理';
      if(!solar.hidden)solar.querySelector('span').textContent='三维太阳向地一侧 · SDO AIA 30.4 nm · '+beijingTime.format(new Date(projectionDate));
      status.textContent=source.description ?? '正在读取最新观测…';
      if(!dialog.open)dialog.showModal();
      if(!source.load)return;
      let cached=sourcesCache.get(id);
      if(!cached || Date.now()-cached.fetched>300000) {
        cached={fetched:Date.now(),result:source.load()};
        sourcesCache.set(id,cached);
      }
      async function useBackup() {
        try {
          backups ??= readJSON('./assets/observation/images.json').catch((error)=>{backups=undefined;throw error;});
          const item=(await backups)[id];
          if(version!==request)return;
          if(!item || item.file!==`image-${id}.jpg`)throw Error('Missing archived observation');
          const label=item.captured ? recordedAt(item.captured)+(item.sol!=null ? ' · 火星日 '+item.sol : '') :
            item.updated ? '影像源更新 '+beijingTime.format(new Date(item.updated)) : '已同步影像';
          renderImage('./assets/observation/'+item.file,label+' · 站点缓存',()=>{
            status.textContent='影像暂时无法加载，可打开原始观测页面。';
          });
        } catch {
          if(version===request)status.textContent='观测源暂时无法访问，可打开原始观测页面。';
        }
      }
      function renderImage(url,label,failed) {
        image.alt=source.title;
        image.onload=()=>{if(version===request){image.hidden=false;status.textContent=label;}};
        image.onerror=()=>{if(version===request)failed();};
        image.src=url;
      }
      try {
        const {image:url,time}=await cached.result;
        if(version!==request)return;
        renderImage(url,time,useBackup);
      } catch {
        if(sourcesCache.get(id)===cached)sourcesCache.delete(id);
        if(version===request)await useBackup();
      }
    },
  };
}
