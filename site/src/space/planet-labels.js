// Hit rectangles are shared with the solar chart CSS. Keep a previous
// placement while it fits so a conjunction does not make two tags swap sides.
export function placePlanet({x,y,radius},width,height,taken,previous,exact) {
  const short=height<=520;
  const w=short?46:54,h=short?26:32;
  const top=short ? 46 : height<710 ? 62 : 80;
  const limit=height-(short?80:width<height?154:110);
  const away=Math.ceil(radius)+h/2+6;
  const side=Math.ceil(radius)+w/2+8;
  const maxLeft=width-w-6;
  const lead=x<width/2?-1:1;
  const choices=[[0,away],[0,-away],[side,0],[-side,0],[side,away],[-side,away],
    [side,-away],[-side,-away],[0,away+h+3],[0,-away-h-3]];
  const free=(left,t)=>t>=top && t+h<=limit &&
    !taken.some(b=>t<b.bottom+3&&t+h>b.top-3&&left<b.right+4&&left+w>b.left-4);
  function measure(dx,dy,index) {
    const left=Math.max(6,Math.min(maxLeft,Math.round(x+dx-w/2)));
    const t=Math.round(y+dy-h/2);
    if(!free(left,t))return;
    const u=left+w/2-x,v=t+h/2-y;
    const d=Math.hypot(u,v);
    if(d<radius+8)return;
    // A leader starts just beyond the text and stops at the limb.
    const start=Math.min((w/2-6)*d/Math.abs(u),(h/2-4)*d/Math.abs(v));
    const length=Math.max(0,d-start-radius-2);
    taken.push({left,right:left+w,top:t,bottom:t+h});
    return {left,top:t,index,length,angle:Math.atan2(-v,-u),start};
  }
  if(choices[previous]){
    const old=measure(...choices[previous],previous);
    if(old)return old;
  }
  for(let i=0;i<choices.length;i++){
    const tag=measure(...choices[i],i);
    if(tag)return tag;
  }
  // When several apparent positions coincide near an edge, search outward
  // instead of dropping the last label (frequently Mercury or the Sun).
  const max=exact ? 4 : 3;
  for(let k=1;k<=max;k++)for(let j=-k;j<=k;j++)for(const s of [lead,-lead]){
    const tag=measure(s*k*(w+5),j*(h+4),-1);
    if(tag)return tag;
  }
}

export function drawPlanetTag(button,tag) {
  if(button.hidden===Boolean(tag))button.hidden=!tag;
  if(!tag)return;
  const transform='translate3d('+tag.left+'px, '+tag.top+'px, 0px)';
  if(button.style.transform!==transform)button.style.transform=transform;
  const line=tag.length>1 ? 'rotate('+tag.angle.toFixed(3)+'rad) translateX('+tag.start.toFixed(1)+'px) scaleX('+tag.length.toFixed(1)+')' : 'scaleX(0)';
  if(button.style.getPropertyValue('--leader')!==line)button.style.setProperty('--leader',line);
}
