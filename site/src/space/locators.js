import * as THREE from 'three';
import { blocked } from './companion-view.js';

const distanceFormat=new Intl.NumberFormat('zh-CN');
const names={iss:'国际空间站',hubble:'哈勃',mro:'火星勘测号'};
const parentNames={english:'地球',politics:'火星',math:'水星',computing:'土星'};
const directions=['→','↘','↓','↙','←','↖','↑','↗'];
const {clamp}=THREE.MathUtils;
const overlaps=(x,y,w,h,rect)=>x<rect.right && x+w>rect.left && y<rect.bottom && y+h>rect.top;
const bearing=(dx,dy)=>directions[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];

// The projected anchor belongs to the render scene. Only the label can move
// to avoid controls and neighboring labels. No satellite is pinned to the sky.
export function createLocators(root,observed,select,schedule) {
  const rows=new Map(),eye=new THREE.Vector3(),offset=new THREE.Vector3(),ndc=new THREE.Vector3();
  const obstacles=['brief','observation','orbit-stories','destinations','observed-orbits','cinema-dock']
    .map(id=>document.getElementById(id));
  const occupied=[],bodies=[];
  let dirty=true,previous='';
  const mark=()=>{dirty=true;schedule();};
  const measure=new ResizeObserver(mark);
  for(const node of obstacles)measure.observe(node);
  const sources=new Map(observed.entries);
  const rover={info:{id:'rover',parent:'politics',name:'毅力号'}};
  sources.set('rover',rover);
  for(const [id,{info}] of sources) {
    const button=document.createElement('button');
    const caption=document.createElement('span'),detail=document.createElement('small'),leader=document.createElement('i');
    button.type='button';
    button.dataset.observer=id;
    button.setAttribute('aria-pressed','false');
    button.onclick=()=>select(id);
    button.hidden=true;
    leader.setAttribute('aria-hidden','true');
    button.append(caption,detail,leader);
    root.append(button);
    rows.set(id,{button,caption,detail,leader,id,name:names[id]??info.name,info,prior:-1});
  }
  function update(camera,primary,width,height,tracked,enabled,siteMarker,site) {
    if(!enabled) {
      if(!root.hidden)root.hidden=true;
      previous='';
      return;
    }
    if(root.hidden)root.hidden=false;
    const context=primary.entry.id+'-'+tracked+'-'+width+'-'+height;
    if(previous!==context) {
      dirty=true;previous=context;
      for(const row of rows.values())row.prior=-1;
    }
    if(dirty) {
      occupied.length=0;
      for(const node of obstacles) {
        if(node.hidden)continue;
        const b=node.getBoundingClientRect();
        if(b.width && b.height)occupied.push(b);
      }
      dirty=false;
    }
    rover.group=siteMarker;
    const reserved=occupied.length;
    const scale=primary.entry.radius;
    const axis=primary.rings?primary.pole:null;
    eye.copy(camera.position).sub(primary.position).divideScalar(scale);
    const compact=width<=700 || height<=520;
    const top=height<=520?47:width<=700?56:75;
    const bottom=height-(height<=520?47:75);
    const inset=compact?10:Math.round(width*.035);
    const focal=.5*height*camera.projectionMatrix.elements[5];
    bodies.length=0;
    for(const row of rows.values()) {
      const item=sources.get(row.id);
      const {group}=item;
      const show=row.info.parent===primary.entry.id && group.visible && (!tracked || tracked===row.id);
      if(!show) {if(!row.button.hidden)row.button.hidden=true;continue;}
      const target=group.position;
      offset.copy(target).sub(primary.position).divideScalar(scale);
      const occulted=blocked(eye,offset,axis);
      const depth=-ndc.copy(target).applyMatrix4(camera.matrixWorldInverse).z;
      const dirX=ndc.x,dirY=-ndc.y;
      ndc.applyMatrix4(camera.projectionMatrix);
      let x=(ndc.x+1)*width/2,y=(1-ndc.y)*height/2;
      const radius=group.scale.x*focal/Math.max(.1,depth)*(item===rover ? .012 : 1);
      const outside=depth<=0 || x<3 || x>width-3 || y<top-16 || y>bottom+14;
      row.edge=occulted || outside;
      row.focused=tracked===row.id;
      row.radius=Math.min(radius,height*.29);
      const distance=Math.round(item.distance || 0);
      if(row.distance!==distance) {
        row.distance=distance;
        row.km=distanceFormat.format(distance);
      }
      const arrow=bearing(dirX,dirY);
      row.reason=occulted?parentNames[row.info.parent]+'背面':depth<=0?'机位后方':outside?'画面外':'';
      row.label=row.focused?'结束追踪':row.edge?arrow+' '+row.reason:'';
      if(row.edge) {
        const factor=Math.max(Math.abs(dirX)/width,Math.abs(dirY)/height,.00001);
        x=width*.5+.46*dirX/factor;
        y=height*.5+.39*dirY/factor;
      }
      row.x=x;row.y=y;
      bodies.push(row);
    }
    // A phone may only have one strip between the controls and the archive.
    // Allocate shared columns here so early labels cannot strand later ones.
    const narrow=width<=380 && height<=650 && bodies.length>1;
    // Place the Moon first. Stable tie breaking prevents jumping while
    // two satellites drift past one another.
    for(const row of bodies) {
      const {button,leader,caption,detail,name,x,y,edge,radius,focused}=row;
      const w=compact?86:110,h=44;
      const gap=edge?0:radius+(compact?12:21);
      let best=Infinity,px,py,side;
      const tryAt=(u,v,i,cost)=>{
        const left=clamp(u,inset,width-inset-w),upper=clamp(v,top,bottom-h);
        const penalty=Math.abs(left-u)+Math.abs(upper-v);
        let score=cost+penalty+(i===row.prior?-23:0);
        if(score>=best)return;
        for(const rect of occupied)if(overlaps(left-2,upper-1,w+4,h+2,rect))return;
        for(const other of bodies) {
          if(other.edge)continue;
          const dx=other.x-clamp(other.x,left,left+w),dy=other.y-clamp(other.y,upper,upper+h);
          if(dx*dx+dy*dy<(other.radius+3)**2)score+=160;
        }
        if(score<best){best=score;px=left;py=upper;side=i;}
      };
      if(narrow) {
        const columns=Math.max(1,Math.floor((width-2*inset+6)/(w+6)));
        for(let i=0;i<columns;i++) {
          const u=inset+(width-w-2*inset)*i/Math.max(1,columns-1);
          for(let v=top,j=0;v<=bottom-h;v+=6,j++)
            tryAt(u,v,100+i+j*columns,Math.hypot(u+w/2-x,v+h/2-y));
        }
      } else {
        tryAt(x+gap,y-h/2,0,0);
        tryAt(x-gap-w,y-h/2,1,2);
        tryAt(x-w/2,y+gap,2,7);
        tryAt(x-w/2,y-gap-h,3,9);
      }
      if(best>90 && (!narrow || !Number.isFinite(best))) {
        for(let j=0;j<9;j++)for(let i=0;i<5;i++) {
          const u=inset+(width-w-2*inset)*i/4;
          const v=top+(bottom-top-h)*j/8;
          tryAt(u,v,4+i+j*5,35+Math.hypot(u+w/2-x,v+h/2-y)*.6);
        }
      }
      if(!Number.isFinite(best)){button.hidden=true;continue;}
      row.prior=side;
      px=Math.round(px);py=Math.round(py);
      occupied.push({left:px,top:py,right:px+w,bottom:py+h});
      const move='translate3d('+px+'px,'+py+'px,0)';
      if(row.move!==move){button.style.transform=move;row.move=move;}
      if(button.hidden)button.hidden=false;
      const mode=focused?'selected':edge?'off':'visible';
      if(button.dataset.position!==mode)button.dataset.position=mode;
      const pressed=String(focused);
      if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
      if(caption.textContent!==name)caption.textContent=name;
      const text=row.label || (row.id==='moon'?row.km+' km':'');
      if(detail.textContent!==text)detail.textContent=text;
      const title=row.id==='rover' ? '毅力号 · 火星日 '+site.sol :
        row.info.name+' · 距'+parentNames[row.info.parent]+'中心 '+row.km+' 公里';
      if(button.title!==title)button.title=title;
      const label=(focused?'结束追踪':'追踪')+row.info.name+(row.reason?'，'+row.reason:'');
      if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);
      const dx=x-px-w/2,dy=y-py-h/2;
      const angle=Math.atan2(dy,dx);
      const length=Math.hypot(dx,dy);
      const start=Math.min(w*.47/Math.max(.01,Math.abs(Math.cos(angle))),17/Math.max(.01,Math.abs(Math.sin(angle))));
      const line=Math.round(length-start-radius-3);
      const hidden=edge || line<4 || line>Math.max(95,height*.16);
      if(leader.hidden!==hidden)leader.hidden=hidden;
      if(!hidden) {
        const transform='rotate('+angle.toFixed(3)+'rad) translateX('+Math.round(start)+'px)';
        if(row.transform!==transform){leader.style.transform=transform;row.transform=transform;}
        if(leader.style.width!==line+'px')leader.style.width=line+'px';
      }
    }
    occupied.length=reserved;
  }
  function pick(x,y,touch) {
    if(root.hidden)return null;
    let closest=null,best=Infinity;
    for(const row of bodies) {
      if(row.edge || row.focused)continue;
      const distance=Math.hypot(x-row.x,y-row.y);
      const margin=Math.max(touch?21:9,row.radius+2);
      if(distance>margin)continue;
      const score=distance/Math.max(row.radius,1);
      if(score<best){closest=row.id;best=score;}
    }
    return closest && root.getClientRects().length ? closest : null;
  }
  return {update,pick,measure:mark,dispose(){measure.disconnect();root.replaceChildren();}};
}
