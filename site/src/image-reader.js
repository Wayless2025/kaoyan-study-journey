import { el } from './dom.js';
import { workTitle } from './records.js';

export class ImageReader {
  constructor() {
    this.dialog=document.getElementById('image-reader');
    const get=(id)=>document.getElementById(id);
    this.viewport=get('image-viewport');
    this.stage=get('image-stage');
    this.status=get('image-status');
    this.counter=get('image-page');
    this.retry=get('image-retry');
    this.source=get('image-source');
    this.previous=get('image-prev');
    this.next=get('image-next');
    this.zoomOut=get('image-out');
    this.zoomIn=get('image-in');
    this.fit=get('image-fit');
    this.title=get('image-reader-title');
    get('image-close').onclick=()=>this.dialog.close();
    this.retry.onclick=()=>this.render();
    this.previous.onclick=()=>this.turn(-1);
    this.next.onclick=()=>this.turn(1);
    this.zoomOut.onclick=()=>this.scale(this.zoom/1.5);
    this.zoomIn.onclick=()=>this.scale(this.zoom*1.5);
    this.fit.onclick=()=>this.scale(1);
    this.dialog.addEventListener('keydown',(event)=>{
      if(event.key==='ArrowLeft' || event.key==='ArrowRight') {
        event.preventDefault();
        this.turn(event.key==='ArrowLeft' ? -1 : 1);
      }
    });
    this.viewport.addEventListener('wheel',(event)=>{
      if(!event.ctrlKey && !event.metaKey)return;
      event.preventDefault();
      this.scale(this.zoom*Math.exp(-event.deltaY*.012),event.clientX,event.clientY);
    },{passive:false});
    this.pointers=new Map();
    this.viewport.addEventListener('pointerdown',(event)=>{
      if(event.button!==0 || !this.image?.naturalWidth || event.target===this.retry)return;
      this.pointers.set(event.pointerId,[event.clientX,event.clientY]);
      this.viewport.setPointerCapture(event.pointerId);
    });
    this.viewport.addEventListener('pointermove',(event)=>this.drag(event));
    for(const name of ['pointerup','pointercancel','lostpointercapture']) {
      this.viewport.addEventListener(name,(event)=>this.pointers.delete(event.pointerId));
    }
    this.observer=new ResizeObserver(()=>this.layout());
    this.dialog.addEventListener('close',()=>{
      if(this.dialog.open)return;
      this.observer.disconnect();
      this.pointers.clear();
      this.image=null;
      this.stage.replaceChildren();
    });
  }

  open(record,index) {
    this.record=record;
    this.index=index;
    this.pointers.clear();
    this.title.textContent=workTitle(record);
    if(!this.dialog.open)this.dialog.showModal();
    this.observer.observe(this.viewport);
    this.render();
  }

  turn(change) {
    const index=this.index+change;
    if(index>=0 && index<this.record.images.length){
      this.index=index;
      this.render();
    }
  }

  render() {
    const photo=this.record.images[this.index];
    this.zoom=1;
    this.image=null;
    this.stage.replaceChildren();
    this.stage.style.width=this.stage.style.height='';
    this.viewport.scrollTo(0,0);
    this.counter.textContent=`第 ${this.index+1} 张，共 ${this.record.images.length} 张`;
    this.previous.disabled=this.index===0;
    this.next.disabled=this.index===this.record.images.length-1;
    this.retry.hidden=true;
    this.source.href=photo.available===false ? this.record.folder : photo.src;
    this.source.textContent=photo.available===false ? '查看原图目录' : '打开原文件';
    this.layout();
    if(photo.available===false) {
      this.status.textContent='这张图片暂缺，可查看归档目录。';
      return;
    }
    this.status.textContent='正在加载原图…';
    const image=el('img');
    image.alt=`${workTitle(this.record)}，第 ${this.index+1} 张`;
    image.draggable=false;
    image.hidden=true;
    image.addEventListener('load',()=>{
      if(this.image!==image)return;
      image.hidden=false;
      this.status.textContent='';
      this.layout();
    },{once:true});
    image.addEventListener('error',()=>{
      if(this.image!==image)return;
      this.status.textContent='原图加载失败。';
      this.retry.hidden=false;
    },{once:true});
    this.image=image;
    this.stage.append(image);
    image.src=photo.src;
  }

  layout() {
    const image=this.image;
    const loaded=Boolean(image?.naturalWidth);
    this.zoomOut.disabled=this.fit.disabled=!loaded || this.zoom===1;
    this.zoomIn.disabled=!loaded || this.zoom===4;
    this.viewport.classList.toggle('zoomed',this.zoom>1);
    if(!loaded)return;
    const {clientWidth,clientHeight}=this.viewport;
    const fit=Math.min(1,clientWidth/image.naturalWidth,clientHeight/image.naturalHeight);
    const width=image.naturalWidth*fit*this.zoom;
    const height=image.naturalHeight*fit*this.zoom;
    image.style.width=`${width}px`;
    this.stage.style.width=`${Math.max(clientWidth,width)}px`;
    this.stage.style.height=`${Math.max(clientHeight,height)}px`;
  }

  scale(value,clientX,clientY) {
    if(!this.image?.naturalWidth)return;
    const {left,top,width,height}=this.viewport.getBoundingClientRect();
    const x=clientX==null ? width/2 : clientX-left;
    const y=clientY==null ? height/2 : clientY-top;
    const bounds=this.image.getBoundingClientRect();
    const focusX=(x+left-bounds.left)/bounds.width;
    const focusY=(y+top-bounds.top)/bounds.height;
    this.zoom=Math.max(1,Math.min(4,value));
    this.layout();
    const next=this.image.getBoundingClientRect();
    this.viewport.scrollLeft+=next.left-left+focusX*next.width-x;
    this.viewport.scrollTop+=next.top-top+focusY*next.height-y;
  }

  drag(event) {
    const previous=this.pointers.get(event.pointerId);
    if(!previous)return;
    const point=[event.clientX,event.clientY];
    this.pointers.set(event.pointerId,point);
    if(this.pointers.size===1){
      this.viewport.scrollLeft+=previous[0]-point[0];
      this.viewport.scrollTop+=previous[1]-point[1];
    } else if(this.pointers.size===2) {
      const other=[...this.pointers.entries()].find(([id])=>id!==event.pointerId)[1];
      const distance=(p)=>Math.hypot(p[0]-other[0],p[1]-other[1]);
      this.scale(this.zoom*distance(point)/Math.max(1,distance(previous)),(point[0]+other[0])/2,(point[1]+other[1])/2);
    }
  }
}
