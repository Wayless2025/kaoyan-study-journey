// Find disjoint 44 px targets in the space between the navigation, archive
// and observation controls. Only recompute this table when layout changes.
export function labelSlots(width,inset,top,bottom,reserved,w=86,h=44) {
  const pitch=w+5,step=h+3,room=width-2*inset;
  const columns=Math.floor((room+5)/pitch);
  const leftover=room-columns*pitch+5;
  let best=[];
  for(const align of [0,.5,1]) {
    const slots=[];
    for(let col=0;col<columns;col++) {
      const left=Math.round(inset+col*pitch+leftover*(align===0 ? col/Math.max(1,columns-1) : align));
      const blocks=reserved.filter(r=>left<r.right+2 && left+w>r.left-2)
        .sort((a,b)=>a.top-b.top);
      let y=top;
      for(const wall of [...blocks,{top:bottom+1,bottom}]) {
        const stop=Math.min(bottom,Math.floor(wall.top)-1);
        const rows=Math.floor((stop-y+3)/step);
        if(rows>0) {
          const margin=Math.floor((stop-y+3-rows*step)/2);
          for(let k=0;k<rows;k++)slots.push({left,top:y+margin+k*step});
        }
        y=Math.max(y,Math.ceil(wall.bottom)+1);
      }
    }
    if(slots.length>best.length)best=slots;
  }
  return best;
}

// At most four targets in a planetary system. A mask denotes the subset
// already assigned. Scanning in reverse keeps every slot single-use.
export function labelMatcher() {
  const costs=new Float64Array(16),paths=new Int16Array(16*4),weights=new Float64Array(4);
  return (slots,targets)=>{
    const n=targets.length;
    if(n<2 || n>4 || slots.length<n)return null;
    const complete=(1<<n)-1;
    costs.fill(Infinity);costs[0]=0;
    for(let s=0;s<slots.length;s++) {
      const slot=slots[s];
      let obstruction=0;
      for(let i=0;i<n;i++) {
        const body=targets[i];
        const x=Math.abs(slot.left+43-body.x),y=Math.abs(slot.top+22-body.y);
        if(!body.edge && Math.hypot(Math.max(0,x-43),Math.max(0,y-22))<body.radius+3)obstruction+=190;
        weights[i]=Math.hypot(x,y)+(body.prior===s+100?-22:0);
      }
      for(let mask=complete-1;mask>=0;mask--) {
        if(costs[mask]===Infinity)continue;
        for(let i=0;i<n;i++) {
          if(mask&(1<<i))continue;
          const next=mask|(1<<i),score=costs[mask]+weights[i]+obstruction;
          if(score>=costs[next])continue;
          costs[next]=score;
          for(let j=0;j<n;j++)paths[next*4+j]=j===i ? s : paths[mask*4+j];
        }
      }
    }
    return paths.subarray(complete*4,complete*4+n);
  };
}
